"use strict";
// Invoked by Inno from its private temp directory, never from a runtime being replaced.
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID, createHash } = require("node:crypto");
const { execFileSync } = require("node:child_process");
const { isDeepStrictEqual } = require("node:util");

const product = "ae-mcp-studio:win-x64";
const manifestName = "install-manifest.json";
const stateName = ".aemcp-state.json";
const pendingName = ".aemcp-pending.json";
const helper = "scripts/installer/maintain.cjs";
const requiredCep = ["cep/connection.cjs", "cep/updates.cjs", "cep/studio-actions.js"];
const hash = file => createHash("sha256").update(fs.readFileSync(file)).digest("hex");
const stat = file => fs.lstatSync(file, { throwIfNoEntry: false });
const read = file => JSON.parse(fs.readFileSync(file, "utf8"));
const same = (a,b) => path.relative(a,b) === "";
function useEn(options) {
  if (options && options.lang) return options.lang === "en";
  return /^en\b/i.test(String(process.env.AE_STUDIO_LANG || ""));
}
const msg = (en, zhText, enText) => (en ? enText : zhText);
function requireOk(condition, message) { if (!condition) throw Error(message); }
const busy = error => ["EPERM","EBUSY","EACCES","ENOTEMPTY"].includes(error.code);
function retryBusy(action) {
  for (let attempt=0;;attempt++) {
    try { return action(); }
    catch(error) {
      if (!busy(error) || attempt===3) throw error;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,100*(attempt+1));
    }
  }
}
function atomic(file, value) {
  const temp = file + "." + randomUUID();
  fs.writeFileSync(temp, JSON.stringify(value), { flag: "wx", flush: true });
  try { retryBusy(()=>fs.renameSync(temp, file)); }
  catch (error) { fs.unlinkSync(temp); throw error; }
}
function plainDir(dir, en = false) {
  const s = stat(dir);
  if (s) requireOk(s.isDirectory() && !s.isSymbolicLink(),
    msg(en, "目录被占用或是链接：" + dir, "Path is occupied or is a symbolic link/junction: " + dir));
}
function guardParents(dir, volume, en = false) {
  for (let p = dir; p !== path.dirname(p) && p !== volume; p = path.dirname(p)) plainDir(p, en);
}
function checkRel(rel, en = false) {
  requireOk(rel && !rel.includes("\\") && !rel.includes(":") &&
    rel.split("/").every(p => p && !/[. ]$/.test(p) && !/^\.git$/i.test(p)) &&
    /^(?:cep|server|runtime|platform|scripts|skills|node_modules|library\/bundled)\/|^(?:third-party\/.+\.(?:txt|md)|package(?:-lock)?\.json|LICENSE|THIRD_PARTY_NOTICES\.md|install-manifest\.json|检测安装\.cmd|导入旧版数据\.cmd)$/.test(rel),
    msg(en, "清单路径无效：" + rel, "Invalid manifest path: " + rel));
}
function inventory(root, files, options = {}) {
  const en = useEn(options);
  const checked = new Set();
  const result = {};
  for (const rel of Object.keys(files)) {
    checkRel(rel, en);
    const file = path.join(root, rel);
    for (let dir = path.dirname(file); !same(dir,root) && !checked.has(dir); dir = path.dirname(dir)) {
      plainDir(dir, en);
      checked.add(dir);
    }
    const info = stat(file);
    if (info) {
      requireOk(info.isFile() && !info.isSymbolicLink(),
        msg(en, "文件被替换为目录或链接：" + file, "File was replaced with a directory or link: " + file));
      result[rel] = hash(file);
    }
  }
  return result;
}
function junction(file, en = false) {
  const s = stat(file);
  if (!s) return null;
  requireOk(s.isSymbolicLink(),
    msg(en, "已有普通文件或目录，未覆盖：" + file, "Existing regular file or folder found; not overwritten: " + file));
  return fs.readlinkSync(file);
}
function linkId(file) {
  const s=fs.lstatSync(file,{bigint:true});
  return [s.dev,s.ino,s.birthtimeNs].join(":");
}
function matchesLink(file, dest, id) {
  return !!dest && stat(file)?.isSymbolicLink() && same(junction(file),dest) && (!id || linkId(file)===id);
}
function missingTarget(dir) {
  try { fs.statSync(dir); return false; }
  catch(error) { if(error.code==="ENOENT") return true; throw error; }
}
// Windows denies write access to a mapped image even when renaming it succeeds.
// Open existing files only, without truncating or writing a byte.
function checkInUse(root, files, en = false) {
  if (process.platform !== "win32") return;
  for (const rel of Object.keys(files)) {
    if (!/^(?:runtime\/node\.exe|.+\.(?:dll|node))$/i.test(rel)) continue;
    checkRel(rel, en);
    const file=path.join(root,rel);
    guardParents(path.dirname(file),root,en);
    const s=stat(file);
    if (!s) continue;
    requireOk(s.isFile(), msg(en, "运行库路径异常：" + file, "Unexpected runtime file entry: " + file));
    try { retryBusy(()=>fs.closeSync(fs.openSync(file,"r+"))); }
    catch (error) {
      throw Error(msg(en,
        "运行库被占用或不可写，请退出 AE 和 AI 客户端后重试：" + file + " (" + error.code + ")",
        "Runtime files are in use or locked. Quit After Effects and AI clients, then retry: " + file + " (" + error.code + ")"));
    }
  }
}
function removeEmpty(dir, end) {
  for (let d = dir; !same(d, end); d = path.dirname(d)) {
    if (!stat(d)) continue;
    try { fs.rmdirSync(d); } catch { break; } // Never descend into other content.
  }
}
function checkManifest(m, en = false) {
  requireOk(m.product === product && /^\d+\.\d+\.\d+$/.test(m.version) && m.files &&
    m.files["runtime/node.exe"] && m.files[helper] && m.files["server/index.mjs"],
    msg(en, "无法确认程序文件归属", "Cannot verify installation manifest ownership."));
  for (const [rel,sha] of Object.entries(m.files)) {
    checkRel(rel, en);
    requireOk(/^[a-f0-9]{64}$/.test(sha), msg(en, "清单校验值无效", "Invalid SHA-256 digest in manifest."));
  }
}

