import "./isolation.mjs";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { promisify } from "node:util";
import { repoRoot } from "./isolation.mjs";

export function platformFixture() {
  const events = [];
  const execFile = (command, args, opts, callback) => {
    events.push({ kind: "exec", command });
    const script = path.win32.basename(command) === "powershell.exe" ? Buffer.from(args.at(-1), "base64").toString("utf16le") : "";
    const stdout = command === "where.exe" ? "C:\\fixture\\ffmpeg.exe\n" : script.includes("ContainsImage") ? JSON.stringify({ hasImage: true, path: "C:/fixture/clipboard.png", width: 1, height: 1 }) : JSON.stringify({ running: true, dialogs: { title: "Fixture dialog", text: "Synthetic only", buttons: ["OK"] } });
    callback(null, stdout, "");
  };
  // node's real execFile has this custom promisify shape; keep the fake at that boundary.
  execFile[promisify.custom] = (...args) => new Promise((resolve, reject) => execFile(...args, (err, stdout, stderr) => err ? reject(err) : resolve({ stdout, stderr })));
  const context = vm.createContext({ execFile, promisify, path: path.win32, Buffer,
    process: { platform: "win32", env: { SystemRoot: "E:\\Windows", LOCALAPPDATA: "C:\\fixture\\local", APPDATA: "C:\\fixture\\roaming", ProgramFiles: "C:\\fixture\\programs" } },
    os: { tmpdir: () => "C:\\fixture\\tmp", homedir: () => "C:\\fixture\\home" },
    fs: { existsSync(p) { events.push({ kind: "exists", path: p }); return /ffmpeg\.exe$/.test(p); }, readdirSync() { return []; }, mkdirSync(p) { events.push({ kind: "mkdir", path: p }); } }
  });
  const raw = fs.readFileSync(path.join(repoRoot, "platform/win.mjs"), "utf8");
  const exports = [...raw.matchAll(/export (?:async )?function (\w+)/g)].map(m => m[1]);
  const executable = raw.replace(/^import .*;\r?\n/gm, "").replace(/\bexport (?=(?:async )?function)/g, "");
  vm.runInContext(executable + `\nthis.adapter = {${exports.join(",")}};`, context, { filename: "platform/win.mjs", timeout: 1000 });
  return { adapter: context.adapter, events };
}
