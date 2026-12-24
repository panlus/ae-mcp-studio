"use strict";
// User-scoped installer. CEP, the craft guide and client commands always use
// the installed app, even when the setup assistant runs from a mounted image.
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { randomUUID, createHash } = require("node:crypto");
const { execFileSync } = require("node:child_process");
const { isDeepStrictEqual: equal } = require("node:util");
const legacy = require("../../cep/legacy.cjs");
const data = require("../../cep/user-data.cjs");
const { createConnection } = require("../../cep/connection.cjs");
const join = path.join;
const stat = file => fs.lstatSync(file, { throwIfNoEntry: false });
const read = file => fs.readFileSync(file, "utf8");
const product = "ae-mcp-studio:mac-arm64";
const resources = "Contents/Resources/studio";
const keys = ["10", "11", "12"];
const enabled = { type: "string", value: "1" };
const exec = (file, args) => execFileSync(file, args, { encoding: "utf8", stdio: "pipe" }).trim();

function preferences(prefix = "com.adobe.CSXS.") {
  const types = { string: "-string", integer: "-int", boolean: "-bool" };
  const command = (n, op, ...args) => exec("/usr/bin/defaults", [op, prefix + n, "PlayerDebugMode", ...args]);
  return {
    get(n) {
      let value;
      try { value = command(n, "read"); }
      catch (e) {
        if (/does not exist/i.test(String(e.stderr))) return null;
        throw e;
      }
      const type = command(n, "read-type").split(/\s+/).pop();
      if (!Object.hasOwn(types, type) || !/^[01]$/.test(value)) throw Error(prefix + n + " PlayerDebugMode: " + value);
      return { type, value };
    },
    set(n, item) {
      if (item === null) command(n, "delete");
      else command(n, "write", types[item.type], item.value);
    }
  };
}

function verifyFiles(root) {
  const manifest = JSON.parse(read(join(root, "install-manifest.json")));
  if (manifest.product !== product || manifest.version !== JSON.parse(read(join(root, "package.json"))).version ||
      !["runtime/node", "server/index.mjs", "cep/panel.js", "cep/CSXS/manifest.xml",
        "scripts/installer/mac-maintain.cjs", "scripts/verify-mac-runtime.mjs"].every(k => manifest.files[k])) {
    throw Error("Invalid AE MCP Studio installation manifest.");
  }
  for (const [rel, hash] of Object.entries(manifest.files)) {
    const file = join(root, rel);
    if (path.isAbsolute(rel) || rel.split(/[\\/]/).includes("..") || !stat(file)?.isFile() ||
        createHash("sha256").update(fs.readFileSync(file)).digest("hex") !== hash) {
      throw Error("Missing or modified file / 文件缺失或已更改\n" + rel);
    }
  }
  return manifest;
}

function verifyRuntime(root, en) {
  verifyFiles(root);
  const args = ["--no-global-search-paths", join(root, "scripts/verify-mac-runtime.mjs"), "--json", en ? "--en" : "--zh"];
  try { exec(join(root, "runtime/node"), args); }
  catch (err) {
    let failure;
    try { failure = JSON.parse(err.stdout).error; } catch {}
    throw failure ? Error(failure.advice + "\n" + failure.message) : err;
  }
}

function trash(file) {
  // Ask Foundation to move the complete previous bundle to the user's Trash.
  // Never recursively delete contents supplied by an earlier installation.
  const js = 'function run(a) {ObjC.import("Foundation"); if (!$.NSFileManager.defaultManager.trashItemAtURLResultingItemURLError($.NSURL.fileURLWithPath(a[0]), null, null)) throw Error(a[0]);}';
  exec("/usr/bin/osascript", ["-l", "JavaScript", "-e", js, file]);
}