// Snapshot and compare-and-swap HKCU only. PowerShell receives data as JSON, never as source.
const registryScript = String.raw`
$ErrorActionPreference='Stop'
$env:PSModulePath="$PSHOME\Modules"
$op=$env:AE_STUDIO_REG | ConvertFrom-Json
$hk=[Microsoft.Win32.Registry]::CurrentUser
$result=@{}
foreach($n in $op.keys) {
  $key="Software\Adobe\CSXS.$n"
  $name="PlayerDebugMode"
  $k=$hk.OpenSubKey($key)
  $value=@{key=($null -ne $k);kind=$null;data=$null}
  if($k){
    if($k.GetValueNames() -contains $name){
      $value.kind=$k.GetValueKind($name).ToString()
      if($value.kind -in @('String','DWord')){ $value.data=$k.GetValue($name) }
    }
    $k.Close()
  }
  $result["$n"]=$value
  $change=$op.changes."$n"
  if(!$change){continue}
  if($value.key -ne $change.from.key -or $value.kind -cne $change.from.kind -or $value.data -cne $change.from.data){
    if($op.restore){continue}
    throw "CEP setting changed: $key"
  }
  $to=$change.to
  $k=$hk.CreateSubKey($key)
  try {
    if($to.kind){ $k.SetValue($name,$to.data,[Microsoft.Win32.RegistryValueKind]$to.kind) }
    else { $k.DeleteValue($name,$false) }
    $empty=($k.ValueCount -eq 0 -and $k.SubKeyCount -eq 0)
  } finally { $k.Close() }
  if(!$to.key -and $empty){ $hk.DeleteSubKey($key,$false) }
}
$result | ConvertTo-Json -Compress -Depth 4
`;
// CSXS 10 is the manifest minimum. Only revisit higher legacy keys on restore.
const debugKeys = ["10","11","12"];
const startMenuGroup = "AE MCP Studio";
const startMenuShortcuts = {
  zh: [
    { name: "检测安装.lnk", target: "检测安装.cmd" },
    { name: "导入旧版数据.lnk", target: "导入旧版数据.cmd" }
  ],
  en: [
    { name: "Verify Installation.lnk", target: "检测安装.cmd" },
    { name: "Import Legacy Data.lnk", target: "导入旧版数据.cmd" }
  ]
};
const shortcutScript = String.raw`
$ErrorActionPreference='Stop'
[Console]::OutputEncoding=[System.Text.Encoding]::UTF8
$env:PSModulePath="$PSHOME\Modules"
$op=$env:AE_STUDIO_LNK | ConvertFrom-Json
$sh=New-Object -ComObject WScript.Shell
$out=@{}
foreach($p in @($op.files)){
  if(Test-Path -LiteralPath $p -PathType Leaf){
    $sc=$sh.CreateShortcut($p)
    $out[$p]=@{target=[string]$sc.TargetPath;workdir=[string]$sc.WorkingDirectory;args=[string]$sc.Arguments}
  }
}
$out | ConvertTo-Json -Compress -Depth 3
`;
function inspectShortcuts(files) {
  if (process.platform !== "win32" || !files.length) return {};
  const exe = path.join(process.env.SystemRoot, "System32/WindowsPowerShell/v1.0/powershell.exe");
  const raw = execFileSync(exe, ["-NoLogo", "-NonInteractive", "-NoProfile", "-Command", shortcutScript], {
    windowsHide: true, encoding: "utf8", timeout: 15000,
    env: { ...process.env, AE_STUDIO_LNK: JSON.stringify({ files }) }
  });
  return raw && raw.trim() ? JSON.parse(raw) : {};
}
function cleanStaleShortcuts(root, lang, options = {}) {
  const programsDir = options.programsDir || process.env.AE_STUDIO_PROGRAMS_DIR ||
    (process.env.APPDATA ? path.join(process.env.APPDATA, "Microsoft", "Windows", "Start Menu", "Programs") : "");
  if (!programsDir || !path.isAbsolute(programsDir)) return [];
  const activeLang = lang === "en" ? "en" : "zh";
  const groupDir = path.join(programsDir, startMenuGroup);
  const progInfo = stat(programsDir);
  const dirInfo = stat(groupDir);
  if (!progInfo || !progInfo.isDirectory() || progInfo.isSymbolicLink()) return [];
  if (!dirInfo || !dirInfo.isDirectory() || dirInfo.isSymbolicLink()) return [];

  const candidates = [];
  for (const [key, items] of Object.entries(startMenuShortcuts)) {
    if (key === activeLang) continue;
    for (const item of items) {
      const file = path.join(groupDir, item.name);
      const info = stat(file);
      if (info && info.isFile() && !info.isSymbolicLink()) {
        candidates.push({ file, expectedTarget: path.join(root, item.target) });
      }
    }
  }
  if (!candidates.length) return [];

  const inspect = options.inspectShortcuts || inspectShortcuts;
  const inspected = inspect(candidates.map(c => c.file)) || {};
  const removed = [];
  for (const c of candidates) {
    const meta = inspected[c.file];
    if (!meta || typeof meta.target !== "string" || typeof meta.workdir !== "string") continue;
    if (!path.isAbsolute(meta.target) || !path.isAbsolute(meta.workdir)) continue;
    if (String(meta.args || "").trim() !== "") continue;
    if (!same(path.resolve(meta.target), path.resolve(c.expectedTarget))) continue;
    if (!same(path.resolve(meta.workdir), path.resolve(root))) continue;
    const again = stat(c.file);
    if (!again || !again.isFile() || again.isSymbolicLink()) continue;
    retryBusy(() => fs.unlinkSync(c.file));
    removed.push(c.file);
  }
  return removed;
}
const supported = value => value && [null,"String","DWord"].includes(value.kind);
function registry(changes = {}, restore = false, baseline = {}) {
  const keys=[...new Set([...debugKeys,...Object.keys(changes),...Object.keys(baseline)])];
  requireOk(keys.every(n=>/^(?:1\d|2\d|30)$/.test(n)),
    msg(useEn(), "调试设置范围异常", "Invalid CSXS debug registry key range."));
  const exe = path.join(process.env.SystemRoot, "System32/WindowsPowerShell/v1.0/powershell.exe");
  return JSON.parse(execFileSync(exe, ["-NoLogo","-NonInteractive","-NoProfile","-Command",registryScript],
    { windowsHide:true, encoding:"utf8", env:{...process.env, AE_STUDIO_REG:JSON.stringify({keys,changes,restore})} }));
}
const debugOn = {key:true,kind:"String",data:"1"};
function reverse(changes) {
  return Object.fromEntries(Object.entries(changes).map(([n, {from,to}]) => [n,{from:to,to:from}]));
}
function system(root, options = {}) {
  const en = useEn(options);
  const lang = en ? "en" : "zh";
  const links = [
    { file:path.join(process.env.APPDATA,"Adobe/CEP/extensions/com.aemcp.studio"), rel:"cep" },
    { file:path.join(process.env.USERPROFILE,".agents/skills/ae-mcp-studio"), rel:"skills/ae-mcp-studio" }
  ];
  return {
    links, registry,
    recognize(rel, target, restoring=false) {
      if (rel === "cep" && restoring) {
        // Uninstall runs a detached helper after the program files have moved.
        const manifest=fs.readFileSync(path.join(target,"CSXS/manifest.xml"),"utf8");
        requireOk(/ExtensionBundleId="com\.aemcp\.studio"/.test(manifest) &&
          ["index.html","panel.js"].every(name=>stat(path.join(target,name))?.isFile()),
          msg(en, "无法确认原面板归属", "Cannot verify original CEP panel ownership."));
      } else if (rel === "cep") require("../../cep/legacy.cjs").inspectInstallation(target, { lang });
      else requireOk(/^name:\s*ae-mcp-studio\s*$/m.test(fs.readFileSync(path.join(target,"SKILL.md"),"utf8")),
        msg(en, "无法确认原技能链接归属", "Cannot verify original skill link ownership."));
    },
    verify() {
      const cwd = path.join(process.env.SystemRoot, "System32");
      let raw;
      try {
        raw = execFileSync(path.join(root,"runtime/node.exe"),
          ["--no-global-search-paths",path.join(root,"scripts/verify-win-runtime.mjs"),"--json",...(en?["--en"]:[])],
          {cwd, windowsHide:true, encoding:"utf8", timeout:90000, env:{...process.env, AE_STUDIO_LANG:lang}});
      } catch (err) {
        raw = String(err.stdout || "");
      }
      let result = null;
      try { result = raw ? JSON.parse(raw) : null; } catch {}
      if (!result || !result.ok || result.checks.length !== 6) {
        const detail = result && result.error ? (" (" + result.error.stage + ": " + result.error.message + ") " + (result.error.advice || "")) :
          msg(en, "：未获得有效报告，请检查内置 Node 和检测脚本或修复安装。", ": No valid report. Check bundled Node and verification script or repair installation.");
        throw Error(msg(en, "独立运行检测失败" + detail, "Standalone runtime verification failed" + detail));
      }
    },
    cleanShortcuts(activeLang) {
      return cleanStaleShortcuts(root, activeLang);
    }
  };
}

