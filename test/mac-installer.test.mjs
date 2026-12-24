import assert from "node:assert/strict";
import test from "node:test";
import os from "node:os";
import fs from "node:fs";
import { join } from "node:path";
import { manager, verifyFiles } from "../scripts/installer/mac-maintain.cjs";
import { createHash } from "node:crypto";

const rel = "Contents/Resources/studio";
const put = (p, s) => { fs.mkdirSync(join(p, ".."), { recursive: true }); fs.writeFileSync(p, s); };
const get = p => fs.readFileSync(p, "utf8");
// The fixture contains only regular files. Avoid the Windows Node 22.24
// cpSync crash on recursive copies with non-ASCII paths.
function copyFixture(src, dst) {
  fs.mkdirSync(dst);
  for (const item of fs.readdirSync(src, { withFileTypes:true })) {
    const copy = item.isDirectory() ? copyFixture : fs.copyFileSync;
    copy(join(src, item.name), join(dst, item.name));
  }
}
const start = { 10:null, 11:{type:"integer",value:"0"}, 12:{type:"boolean",value:"1"} };

function fixture(t) {
  const home = fs.mkdtempSync(join(os.tmpdir(), "AE 试装 (05B) "));
  t.after(() => fs.rmSync(home, { recursive:true, force:true }));
  const source = join(home, "Volumes", "AE MCP Studio.app");
  const payload = join(source, rel);
  put(join(source, "Contents/Info.plist"), "<string>com.aemcp.studio.setup</string>");
  put(join(payload, "cep/CSXS/manifest.xml"), '<ExtensionManifest ExtensionBundleId="com.aemcp.studio" ExtensionBundleVersion="0.4.0"/>');
  put(join(payload, "cep/index.html"), "html");
  put(join(payload, "cep/panel.js"), "window.__adobe_cep__");
  put(join(payload, "skills/ae-mcp-studio/SKILL.md"), "name: ae-mcp-studio\n");
  put(join(payload, "package.json"), '{"name":"ae-mcp-studio","version":"0.4.0"}');
  put(join(payload, "server/index.mjs"), "server");
  put(join(payload, "runtime/node"), "test");
  const prefs = structuredClone(start);
  const opt = { home, source,
    verify(root) { assert.equal(get(join(root, "server/index.mjs")), "server"); },
    prefs:{ get:k=>prefs[k], set:(k, v)=>{ prefs[k]=v; } },
    copy:copyFixture,
    retire:file=>fs.renameSync(file,fs.mkdtempSync(join(home,"trash-")) + "/old.app")
  };
  const installed = manager(opt);
  const root = join(installed.app, rel);
  const cep = join(home, "Library/Application Support/Adobe/CEP/extensions/com.aemcp.studio");
  const skill = join(home, ".agents/skills/ae-mcp-studio");
  const receipt = join(home, "Library/Application Support/ae-mcp-studio/mac-install.json");
  // A Windows test process may not have permission to create symbolic links.
  // Exercise the same link transitions with directory junctions on Windows.
  if (process.platform === "win32") {
    const symlink = fs.symlinkSync;
    t.mock.method(fs, "symlinkSync", (target, file) => symlink(target, file, "junction"));
    // POSIX rename replaces an existing symlink. Windows cannot replace a
    // directory junction in one call. Adapt only our two simulated links.
    const rename = fs.renameSync;
    t.mock.method(fs, "renameSync", (src, dst) => {
      if ([cep,skill].includes(dst) && fs.lstatSync(src).isSymbolicLink() &&
          fs.lstatSync(dst, {throwIfNoEntry:false})?.isSymbolicLink()) fs.unlinkSync(dst);
      rename(src, dst);
    });
  }
  const link = (target,file) => {
    fs.mkdirSync(join(file,".."),{recursive:true});
    fs.symlinkSync(target,file,"dir");
  };
  return { opt,home,payload,root,cep,skill,receipt,prefs,installed,link };
}