function manager({ home = os.homedir(), source = path.resolve(__dirname, "../../../../.."),
  prefs = preferences(), verify = verifyRuntime, retire = trash, en = false,
  copy = (src, dst) => exec("/usr/bin/ditto", [src, dst]) } = {}) {
  const tr = (zh, english) => en ? english : zh;
  const lang = { lang: en ? "en" : "zh" };
  const app = join(home, "Applications", "AE MCP Studio.app");
  const sameApp = fs.existsSync(app) && fs.realpathSync(app) === fs.realpathSync(source);
  const root = join(app, resources);
  const profile = join(home, "Library/Application Support");
  const store = join(profile, "ae-mcp-studio");
  const receipt = join(store, "mac-install.json");
  const targets = [
    { file: join(profile, "Adobe/CEP/extensions/com.aemcp.studio"), dest: join(root, "cep") },
    { file: join(home, ".agents/skills/ae-mcp-studio"), dest: join(root, "skills/ae-mcp-studio") }
  ];
  function conflict(file) {
    throw Error(tr("此位置已有其他内容，未覆盖。请检查 ", "Existing content kept. Check ") + file);
  }
  function load() {
    if (!stat(receipt)) return null;
    if (!stat(receipt).isFile()) conflict(receipt);
    const state = JSON.parse(read(receipt));
    if (state?.product !== product || !Array.isArray(state.links) || state.links.length !== 2 ||
        !state.links.every(x => x === null || (typeof x === "string" && x.length)) ||
        !keys.every(k => state.prefs?.[k] === null ||
          (["string","integer","boolean"].includes(state.prefs?.[k]?.type) && /^[01]$/.test(state.prefs[k].value)))) conflict(receipt);
    return state;
  }
  function readLink(file) {
    if (!stat(file)) return null;
    if (!stat(file).isSymbolicLink()) conflict(file);
    return fs.readlinkSync(file);
  }
  function matches(link, current) {
    return current !== null && path.resolve(path.dirname(link.file), current) === link.dest;
  }
  function relink(link, before, after) {
    if (readLink(link.file) !== before) conflict(link.file);
    if (before === after) return;
    fs.mkdirSync(path.dirname(link.file), { recursive: true });
    if (after === null) fs.unlinkSync(link.file);
    else if (before === null) fs.symlinkSync(after, link.file, "dir");
    else {
      const tmp = link.file + "." + randomUUID();
      fs.symlinkSync(after, tmp, "dir");
      try { fs.renameSync(tmp, link.file); }
      catch (err) { fs.unlinkSync(tmp); throw err; }
    }
  }
  function validate() {
    verify(root, en);
    for (const link of targets) if (!matches(link, readLink(link.file))) conflict(link.file);
    for (const k of keys) if (prefs.get(k)?.value !== "1") throw Error("Adobe CSXS." + k + " PlayerDebugMode");
  }
  function apply(remove, confirm) {
    const current = load();
    if (remove && !current) conflict(receipt);
    if (stat(app) && (!stat(app).isDirectory() || (!current && !sameApp))) conflict(app);
    if (current && stat(app)) {
      // Allow repair of a damaged install, but never replace an unrelated app.
      const id = join(app, "Contents/Info.plist");
      if (!stat(id)?.isFile() || !read(id).includes("<string>com.aemcp.studio.setup</string>")) conflict(app);
    }
    const oldLinks = targets.map(link => {
      if (remove && stat(link.file) && !stat(link.file).isSymbolicLink()) return null;
      return readLink(link.file);
    });
    const takeover = [];
    if (!remove) targets.forEach((link, i) => {
      const before = oldLinks[i];
      if (!before || matches(link, before)) return;
      if (current) conflict(link.file);
      const dest = path.resolve(path.dirname(link.file), before);
      if (i === 0) legacy.inspectInstallation(dest, lang);
      else if (!/^name:\s*ae-mcp-studio\s*$/m.test(read(join(dest, "SKILL.md")))) conflict(dest);
      takeover.push(dest);
    });
    if (takeover.length && !confirm?.(takeover)) throw Error(tr("已取消", "Cancelled"));
    const oldPrefs = Object.fromEntries(keys.map(k => [k, prefs.get(k)]));
    const state = current || { product, prefs: oldPrefs,
      links: oldLinks.map((x, i) => matches(targets[i], x) ? null : x) };
    const rollbacks = [];
    fs.mkdirSync(store, { recursive: true });
    fs.mkdirSync(path.dirname(app), { recursive: true });
    const tmp = fs.mkdtempSync(join(path.dirname(app), ".ae-mcp-"));
    const fresh = join(tmp, "new.app");
    const previous = join(tmp, "AE MCP Studio.app");
    const next = receipt + "." + randomUUID();
    const move = (from, to) => {
      if (stat(to)) conflict(to);
      fs.renameSync(from, to);
      rollbacks.push(() => { if (stat(from)) conflict(from); fs.renameSync(to, from); });
    };
    try {
      if (!remove) {
        if (!sameApp) {
          copy(source, fresh);
          verifyFilesForCopy(fresh);
        }
        if (!current) fs.writeFileSync(next, JSON.stringify(state), { flag: "wx", mode: 0o600 });
      }
      if ((remove || !sameApp) && stat(app)) move(app, previous);
      if (!remove && !sameApp) move(fresh, app);
      targets.forEach((link, i) => {
        const before = oldLinks[i];
        if (remove && !matches(link, before)) return;
        const after = remove ? state.links[i] : link.dest;
        if (before === after) return;
        relink(link, before, after);
        rollbacks.push(() => relink(link, after, before));
      });
      for (const k of keys) {
        const before = oldPrefs[k];
        if (remove ? !equal(before, enabled) : before?.value === "1") continue;
        const after = remove ? state.prefs[k] : enabled;
        if (equal(before, after)) continue;
        if (!equal(prefs.get(k), before)) conflict("CSXS." + k);
        prefs.set(k, after);
        rollbacks.push(() => { if (equal(prefs.get(k), after)) prefs.set(k, before); });
      }
      if (remove) fs.unlinkSync(receipt);
      else {
        validate();
        if (!current) move(next, receipt);
      }
    } catch (error) {
      for (const undo of rollbacks.reverse()) {
        try { undo(); } catch (e) { error.message += "\n" + e.message + "\n" + tmp; }
      }
      throw error;
    } finally {
      if (stat(next)) fs.unlinkSync(next);
      if (stat(fresh)) fs.rmSync(fresh, { recursive: true, force: true });
      if (!stat(previous)) fs.rmdirSync(tmp);
    }
    if (stat(previous)) {
      try { retire(previous); fs.rmdirSync(tmp); }
      catch { throw Error(tr("操作完成，旧程序保留在 ", "Operation completed. Previous app kept at ") + previous); }
    }
  }
  function verifyFilesForCopy(folder) {
    if (verify === verifyRuntime) verifyFiles(join(folder, resources));
  }
  return {
    app, sameApp, installed: () => !!load(),
    install: confirm => apply(false, confirm),
    uninstall: () => apply(true),
    check: validate,
    prompt: () => createConnection(root, lang).prompt,
    migrate(input, apply) {
      return legacy.migrate(legacy.inspectInstallation(input, lang).legacy, data.paths(), apply, lang);
    }
  };
}
module.exports = { manager, preferences, verifyFiles };

if (require.main === module) {
  const ui = require("./mac-ui.cjs");
  let en = !Intl.DateTimeFormat().resolvedOptions().locale.startsWith("zh");
  try {
    if (process.platform !== "darwin" || process.arch !== "arm64") throw Error("Requires Apple silicon / 需要 Apple Silicon");
    try { en = !/^zh/i.test(exec("/usr/bin/defaults", ["read", "-g", "AppleLocale"])); } catch {}
    ui.run(manager({ en }), en);
  } catch (err) { ui.showError(err, en); process.exitCode = 1; }
}