function manager(root, sys, options = {}) {
  const en = useEn(options);
  requireOk(path.isAbsolute(root) && root === path.resolve(root) && root !== path.parse(root).root,
    msg(en, "请选择完整的本地安装目录", "Choose a full local installation folder (not a drive root)."));
  guardParents(root,sys.volume,en);
  for (let d=root; d!==path.dirname(d) && d!==sys.volume; d=path.dirname(d)) {
    requireOk(!stat(path.join(d,".git")),
      msg(en, "不能安装到源码仓库中：" + d, "Cannot install inside a Git source repository: " + d));
  }
  const state = path.join(root,stateName), pending = path.join(root,pendingName);
  for (const file of [state,pending]) {
    if (stat(file)) requireOk(stat(file).isFile(),
      msg(en, "安装记录不是普通文件：" + file, "Installation state file is not a regular file: " + file));
  }
  const target = link => path.join(root,link.rel);
  const saved = (link, id) => path.join(path.dirname(path.dirname(link.file)), ".ae-studio-original-" + id);
  const own = record => {
    requireOk(record.product === product && same(record.root, root) && /^[a-f0-9-]{36}$/.test(record.id),
      msg(en, "无法确认安装记录归属", "Cannot verify installation state ownership."));
    return record;
  };
  function load() {
    if (!stat(state)) return null;
    requireOk(stat(state).isFile(), msg(en, "安装记录不是普通文件", "Installation state entry is not a regular file."));
    const s = own(read(state));
    checkManifest(s, en);
    return s;
  }
  function preflight() {
    const s=load();
    requireOk(s, msg(en,
      "缺少归属记录，请先重新运行原安装包",
      "Installation record is missing. Re-run the installer to repair first."));
    checkInUse(root,s.files,en);
    return s;
  }
  function linkPlan(old, allowSwitch, id) {
    return sys.links.map((link,i) => {
      guardParents(path.dirname(link.file),sys.volume,en);
      const current = junction(link.file, en);
      const original = old ? old.original[i] : current;
      const backup = saved(link,id);
      if (old) {
        requireOk(!current || same(current,target(link)),
          msg(en, "链接已由其他安装接管：" + link.file, "Link was taken over by another installation: " + link.file));
      } else {
        requireOk(!stat(backup), msg(en, "链接备份位置被占用", "Link backup path is already occupied."));
        if (current) {
          requireOk(allowSwitch, msg(en,
            "已有链接，请核对后勾选切换选项：" + link.file + " → " + current,
            "Existing link detected. Go back and select the option to switch existing links: " + link.file + " -> " + current));
          requireOk(path.isAbsolute(current) && !same(current,target(link)),
            msg(en, "无法接管现有链接", "Cannot take over the existing link."));
          if (!missingTarget(current)) sys.recognize(link.rel, current);
        }
      }
      return {original, current, originalId:old ? old.originalIds?.[i] : current && linkId(link.file)};
    });
  }
  function attach(tx) {
    sys.links.forEach((link,i) => {
      const {current} = tx.links[i];
      if (current && same(current,target(link))) return;
      fs.mkdirSync(path.dirname(link.file), {recursive:true});
      requireOk(junction(link.file, en) === current,
        msg(en, "链接已变化：" + link.file, "Link changed concurrently: " + link.file));
      if (current) {
        requireOk(linkId(link.file)===tx.links[i].originalId && !stat(saved(link,tx.id)),
          msg(en, "原链接已变化", "Original link changed concurrently."));
        fs.renameSync(link.file,saved(link,tx.id));
      }
      fs.symlinkSync(target(link),link.file,"junction");
    });
  }
  function detach(record, rollback, owned) {
    sys.links.forEach((link,i) => {
      if (!rollback && !owned[i]) return;
      const original = rollback ? record.links[i].current : record.original[i];
      if (rollback && original && same(original,target(link))) return;
      guardParents(path.dirname(link.file),sys.volume,en);
      const backup = saved(link,record.id);
      const current = stat(link.file)?.isSymbolicLink() ? junction(link.file, en) : null;
      const id=rollback ? record.links[i].originalId : record.originalIds?.[i];
      if (current && same(current,target(link))) fs.unlinkSync(link.file);
      if (stat(link.file) || !matchesLink(backup,original,id)) return;
      if (!rollback) {
        // Never publish a stale source link or a directory repurposed by another app.
        try {
          if (missingTarget(original)) return;
          sys.recognize(link.rel,original,true);
        }
        catch { return; }
      }
      fs.renameSync(backup,link.file);
    });
  }
  function work(tx) { return path.join(root,".aemcp-work-" + tx.operation); }
  function cleanup(tx) {
    // Discard only the junction itself, after the removal commit point. Keep
    // legacy backups without identity evidence and any replacement at this path.
    if (tx.removing && !stat(state) && tx.originalIds) {
      sys.links.forEach((link,i)=>{
        const dest=tx.original[i], id=tx.originalIds[i];
        if (!id || !dest) return;
        const backup=saved(link,tx.id);
        guardParents(path.dirname(backup),sys.volume,en);
        if (matchesLink(backup,dest,id) && missingTarget(dest) && matchesLink(backup,dest,id))
          fs.unlinkSync(backup);
      });
    }
    // Only unlink named files. A new file, source checkout or junction is never recursively deleted.
    for (const sub of ["new","old"]) {
      const folder = path.join(work(tx),sub);
      if (!stat(folder)) continue;
      plainDir(folder, en);
      const listed = inventory(folder,tx.changes,{lang:en?"en":"zh"});
      for (const [rel,sha] of Object.entries(listed)) {
        const expected = tx.changes[rel][sub];
        if (sha === expected || (sub === "new" && expected && !tx.ready)) fs.unlinkSync(path.join(folder,rel));
      }
      for (const rel of Object.keys(tx.changes)) removeEmpty(path.dirname(path.join(folder,rel)),work(tx));
    }
    if (stat(work(tx))) fs.rmdirSync(work(tx));
    fs.unlinkSync(pending);
  }
  function journal() {
    if (!stat(pending)) return null;
    requireOk(stat(pending).isFile(), msg(en, "事务记录异常", "Pending transaction record is not a regular file."));
    const tx = own(read(pending));
    requireOk(/^[a-f0-9-]{36}$/.test(tx.operation), msg(en, "事务编号无效", "Invalid transaction operation ID."));
    plainDir(work(tx), en);
    const owner=load();
    if (owner) requireOk(owner.id===tx.id, msg(en, "事务与现有安装不匹配", "Pending transaction does not match the current installation."));
    if (!tx.removing) {
      const next=own(tx.next);
      checkManifest(next, en);
      requireOk(next.operation===tx.operation && next.id===tx.id,
        msg(en, "事务与安装记录不匹配", "Pending transaction does not match target state."));
      if (!owner) requireOk(Object.keys(next.files).length===Object.keys(tx.changes).length,
        msg(en, "缺少原安装记录", "Original installation state record is missing."));
    }
    for (const [rel,change] of Object.entries(tx.changes)) {
      checkRel(rel, en);
      if (!tx.removing) {
        requireOk(change.new===tx.next.files[rel] && (owner || !change.old),
          msg(en, "事务清单已变化：" + rel, "Transaction file list changed unexpectedly: " + rel));
      } else if (owner) requireOk(change.old===owner.files[rel],
        msg(en, "卸载清单已变化：" + rel, "Uninstall file list changed unexpectedly: " + rel));
    }
    return tx;
  }
  function cleanTransaction(tx, committed) {
    try { retryBusy(()=>cleanup(tx)); }
    catch(error) {
      if (committed) {
        return msg(en,
          "操作已完成，旧文件清理待重试。退出 AE 和 AI 客户端后重跑安装包。\n" + error.message,
          "Operation completed; temporary file cleanup is pending. Quit After Effects and AI clients, then re-run the installer.\n" + error.message);
      }
      if (!busy(error)) throw error;
      throw Error(msg(en,
        "旧文件暂被占用，请退出 AE 和 AI 客户端后重试：" + error.message,
        "Previous files are still in use. Quit After Effects and AI clients, then retry: " + error.message));
    }
  }
  function finish(commit, payload) {
    const tx=journal();
    if (!tx) {
      requireOk(!commit, msg(en, "缺少待提交的安装记录", "No pending installation transaction to commit."));
      return;
    }
    if (payload) {
      const file=path.join(payload,manifestName), manifest=read(file);
      requireOk(!tx.removing && tx.next.buildId===manifest.buildId &&
        isDeepStrictEqual(tx.next.files,{...manifest.files,[manifestName]:hash(file)}),
        msg(en, "待提交的安装包已变化", "Installer payload changed before commit."));
    }
    if (tx.removing) {
      // Once the state file is gone removal is committed. Only the quarantine can remain.
      if (stat(state)) {
        const owner = load();
        requireOk(owner.id === tx.id, msg(en, "卸载记录已经变化", "Uninstall state record changed concurrently."));
        const old = path.join(work(tx),"old");
        plainDir(old, en);
        const backups = inventory(old,tx.changes,{lang:en?"en":"zh"});
        inventory(root,tx.changes,{lang:en?"en":"zh"});
        for (const [rel,sha] of Object.entries(backups)) {
          const file = path.join(root,rel);
          requireOk(sha === owner.files[rel] && !stat(file),
            msg(en, "恢复时检测到外部改动：" + rel, "External modification detected during restore: " + rel));
          fs.renameSync(path.join(old,rel),file);
        }
        if (tx.restoring) {
          sys.registry(reverse(tx.settings),true);
          sys.links.forEach((link,i) => {
            if (!tx.owned[i]) return;
            const backup = saved(link,owner.id);
            guardParents(path.dirname(link.file),sys.volume,en);
            if (!stat(backup) && matchesLink(link.file,owner.original[i],owner.originalIds?.[i]))
              fs.renameSync(link.file,backup);
            if (!stat(link.file)) fs.symlinkSync(target(link),link.file,"junction");
          });
        }
      }
      if (!stat(state)) for(const rel of Object.keys(tx.changes)) removeEmpty(path.dirname(path.join(root,rel)),root);
      cleanTransaction(tx,false);
      return;
    }
    const committed = load()?.operation === tx.operation;
    if (!committed && commit) {
      requireOk(tx.ready && tx.applied, msg(en, "安装尚未验证", "Installation has not been verified yet."));
      verify(tx.next);
      atomic(state,tx.next);
    } else if (!committed && tx.ready) {
      checkInUse(root,tx.changes,en);
      const live=inventory(root,tx.changes,{lang:en?"en":"zh"});
      const old=path.join(work(tx),"old");
      plainDir(old, en);
      const backups=inventory(old,tx.changes,{lang:en?"en":"zh"});
      for (const [rel,change] of Object.entries(tx.changes)) {
        if (change.old && !backups[rel]) {
          requireOk(live[rel]===change.old, msg(en, "原文件或备份已变化：" + rel, "Original file or backup changed: " + rel));
          continue;
        }
        if (change.old) requireOk(backups[rel]===change.old, msg(en, "备份已变化：" + rel, "Backup file changed: " + rel));
        if (live[rel]) requireOk(live[rel]===change.new,
          msg(en, "恢复时检测到外部改动：" + rel, "External modification detected during rollback: " + rel));
      }
      if (tx.integrating) {
        sys.registry(reverse(tx.settings),true);
        detach(tx,true);
      }
      for (const [rel,change] of Object.entries(tx.changes)) {
        const file = path.join(root,rel);
        if (change.old && !backups[rel]) continue; // Not yet moved, or restored on a prior attempt.
        if (change.old) requireOk(backups[rel] === change.old, msg(en, "备份已变化：" + rel, "Backup file changed: " + rel));
        if (live[rel]) {
          requireOk(live[rel] === change.new,
            msg(en, "恢复时检测到外部改动：" + rel, "External modification detected during rollback: " + rel));
          fs.unlinkSync(file);
        }
        if (change.old) fs.renameSync(path.join(old,rel),file);
        else removeEmpty(path.dirname(file),root);
      }
    }
    if (commit && typeof sys.cleanShortcuts === "function") {
      const activeLang = (options && options.lang) || (process.env.AE_STUDIO_LANG ? (en ? "en" : "zh") : tx.next.lang);
      try { sys.cleanShortcuts(activeLang); }
      catch { /* Non-fatal: program files and state are already committed. */ }
    }
    return cleanTransaction(tx,commit);
  }
  function install(payload, allowSwitch = false) {
    const manifest=read(path.join(payload,manifestName));
    checkManifest(manifest, en);
    // Older installed builds predate these modules. Only require them in the incoming package.
    for (const rel of requiredCep) requireOk(manifest.files[rel],
      msg(en, "安装包缺少面板模块：" + rel, "Installer package is missing required CEP module: " + rel));
    const files={...manifest.files, [manifestName]:hash(path.join(payload,manifestName))};
    const prior=journal();
    if (prior && !prior.removing && prior.applied && !load()) {
      // Inno may already have written its own files. Resume the verified first
      // transaction in place, without accepting or removing anything by name.
      requireOk(isDeepStrictEqual(prior.next.files,files) && prior.next.buildId===manifest.buildId,
        msg(en, "首次安装尚未完成，请使用原安装包重试", "Initial installation was interrupted. Re-run the same installer build to resume."));
      checkInUse(root,files,en);
      verify(prior.next);
      sys.verify();
      return msg(en, "已恢复安装", "Installation resumed");
    }
    if (prior) finish(false);
    const old = load();
    if (old) {
      checkInUse(root,old.files,en);
      requireOk(manifest.version.localeCompare(old.version,"en",{numeric:true}) >= 0,
        msg(en, "不能覆盖更高版本", "Cannot downgrade over a newer installed version."));
    } else if (stat(root)) requireOk(!fs.readdirSync(root).length, msg(en,
      "首次安装请选择空目录，不能覆盖源码、旧版或其他文件。",
      "Choose an empty folder for a first install. Existing source, legacy, or user folders are never overwritten."));
    const actual=inventory(root,{...old?.files,...files},{lang:en?"en":"zh"});
    const changes={};
    for (const rel of new Set([...Object.keys(files),...Object.keys(old?.files || {})])) {
      if (actual[rel] === files[rel] && old?.files[rel]) continue;
      requireOk(!actual[rel] || old?.files[rel],
        msg(en, "新文件与已有内容冲突：" + rel, "Incoming file conflicts with an existing unmanaged file: " + rel));
      if (!files[rel] && actual[rel] !== old.files[rel]) continue;
      changes[rel]={old:actual[rel],new:files[rel]};
    }
    const id=old?.id || randomUUID(), operation=randomUUID();
    const links=linkPlan(old,allowSwitch,id);
    const previous=sys.registry();
    const settings={};
    const baseline={...old?.baseline};
    for (const n of debugKeys) {
      const from=previous[n];
      if (!supported(from) || String(from.data) === "1") continue;
      settings[n]={from,to:debugOn};
      baseline[n] ??= from;
    }
    const langPref = (options && options.lang) || (process.env.AE_STUDIO_LANG ? (en ? "en" : "zh") : (old?.lang || "zh"));
    const next={...manifest,root,id,operation,lang:langPref,files,baseline,original:links.map(l=>l.original),
      originalIds:links.map(l=>l.originalId)};
    const tx={product,root,id,operation,changes,settings,links,next,ready:false};
    fs.mkdirSync(root,{recursive:true});
    atomic(pending,tx);
    try {
      fs.mkdirSync(work(tx));
      for (const [rel,change] of Object.entries(changes)) {
        if (!change.new) continue;
        const staged=path.join(work(tx),"new",rel);
        fs.mkdirSync(path.dirname(staged),{recursive:true});
        fs.copyFileSync(path.join(payload,rel),staged,fs.constants.COPYFILE_EXCL);
        requireOk(hash(staged) === change.new, msg(en, "安装包校验失败：" + rel, "Staged file checksum mismatch: " + rel));
      }
      tx.ready=true;
      atomic(pending,tx);
      for (const [rel,change] of Object.entries(changes)) {
        const file=path.join(root,rel);
        if (change.old) {
          const backup=path.join(work(tx),"old",rel);
          fs.mkdirSync(path.dirname(backup),{recursive:true});
          requireOk(hash(file) === change.old, msg(en, "文件已变化：" + rel, "Installed file changed concurrently: " + rel));
          fs.renameSync(file,backup);
        }
        if (change.new) {
          fs.mkdirSync(path.dirname(file),{recursive:true});
          requireOk(!stat(file), msg(en, "目标被占用：" + rel, "Target file path is occupied: " + rel));
          fs.renameSync(path.join(work(tx),"new",rel),file);
        }
      }
      sys.verify();
      tx.integrating=true;
      atomic(pending,tx);
      attach(tx);
      sys.registry(settings);
      verify(next);
      tx.applied=true;
      atomic(pending,tx);
      return old
        ? (old.buildId === next.buildId ? msg(en, "已检测并修复", "Verified and repaired") : msg(en, "已升级", "Upgraded"))
        : msg(en, "已安装", "Installed");
    } catch(error) {
      try { finish(false); } catch(recovery) {
        throw Error(error.message + "\n" + msg(en,
          "恢复未完成，请保留原目录并重试：" + recovery.message,
          "Rollback incomplete; keep this folder and re-run the installer: " + recovery.message));
      }
      throw error;
    }
  }
  function verify(s = load()) {
    requireOk(s, msg(en, "找不到安装记录", "Installation record not found."));
    const live=inventory(root,s.files,{lang:en?"en":"zh"});
    for (const [rel,sha] of Object.entries(s.files)) {
      requireOk(live[rel]===sha, msg(en, "文件缺失或损坏：" + rel, "Missing or damaged program file: " + rel));
    }
    for (const link of sys.links) {
      const current=junction(link.file, en);
      requireOk(current && same(current,target(link)),
        msg(en, "链接异常：" + link.file, "Broken or mismatched link: " + link.file));
    }
    const values=sys.registry();
    for (const n of debugKeys) {
      const v=values[n];
      if (v && supported(v)) requireOk(String(v.data)==="1",
        msg(en, "调试设置异常：CSXS." + n, "CEP PlayerDebugMode is not enabled for CSXS." + n));
    }
    return s.buildId;
  }
  function uninstall() {
    finish(false);
    const s=preflight();
    const live=inventory(root,s.files,{lang:en?"en":"zh"});
    const tx={product,root,id:s.id,operation:randomUUID(),removing:true,settings:{},changes:{},
      original:s.original,originalIds:s.originalIds,
      owned:sys.links.map(link => {
        guardParents(path.dirname(link.file),sys.volume,en);
        return !!stat(link.file)?.isSymbolicLink() && same(junction(link.file, en),target(link));
      })};
    const current=sys.registry({},false,s.baseline);
    for(const [n,to] of Object.entries(s.baseline)) {
      if(supported(to) && current[n]?.kind === "String" && current[n].data === "1") tx.settings[n]={from:debugOn,to};
    }
    for (const [rel,sha] of Object.entries(live)) {
      if (sha === s.files[rel]) tx.changes[rel]={old:sha};
    }
    atomic(pending,tx);
    try {
      fs.mkdirSync(work(tx));
      for(const rel of Object.keys(tx.changes)) {
        const file=path.join(root,rel), backup=path.join(work(tx),"old",rel);
        fs.mkdirSync(path.dirname(backup),{recursive:true});
        fs.renameSync(file,backup);
      }
      tx.restoring=true;
      atomic(pending,tx);
      detach(s,false,tx.owned);
      sys.registry(tx.settings,true);
      fs.unlinkSync(state);
    } catch(error) {
      finish(false);
      throw error;
    }
    for(const rel of Object.keys(tx.changes)) removeEmpty(path.dirname(path.join(root,rel)),root);
    return cleanTransaction(tx,true);
  }
  return { install, verify, finish, uninstall, load, preflight };
}