test("Mac install, repair and uninstall preserve previous preferences and personal files", t => {
  const {opt,installed:m,root,cep,skill,receipt,prefs} = fixture(t);
  assert.equal(m.installed(),false);
  m.install();
  assert.equal(m.installed(),true);
  assert.equal(manager({...opt,source:m.app}).sameApp,true);
  assert.equal(fs.realpathSync(cep),fs.realpathSync(join(root,"cep")));
  assert.equal(fs.realpathSync(skill),fs.realpathSync(join(root,"skills/ae-mcp-studio")));
  assert.equal(prefs[10].value,"1");
  const original=get(receipt);
  const personal=join(receipt,"../snippets/我的.json");
  put(personal,"kept");
  if (process.platform !== "win32") assert(m.prompt().includes(join(fs.realpathSync(root),"runtime/node")));
  put(join(root,"server/index.mjs"),"broken");
  assert.throws(()=>m.check());
  m.install();
  m.check();
  assert.equal(get(receipt),original);
  m.uninstall();
  for(const file of [cep,skill,m.app,receipt]) assert.equal(fs.lstatSync(file,{throwIfNoEntry:false}),undefined);
  assert.deepEqual(prefs,start);
  assert.equal(get(personal),"kept");
});

test("Mac link takeover needs consent, rolls back failed verification and restores the original links", t => {
  const {opt,installed:m,payload,cep,skill,link,prefs} = fixture(t);
  link(join(payload,"cep"),cep);
  link(join(payload,"skills/ae-mcp-studio"),skill);
  const before=[fs.readlinkSync(cep),fs.readlinkSync(skill)];
  assert.throws(()=>m.install(()=>false),/取消/);
  const broken=manager({...opt,verify(){throw Error("fault");}});
  assert.throws(()=>broken.install(dirs=>dirs.length===2),/fault/);
  assert.deepEqual(prefs,start);
  assert.equal(m.installed(),false);
  assert.equal(fs.existsSync(m.app),false);
  assert.deepEqual([fs.readlinkSync(cep),fs.readlinkSync(skill)],before);
  m.install(()=>true);
  m.install();
  m.uninstall();
  assert.deepEqual([fs.readlinkSync(cep),fs.readlinkSync(skill)],before);
});

test("Mac never overwrites a regular folder, a foreign app, or a changed CEP target", t => {
  const {installed:m,cep,prefs,link,home} = fixture(t);
  fs.mkdirSync(m.app,{recursive:true});
  assert.throws(()=>m.install(),/已有其他/);
  fs.rmdirSync(m.app);
  fs.mkdirSync(cep,{recursive:true});
  assert.throws(()=>m.install(),/已有其他/);
  fs.rmdirSync(cep);
  m.install();
  fs.unlinkSync(cep);
  link(home,cep);
  prefs[10] = {type:"string",value:"0"};
  assert.throws(()=>m.install(),/已有其他/);
  m.uninstall();
  assert.equal(fs.realpathSync(cep),fs.realpathSync(home));
  assert.equal(prefs[10].value,"0");
  fs.unlinkSync(cep);
});

test("Mac repair failure keeps the previous app, links and receipt", t => {
  const {opt,installed:m,root,receipt} = fixture(t);
  m.install();
  const initial=get(receipt);
  put(join(root,"before"),"original");
  const broken=manager({...opt,verify(){throw Error("broken");}});
  assert.throws(()=>broken.install(),/broken/);
  assert.equal(get(receipt),initial);
  assert.equal(get(join(root,"before")),"original");
  m.check();
});

test("Mac manifest detects corrupt, missing and external files", t => {
  const {payload} = fixture(t);
  const files={};
  for(const rel of ["runtime/node","server/index.mjs","cep/panel.js","cep/CSXS/manifest.xml","scripts/installer/mac-maintain.cjs","scripts/verify-mac-runtime.mjs"]) {
    const file=join(payload,rel);
    if(!fs.existsSync(file)) put(file,"script");
    files[rel]=createHash("sha256").update(get(file)).digest("hex");
  }
  const write=()=>put(join(payload,"install-manifest.json"),JSON.stringify({product:"ae-mcp-studio:mac-arm64",version:"0.4.0",files}));
  write();verifyFiles(payload);
  files["../other"]="unknown";write();assert.throws(()=>verifyFiles(payload),/other/);
  delete files["../other"];write();
  put(join(payload,"runtime/node"),"changed");
  assert.throws(()=>verifyFiles(payload),/runtime\/node/);
  fs.unlinkSync(join(payload,"runtime/node"));
  assert.throws(()=>verifyFiles(payload),/runtime\/node/);
});
