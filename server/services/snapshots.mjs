import { createHash, randomBytes } from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export function getSnapshotDir(projectFilePath, customDir = null) {
  if (customDir) return path.resolve(customDir);
  if (projectFilePath) {
    if (isSnapshotFile(projectFilePath)) return path.dirname(projectFilePath);
    return path.join(path.dirname(projectFilePath), ".ae-studio-snapshots");
  }
  return path.join(os.homedir(), ".ae-mcp-studio", "snapshots");
}

function sanitizeLabel(label) {
  const safe = String(label || "snapshot")
    .replace(/[^\p{L}\p{N}\p{M}._-]+/gu, "_")
    .replace(/^_+|_+$/g, "");
  return Array.from(safe).slice(0, 48).join("") || "snapshot";
}

function timestampSlug() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return (
    d.getFullYear() +
    pad(d.getMonth() + 1) +
    pad(d.getDate()) +
    "-" +
    pad(d.getHours()) +
    pad(d.getMinutes()) +
    pad(d.getSeconds())
  );
}

// Keep the project key and snapshot ID in the file name. No mutable index is
// shared by concurrent MCP clients. Older snapshots still use the exact name.
const snapshotName = /^\d{8}-\d{6}_.+_.+\.aepx?$/i;
const identity = /\.aes-([a-f0-9]{12})-([a-f0-9]{12})\.aepx?$/i;
const reserved = ".ae-studio-snapshots";

function canonical(file) {
  const absolute = path.resolve(file);
  if (fs.existsSync(absolute)) return (fs.realpathSync.native || fs.realpathSync)(absolute);
  const dir = path.dirname(absolute);
  return fs.existsSync(dir) ? path.join((fs.realpathSync.native || fs.realpathSync)(dir), path.basename(absolute)) : absolute;
}

export function sameProjectFile(a, b) {
  return path.relative(a, b) === "" || path.relative(canonical(a), canonical(b)) === "";
}

export function isSnapshotFile(file, customDir = null) {
  if (!file) return false;
  for (const candidate of [file, canonical(file)]) {
    const name = path.basename(candidate);
    const dir = path.dirname(candidate);
    if (path.basename(dir).toLowerCase() === reserved || identity.test(name)) return true;
    // A timestamp alone is also common in ordinary project names.
    if (customDir && snapshotName.test(name) && sameProjectFile(dir, customDir)) return true;
  }
  return false;
}

function projectKey(file) {
  const snapshot = identity.exec(path.basename(file));
  if (snapshot) return snapshot[1];
  // A restored working copy can be used to open another revision of its source.
  const restored = /^Recovered-([a-f0-9]{12})-[a-f0-9]{12}\.aepx?$/i.exec(path.basename(file));
  if (restored) return restored[1];
  const absolute = canonical(file);
  return createHash("sha256").update(process.platform === "win32" ? absolute.toLowerCase() : absolute).digest("hex").slice(0, 12);
}

function copyUnique(source, dir, stem, key) {
  const ext = path.extname(source);
  if (!/^\.aepx?$/i.test(ext)) throw new Error("Expected an After Effects project (.aep or .aepx).");
  fs.mkdirSync(dir, { recursive: true });
  for (let attempt = 0; attempt < 8; attempt++) {
    const id = `${key}-${randomBytes(6).toString("hex")}`;
    const fileName = stem + id + ext;
    const destPath = path.join(dir, fileName);
    try {
      fs.copyFileSync(source, destPath, fs.constants.COPYFILE_EXCL);
      return { destPath, fileName, id };
    } catch (error) {
      if (error.code !== "EEXIST") throw error;
    }
  }
  throw new Error("Could not allocate a unique project copy.");
}

export function createSnapshotCopy(projectFilePath, label = "snapshot", customDir = null) {
  if (!projectFilePath || !fs.existsSync(projectFilePath)) {
    throw new Error(`Project file does not exist on disk: ${projectFilePath}`);
  }
  const dir = getSnapshotDir(projectFilePath, customDir);
  const base = path.parse(projectFilePath).name.replace(/\.aes-[a-f0-9]{12}-[a-f0-9]{12}$/i, "");
  const stem = `${timestampSlug()}_${sanitizeLabel(label)}_${base}.aes-`;
  const { destPath, fileName, id } = copyUnique(projectFilePath, dir, stem, projectKey(projectFilePath));
  const stat = fs.statSync(destPath);
  return {
    snapshotId: id,
    snapshotPath: destPath,
    sourcePath: projectFilePath,
    dir,
    fileName,
    sizeBytes: stat.size,
    createdAt: stat.mtime.toISOString()
  };
}

export function listSnapshots(projectFilePath = null, customDir = null) {
  const dir = getSnapshotDir(projectFilePath, customDir);
  if (!fs.existsSync(dir)) return { dir, snapshots: [] };
  const key = projectFilePath && projectKey(projectFilePath);
  const snapshots = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (!entry.isFile() || !snapshotName.test(entry.name)) continue;
    const match = identity.exec(entry.name);
    if (key && match && key !== match[1]) continue;
    const fullPath = path.join(dir, entry.name);
    const stat = fs.statSync(fullPath);
    snapshots.push({
      snapshotId: match ? match[1] + "-" + match[2] : entry.name,
      name: entry.name, path: fullPath, sizeBytes: stat.size,
      modifiedAt: stat.mtime.toISOString()
    });
  }
  snapshots.sort((a, b) => b.modifiedAt.localeCompare(a.modifiedAt));
  return { dir, snapshots };
}

export function resolveSnapshotPath(snapshotRef, projectFilePath = null, customDir = null) {
  if (!snapshotRef) throw new Error("An exact snapshot ID, name or absolute path is required.");
  const absolute = path.isAbsolute(snapshotRef);
  // For a new untitled session there is no active project directory to infer.
  if (!projectFilePath && !customDir && absolute && path.basename(path.dirname(snapshotRef)).toLowerCase() === reserved) {
    customDir = path.dirname(snapshotRef);
  }
  const { snapshots } = listSnapshots(projectFilePath, customDir);
  const matches = snapshots.filter((s) => absolute
    ? sameProjectFile(s.path, snapshotRef)
    : s.snapshotId === snapshotRef || s.name === snapshotRef);
  if (matches.length !== 1) {
    const error = new Error("Snapshot not found or ambiguous. Use snapshots_list, select an exact ID or filename, and include snapshotDir for a custom directory.");
    error.details = { candidates: snapshots.filter(s => s.name.includes(snapshotRef)).slice(0, 10).map(s => s.name) };
    throw error;
  }
  return matches[0].path;
}

export function createRestoreCopy(snapshotPath, projectFilePath = null) {
  const match = identity.exec(path.basename(snapshotPath));
  const key = match ? match[1] : projectKey(projectFilePath || snapshotPath);
  const parent = path.dirname(snapshotPath);
  const dir = projectFilePath && !isSnapshotFile(projectFilePath, parent) ? path.dirname(projectFilePath)
    : path.basename(parent).toLowerCase() === reserved ? path.dirname(parent) : path.join(parent, "Recovered");
  return copyUnique(snapshotPath, dir, "Recovered-", key).destPath;
}