function previousSource(original=[], explicit="") {
  if (explicit) return explicit;
  const [cep,skill]=original;
  const legacy=require("../../cep/legacy.cjs");
  if (cep) {
    try { legacy.inspectInstallation(cep); return cep; }
    catch { /* The old checkout may have moved. */ }
  }
  if (skill) {
    const repo=path.resolve(skill,"../..");
    try {
      if (same(skill,path.join(repo,"skills/ae-mcp-studio")) &&
          /^name:\s*ae-mcp-studio\s*$/m.test(fs.readFileSync(path.join(skill,"SKILL.md"),"utf8")) &&
          legacy.inspectInstallation(repo).complete) return repo;
    } catch { /* Ask for the original directory instead. */ }
  }
  return "";
}
async function migrationInput(original, explicit, ask, options = {}) {
  const en = useEn(options);
  const known=previousSource(original,explicit);
  if (known) return known;
  const selected=(await ask()).trim().replace(/^"(.*)"$/,"$1");
  requireOk(path.isAbsolute(selected),
    msg(en, "未选择旧版程序目录，已取消导入。", "No legacy directory selected; import cancelled."));
  return selected;
}
function detectSavedLang(dir) {
  try {
    const s = read(path.join(path.resolve(dir), stateName));
    if (s && (s.lang === "en" || s.lang === "zh")) return s.lang;
  } catch {}
  return "";
}
module.exports = { product, manager, inventory, registryScript, shortcutScript, cleanStaleShortcuts, inspectShortcuts, requiredCep, migrationInput, system };

