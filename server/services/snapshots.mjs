import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export function getSnapshotDir(projectFilePath, customDir = null) {
  if (customDir) return path.resolve(customDir);
  if (projectFilePath) {
    return path.join(path.dirname(projectFilePath), ".ae-studio-snapshots");
  }
  return path.join(os.homedir(), ".ae-mcp-studio", "snapshots");
}

function sanitizeLabel(label) {
  return String(label || "snapshot")
    .replace(/[^a-zA-Z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 48) || "snapshot";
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

export function createSnapshotCopy(projectFilePath, label = "snapshot", customDir = null) {
  if (!projectFilePath || !fs.existsSync(projectFilePath)) {
    throw new Error(`Project file does not exist on disk: ${projectFilePath}`);
  }
  const dir = getSnapshotDir(projectFilePath, customDir);
  fs.mkdirSync(dir, { recursive: true });

  const base = path.basename(projectFilePath, path.extname(projectFilePath));
  const ext = path.extname(projectFilePath) || ".aep";
  const fileName = `${timestampSlug()}_${sanitizeLabel(label)}_${base}${ext}`;
  const destPath = path.join(dir, fileName);

  fs.copyFileSync(projectFilePath, destPath);
  const stat = fs.statSync(destPath);

  return {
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
  if (!fs.existsSync(dir)) {
    return { dir, snapshots: [] };
  }
  const entries = fs.readdirSync(dir, { withFileTypes: true })
    .filter((d) => d.isFile() && d.name.toLowerCase().endsWith(".aep"))
    .map((d) => {
      const fullPath = path.join(dir, d.name);
      const stat = fs.statSync(fullPath);
      return {
        name: d.name,
        path: fullPath,
        sizeBytes: stat.size,
        modifiedAt: stat.mtime.toISOString()
      };
    })
    .sort((a, b) => (a.modifiedAt < b.modifiedAt ? 1 : -1));

  return { dir, snapshots: entries };
}

export function resolveSnapshotPath(snapshotRef, projectFilePath = null, customDir = null) {
  if (!snapshotRef) throw new Error("snapshot path or name is required");
  if (fs.existsSync(snapshotRef)) return path.resolve(snapshotRef);
  const { snapshots } = listSnapshots(projectFilePath, customDir);
  const match = snapshots.find((s) => s.name === snapshotRef || s.name.includes(snapshotRef));
  if (!match) {
    throw new Error(`Snapshot not found: ${snapshotRef}`);
  }
  return match.path;
}
