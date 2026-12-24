import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export async function detectAeDialogs() {
  const jxa = `
    const se = Application('System Events');
    const procs = se.processes.whose({ name: { _contains: 'After Effects' } })();
    if (!procs || procs.length === 0) {
      JSON.stringify({ supported: true, running: false, dialogs: [] });
    } else {
      const p = procs[0];
      const wins = p.windows();
      const dialogs = [];
      for (let i = 0; i < wins.length; i++) {
        const w = wins[i];
        let subrole = '';
        let title = '';
        try { subrole = String(w.subrole()); } catch (_) {}
        try { title = String(w.title()); } catch (_) {}
        if (subrole === 'AXDialog' || subrole === 'AXSystemDialog' || subrole === 'AXFloatingWindow') {
          const texts = [];
          const buttons = [];
          try {
            const st = w.staticTexts();
            for (let j = 0; j < st.length; j++) texts.push(String(st[j].value() || st[j].title() || ''));
          } catch (_) {}
          try {
            const bt = w.buttons();
            for (let j = 0; j < bt.length; j++) buttons.push(String(bt[j].title() || bt[j].name() || ''));
          } catch (_) {}
          dialogs.push({ handle: String(i), className: subrole, title, text: texts.filter(Boolean).join('\\n'), buttons });
        }
      }
      JSON.stringify({ supported: true, running: true, processCount: procs.length, dialogs });
    }
  `;
  try {
    const { stdout } = await execFileAsync("osascript", ["-l", "JavaScript", "-e", jxa], { timeout: 5000 });
    return JSON.parse(String(stdout || '{"supported":true,"running":false,"dialogs":[]}').trim());
  } catch (err) {
    return {
      supported: true,
      running: null,
      dialogs: [],
      error: err?.message || String(err)
    };
  }
}

export async function dismissWhitelistedDialog(handle, buttonText = "OK") {
  if (!/^\d+$/.test(String(handle))) return { dismissed: false, reason: "Missing window index" };
  const safeBtn = String(buttonText || "OK").replace(/"/g, '\\"');
  const script = `
    tell application "System Events"
      set aeProcs to (every process whose name contains "After Effects")
      if (count of aeProcs) is not 1 then return "ambiguous_instance"
      tell item 1 of aeProcs
        set w to window ${Number(handle) + 1}
        if subrole of w is in {"AXDialog", "AXSystemDialog", "AXFloatingWindow"} and exists button "${safeBtn}" of w then
          click button "${safeBtn}" of w
          return "clicked"
        end if
      end tell
    end tell
    return "not_found"
  `;
  try {
    const { stdout } = await execFileAsync("osascript", ["-e", script], { timeout: 5000 });
    const res = String(stdout || "").trim();
    return { dismissed: res === "clicked", status: res };
  } catch (err) {
    return { dismissed: false, reason: err?.message || String(err) };
  }
}

export async function findAerender() {
  const appRoot = "/Applications";
  try {
    const dirs = fs.readdirSync(appRoot, { withFileTypes: true })
      .filter((d) => d.isDirectory() && /^Adobe After Effects/i.test(d.name))
      .map((d) => path.join(appRoot, d.name, "aerender"))
      .filter((p) => fs.existsSync(p))
      .sort()
      .reverse();
    return dirs[0] || null;
  } catch {
    return null;
  }
}

export async function findFfmpeg() {
  for (const p of ["/opt/homebrew/bin/ffmpeg", "/usr/local/bin/ffmpeg"]) {
    if (fs.existsSync(p)) return p;
  }
  try {
    const { stdout } = await execFileAsync("which", ["ffmpeg"], { timeout: 3000 });
    return String(stdout || "").trim() || null;
  } catch {
    return null;
  }
}

export async function getClipboardImagePath(outPath) {
  const dest =
    outPath ||
    path.join(os.tmpdir(), "ae-mcp-studio-visuals", `clipboard_${Date.now()}.png`);
  fs.mkdirSync(path.dirname(dest), { recursive: true });

  for (const pp of ["/opt/homebrew/bin/pngpaste", "/usr/local/bin/pngpaste"]) {
    if (fs.existsSync(pp)) {
      try {
        await execFileAsync(pp, [dest], { timeout: 4000 });
        if (fs.existsSync(dest) && fs.statSync(dest).size > 0) {
          return { hasImage: true, path: dest, source: "pngpaste" };
        }
      } catch {
        // fall through to AppKit
      }
    }
  }

  const safeDest = JSON.stringify(dest);
  const jxa = `
    ObjC.import('AppKit');
    ObjC.import('Foundation');
    const pb = $.NSPasteboard.generalPasteboard;
    const outPath = ${safeDest};
    let data = pb.dataForType($.NSPasteboardTypePNG);
    if (data && !data.isNil()) {
      data.writeToFileAtomically(outPath, true);
      JSON.stringify({ hasImage: true, path: outPath, source: 'clipboard_png' });
    } else {
      const tiff = pb.dataForType($.NSPasteboardTypeTIFF);
      if (tiff && !tiff.isNil()) {
        const rep = $.NSBitmapImageRep.imageRepWithData(tiff);
        const pngData = rep.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $());
        pngData.writeToFileAtomically(outPath, true);
        JSON.stringify({ hasImage: true, path: outPath, source: 'clipboard_tiff' });
      } else {
        JSON.stringify({ hasImage: false, path: null });
      }
    }
  `;
  try {
    const { stdout } = await execFileAsync("osascript", ["-l", "JavaScript", "-e", jxa], { timeout: 5000 });
    return JSON.parse(String(stdout || '{"hasImage":false,"path":null}').trim());
  } catch (err) {
    return { hasImage: false, path: null, error: err?.message || String(err) };
  }
}

export async function findAePresetDirs() {
  const dirs = [];
  const docsAdobe = path.join(os.homedir(), "Documents", "Adobe");
  try {
    if (fs.existsSync(docsAdobe)) {
      const aeUserDirs = fs
        .readdirSync(docsAdobe, { withFileTypes: true })
        .filter((d) => d.isDirectory() && /^After Effects/i.test(d.name))
        .map((d) => ({ name: d.name, path: path.join(docsAdobe, d.name, "User Presets") }))
        .filter((x) => fs.existsSync(x.path))
        .sort((a, b) => b.name.localeCompare(a.name));
      for (const u of aeUserDirs) {
        dirs.push({ source: "user", label: `${u.name} User Presets`, path: u.path });
      }
    }
  } catch {
    // ignore
  }

  try {
    if (fs.existsSync("/Applications")) {
      const aeBuiltinDirs = fs
        .readdirSync("/Applications", { withFileTypes: true })
        .filter((d) => d.isDirectory() && /^Adobe After Effects/i.test(d.name))
        .map((d) => ({ name: d.name, path: path.join("/Applications", d.name, "Presets") }))
        .filter((x) => fs.existsSync(x.path))
        .sort((a, b) => b.name.localeCompare(a.name));
      if (aeBuiltinDirs[0]) {
        dirs.push({
          source: "builtin",
          label: `${aeBuiltinDirs[0].name} Built-in Presets`,
          path: aeBuiltinDirs[0].path
        });
      }
    }
  } catch {
    // ignore
  }
  return dirs;
}

export async function findDefaultAssetRoots() {
  const docs = path.join(os.homedir(), "Documents");
  const candidates = [
    { label: "Motion Bro", path: path.join(docs, "Motion Bro") },
    { label: "Aeviewer Packs", path: path.join(docs, "Aeviewer Packs") },
    { label: "AtomX", path: path.join(docs, "AtomX") }
  ];
  return candidates.filter((c) => fs.existsSync(c.path));
}