if (require.main === module) {
  const rawArgs = process.argv.slice(2);
  const flagsOnly = rawArgs.filter(a => a === "--en" || a === "--zh");
  const [action,dir,receipt,arg] = rawArgs.filter(a => a !== "--en" && a !== "--zh");
  const cliLang = flagsOnly.includes("--en") ? "en"
    : flagsOnly.includes("--zh") ? "zh"
    : process.env.AE_STUDIO_LANG ? (/^en\b/i.test(process.env.AE_STUDIO_LANG) ? "en" : "zh")
    : (dir && detectSavedLang(dir)) || "zh";
  const en = cliLang === "en";
  process.env.AE_STUDIO_LANG = cliLang;

  const run = async () => {
    const root=path.resolve(dir || "");
    requireOk(process.platform==="win32" && process.arch==="x64" && /^[a-z]:\\/i.test(root),
      msg(en, "请选择本机 Windows x64 安装目录", "Choose a local Windows x64 installation folder."));
    const sys=system(root, { lang: cliLang });
    for (const p of [...sys.links.map(l=>l.file), ...["APPDATA","LOCALAPPDATA"].map(key=>path.join(process.env[key],"ae-mcp-studio"))]) {
      const rel=path.relative(p,root);
      requireOk(rel && (path.isAbsolute(rel) || rel.startsWith(".."+path.sep) || rel===".."),
        msg(en, "不可安装到个人数据或扩展目录", "Cannot install inside personal user data or CEP extension directories."));
    }
    const client=manager(root,sys,{ lang: cliLang });
    const payload=path.resolve(__dirname,"../..");
    switch(action) {
      case "apply": return client.install(payload,String(arg||"").split(",").includes("switch"));
      case "commit": return client.finish(true,payload) || msg(en, "已完成", "Completed");
      case "rollback": client.finish(false,payload); return msg(en, "已恢复", "Rolled back");
      case "preflight": client.preflight(); return msg(en, "可卸载", "Ready to uninstall");
      case "remove": return client.uninstall() || msg(en, "已卸载", "Uninstalled");
      case "check": {
        const id=client.verify();
        sys.verify();
        return msg(en,
          "程序文件、链接、CEP 设置和独立运行检测通过。\n" + id,
          "Program files, links, CEP debug settings, and standalone runtime checks passed.\n" + id);
      }
      case "migrate": {
        const input=await migrationInput(client.load()?.original,process.env.AE_STUDIO_LEGACY_DIR,async()=>{
          const ui=require("node:readline/promises").createInterface({input:process.stdin,output:process.stdout});
          try {
            return await ui.question(msg(en,
              "请输入或拖入旧版 AE MCP Studio 文件夹，直接回车取消：",
              "Enter or drag your legacy AE MCP Studio folder here, or press Enter to cancel: "));
          } finally { ui.close(); }
        }, { lang: cliLang });
        const result=require("node:child_process").spawnSync(process.execPath,[
          "--no-global-search-paths",path.join(root,"scripts/migrate-user-data.mjs"),"--ask",...(en?["--en"]:[]),input
        ],{stdio:"inherit",cwd:root,env:{...process.env,AE_STUDIO_LANG:cliLang}});
        requireOk(result.status===0, msg(en, "导入未完成，请核对上方提示。", "Import did not complete; check the messages above."));
        return "";
      }
      case "connection": {
        const entry=path.join(root,"cep/connection.cjs");
        const flags=String(arg||"").split(",");
        const wantEn = flags.includes("en") || (en && !flags.includes("zh"));
        return execFileSync(path.join(root,"runtime/node.exe"),
          ["--no-global-search-paths",entry,root,...(flags.includes("json")?["--json"]:[]),...(wantEn?["--en"]:[])],
          {cwd:root,timeout:15000,windowsHide:true,encoding:"utf8"}).trim();
      }
      default: throw Error(msg(en, "未知操作", "Unknown maintenance action."));
    }
  };
  run().catch(e=>{
    process.exitCode=1;
    return String(e.message).slice(0,1800);
  }).then(message=>{
    if (receipt && receipt!=="-") fs.writeFileSync(receipt,"\uFEFF"+message,"utf8");
    else console.log(message);
  });
}
