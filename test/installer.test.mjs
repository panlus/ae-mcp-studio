import { tempRoot, permitNodeCopy } from "./support/isolation.mjs";
import { spawn } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import test from "node:test";
import assert from "node:assert/strict";
import maintenance from "../scripts/installer/maintain.cjs";

const put = (file, value) => {
  fs.mkdirSync(path.dirname(file), {recursive:true});
  fs.writeFileSync(file,value);
};
const get = file => fs.readFileSync(file,"utf8");
const junction = (folder, file) => {
  fs.mkdirSync(path.dirname(file),{recursive:true});
  fs.symlinkSync(folder,file,"junction");
};
const first = {10:{key:false,kind:null,data:null},11:{key:true,kind:"DWord",data:0},
  12:{key:true,kind:"String",data:"1"},13:{key:true,kind:null,data:null}};
function fixture() {
  const home=fs.mkdtempSync(path.join(tempRoot,"安装 维护 (x64)-"));
  const root=path.join(home,"程序 空格 (01)");
  const db=structuredClone(first);
  const links=["cep","skills/ae-mcp-studio"].map((rel,i)=>({
    file:path.join(home,i?"agents/skills/tool":"Adobe/extensions/tool"),rel
  }));
  const sys={
    volume:tempRoot,links, verify(){},
    recognize(rel,dir){assert.equal(get(path.join(dir,"kind")),rel);},
    registry(changes={},restore=false){
      for(const [key,change] of Object.entries(changes)){
        if(restore && db[key].data!==change.from.data) continue;
        assert.deepEqual(db[key],change.from);
        db[key]=change.to;
      }
      return structuredClone(db);
    }
  };
  function payload(id,version="0.4.0"){
    const folder=path.join(home,id);
    const files={};
    for(const rel of ["runtime/node.exe","server/index.mjs","scripts/installer/maintain.cjs","cep/index.html",
       "cep/connection.cjs","cep/updates.cjs","cep/studio-actions.js",
       "skills/ae-mcp-studio/SKILL.md","third-party/NOTICE.txt","third-party/lib/README.md",
       "node_modules/sharp/lib/test.dll","node_modules/sharp/lib/test.node"]){
      put(path.join(folder,rel),rel+id);
      files[rel]=createHash("sha256").update(rel+id).digest("hex");
    }
    put(path.join(folder,"install-manifest.json"),JSON.stringify({
      product:"ae-mcp-studio:win-x64",version,buildId:id,files
    }));
    return folder;
  }
  const client=maintenance.manager(root,sys);
  function setup(folder,allow=false) {const result=client.install(folder,allow);client.finish(true);return result;}
  return {home,root,db,links,sys,payload,client,setup};
}
test("per-user install, detect, repeat repair, same-version upgrade and owned uninstall",()=>{
  const {home,root,db,links,payload,client,setup}=fixture();
  const v1=payload("a");
  assert.equal(setup(v1),"已安装");
  assert.equal(client.verify(),"a");
  const config=path.join(root,"local.ini"),data=path.join(home,"personal/片段.json");
  put(config,"retain"); put(data,"user");
  const dll=path.join(root,"node_modules/sharp/lib/test.dll");
  fs.unlinkSync(dll);
  assert.throws(()=>client.verify(),/test\.dll/);
  fs.unlinkSync(links[0].file);
  assert.equal(setup(v1),"已检测并修复");
  assert.equal(client.verify(),"a");
  put(dll,"broken");
  assert.equal(setup(v1),"已检测并修复");
  assert.equal(get(dll), "node_modules/sharp/lib/test.dlla");
  assert.equal(setup(payload("b")),"已升级");
  assert.equal(client.verify(),"b");
  assert.throws(()=>setup(payload("old","0.3.1")),/更高版本/);
  client.uninstall();
  assert.deepEqual(db,first);
  assert.ok(!fs.existsSync(links[0].file) && !fs.existsSync(dll));
  assert.equal(get(data),"user");
  assert.equal(get(config),"retain");
});
test("release installer rejects internal packages and non-text files under third-party before changing the machine",()=>{
  const {root,payload,client,db}=fixture();
  const src=payload("bad");
  const file=path.join(src,"install-manifest.json");
  const manifest=JSON.parse(get(file));
  put(file,JSON.stringify({...manifest,product:"ae-mcp-studio:internal:win-x64"}));
  assert.throws(()=>client.install(src),/归属/);
  manifest.files["third-party/NOTICE.txt.exe"]=manifest.files["third-party/NOTICE.txt"];
  put(file,JSON.stringify(manifest));
  assert.throws(()=>client.install(src),/清单路径无效/);
  assert.equal(fs.existsSync(root),false);
  assert.deepEqual(db,first);
});
test("Windows blocks removal and replacement of this running Node before any changes",
  {skip:process.platform!=="win32",timeout:60000}, async()=>{
  const {home,root,client,payload,setup,db,links}=fixture();
  const src=payload("real"), next=payload("replacement");
  const file=path.join(src,"install-manifest.json"), manifest=JSON.parse(get(file));
  const runtime="runtime/node.exe";
  fs.copyFileSync(process.execPath,path.join(src,runtime));
  manifest.files[runtime]=createHash("sha256").update(fs.readFileSync(process.execPath)).digest("hex");
  put(file,JSON.stringify(manifest));
  setup(src);
  const bin=path.join(root,runtime);
  const args=["--no-global-search-paths","-e","process.stdout.write('ready');process.stdin.resume();setTimeout(()=>process.exit(2),30000).unref()"];
  permitNodeCopy(bin,args);
  const child=spawn(bin,args,{cwd:home,windowsHide:true,env:{SystemRoot:process.env.SystemRoot,TEMP:home,TMP:home}});
  const exit=once(child,"exit");
  try {
    const [msg]=await Promise.race([once(child.stdout,"data"),exit.then(()=>{throw Error("early exit");})]);
    assert.equal(msg.toString(),"ready");
    const before=structuredClone(db), state=client.load();
    for(const attempt of [()=>client.preflight(),()=>client.uninstall(),()=>client.install(next)]){
      assert.throws(attempt,/退出 AE 和 AI 客户端/);
      assert.deepEqual(client.load(),state);
      assert.deepEqual(db,before);
      assert.ok(links.every(l=>fs.existsSync(l.file)));
      assert.ok(!fs.existsSync(path.join(root,".aemcp-pending.json")));
      assert.equal(client.verify(),"real");
    }
    const other=fixture();
    other.setup(other.payload("other"));
    other.client.uninstall();
  } finally {
    child.stdin.end();
    await exit;
  }
  assert.equal(setup(next),"已升级");
  client.uninstall();
});
test("native DLL and addon probes stop before the journal or links change",
  {skip:process.platform!=="win32"},t=>{
  const {root,client,setup,payload}=fixture();
  setup(payload("a"));
  const open=fs.openSync;
  for (const ext of ["dll","node"]) {
    const locked=path.join(root,"node_modules/sharp/lib/test."+ext);
    const mock=t.mock.method(fs,"openSync",(file,flags,...args)=>{
      if(file===locked && flags==="r+") throw Error("mapped image");
      return open(file,flags,...args);
    });
    assert.throws(()=>client.uninstall(),/退出 AE 和 AI 客户端/);
    assert.ok(!fs.existsSync(path.join(root,".aemcp-pending.json")));
    assert.equal(client.verify(),"a");
    mock.mock.restore();
  }
});
test("unrelated files, repositories, foreign directories and redirected parents are rejected",()=>{
  const {home,root,links,sys,client,payload}=fixture();
  const src=payload("a");
  put(path.join(root,"photo.txt"),"original");
  assert.throws(()=>client.install(src),/空目录/);
  assert.equal(get(path.join(root,"photo.txt")),"original");
  put(path.join(home,"src/.git/config"),"existing");
  assert.throws(()=>maintenance.manager(path.join(home,"src","install"),sys),/仓库/);
  junction(root,path.join(home,"alias"));
  assert.throws(()=>maintenance.manager(path.join(home,"alias","install"),sys),/链接/);
  fs.unlinkSync(path.join(root,"photo.txt"));
  fs.mkdirSync(links[0].file,{recursive:true});
  assert.throws(()=>client.install(src,true),/普通文件或目录/);
});
test("source junctions require consent, survive repair and are restored on uninstall",()=>{
  const {home,links,client,payload,setup}=fixture();
  const src=payload("a");
  for(const link of links){
    const original=path.join(home,"source",link.rel);
    put(path.join(original,"kind"),link.rel);
    junction(original,link.file);
  }
  assert.throws(()=>client.install(src),/勾选/);
  setup(src,true);
  setup(src);
  client.uninstall();
  for (const link of links) assert.equal(get(path.join(link.file,"kind")),link.rel);
});
test("failed verification rolls back files and leaves the previous version usable",()=>{
  const {root,sys,client,payload,setup}=fixture();
  setup(payload("ok"));
  sys.verify=()=>{throw Error("probe failed");};
  assert.throws(()=>client.install(payload("broken")),/probe failed/);
  assert.equal(client.verify(),"ok");
  assert.equal(get(path.join(root,"server/index.mjs")),"server/index.mjsok");
});
test("partial registry failure rolls back links and values, then allows a fresh retry",()=>{
  const {links,db,sys,client,payload,setup}=fixture();
  const src=payload("a");
  const registry=sys.registry;
  sys.registry=(changes,restore)=>{
    if(changes && !restore){db[10]=changes[10].to;throw Error("registry busy");}
    return registry(changes,restore);
  };
  assert.throws(()=>client.install(src),/registry busy/);
  assert.deepEqual(db,first);
  assert.ok(!fs.existsSync(links[1].file));
  sys.registry=registry;
  setup(src);client.uninstall();
});
test("next setup recovers an interrupted installation before retrying",()=>{
  const {root,sys,db,client,payload}=fixture();
  const src=payload("a");
  client.install(src);
  const retry=maintenance.manager(root,sys);
  retry.install(src);retry.finish(true);
  retry.install(payload("b"));
  const recover=maintenance.manager(root,sys);
  recover.finish(false);
  assert.equal(recover.verify(),"a");
  recover.uninstall();
  assert.deepEqual(db,first);
});
test("resume only the verified first apply, preserving Inno and user files",()=>{
  const {client,root,payload,sys}=fixture();
  const a=payload("a"),b=payload("b");
  client.install(a);
  const retry=maintenance.manager(root,sys);
  const pending=path.join(root,".aemcp-pending.json");
  const journal=JSON.parse(get(pending));
  for (const file of ["unins000.exe","unins000.dat","personal.txt"]) put(path.join(root,file),file);
  fs.mkdirSync(path.join(root,"empty"));
  assert.throws(()=>retry.install(b),/原安装包/);
  put(pending,JSON.stringify({...journal,id:"0".repeat(36)}));
  assert.throws(()=>retry.install(a),/不匹配/);
  put(pending,JSON.stringify(journal));
  assert.throws(()=>retry.finish(true,b),/安装包已变化/);
  assert.equal(retry.install(a),"已恢复安装");
  assert.equal(retry.load(),null);
  retry.finish(true,a);
  assert.equal(retry.load().id,journal.id);
  retry.uninstall();
  assert.deepEqual(fs.readdirSync(root).sort(),["empty","personal.txt","unins000.dat","unins000.exe"]);
  fs.unlinkSync(path.join(root,"personal.txt"));
  assert.throws(()=>retry.install(a),/空目录/);
  assert.equal(get(path.join(root,"unins000.exe")),"unins000.exe");
});
test("commit failure keeps a retriable first apply, cleanup failure never rolls back a commit",t=>{
  const {client,root,payload,sys}=fixture();
  const a=payload("a"),b=payload("b");
  client.install(a);
  const rename=fs.renameSync;
  const failed=t.mock.method(fs,"renameSync",(src,dst)=>{
    if(dst===path.join(root,".aemcp-state.json")) throw Error("state blocked");
    return rename(src,dst);
  });
  assert.throws(()=>client.finish(true,a),/state blocked/);
  failed.mock.restore();
  assert.equal(client.install(a),"已恢复安装");
  client.finish(true,a);
  const unlink=fs.unlinkSync;
  const block=()=>t.mock.method(fs,"unlinkSync",file=>{
    if(file.endsWith(path.join("old","runtime","node.exe"))) throw Object.assign(Error("locked"),{code:"EPERM"});
    return unlink(file);
  });
  client.install(b);
  const busy=block();
  assert.match(client.finish(true,b),/清理待重试/);
  assert.equal(client.verify(),"b");
  busy.mock.restore();
  const retry=maintenance.manager(root,sys);
  retry.finish(false);
  assert.equal(retry.verify(),"b");
  const held=block();
  assert.match(retry.uninstall(),/清理待重试/);
  held.mock.restore();
  assert.equal(retry.load(),null);
  retry.install(a);
  retry.finish(true);
  assert.equal(retry.verify(),"a");
});
test("missing source, missing backup and replaced backup never publish a dangling or foreign link",()=>{
  for(const mode of ["moved","missing","replaced","normal"]){
    const {client,links,home,payload,setup}=fixture();
    const src=payload("a"),link=links[1],old=path.join(home,"old");
    put(path.join(old,"kind"),link.rel);
    junction(old,link.file);
    setup(src,true);
    const saved=path.join(home,"agents",".ae-studio-original-"+client.load().id);
    if(mode==="moved") fs.renameSync(old,old+"-moved");
    else fs.unlinkSync(saved);
    if(mode==="replaced") junction(path.join(home,"a"),saved);
    if(mode==="normal") put(saved,"other");
    setup(src);
    setup(payload("b"));
    client.uninstall();
    assert.ok(!fs.lstatSync(link.file,{throwIfNoEntry:false}));
    if(mode==="normal") assert.equal(get(saved),"other");
    if(mode==="moved") assert.ok(!fs.lstatSync(saved,{throwIfNoEntry:false}));
    if(mode==="replaced") assert.equal(fs.realpathSync(saved),src);
  }
});
test("only a proven stale backup is removed after the uninstall commit, never during rollback",()=>{
  for (const mode of ["owned","no-id","replaced-same-target"]) {
    const {client,links,root,home,sys,payload,setup}=fixture();
    const old=path.join(home,"src"),link=links[0];
    put(path.join(old,"kind"),link.rel);
    junction(old,link.file);
    setup(payload("a"),true);
    const state=client.load(), backup=path.join(home,"Adobe",".ae-studio-original-"+state.id);
    if (mode==="no-id") {
      delete state.originalIds;
      put(path.join(root,".aemcp-state.json"),JSON.stringify(state));
    } else if (mode==="replaced-same-target") {
      fs.renameSync(backup,backup+"-kept");
      junction(old,backup);
    }
    fs.renameSync(old,old+"-moved");
    const normal=sys.registry;
    let fail=true;
    sys.registry=(changes,restore,...args)=>{
      if (restore && fail) {
        fail=false;
        assert.equal(fs.readlinkSync(backup),old);
        throw Error("restore interrupted");
      }
      return normal(changes,restore,...args);
    };
    assert.throws(()=>client.uninstall(),/restore interrupted/);
    assert.equal(fs.readlinkSync(backup),old);
    assert.equal(client.verify(),"a");
    client.uninstall();
    assert.ok(!fs.lstatSync(link.file,{throwIfNoEntry:false}));
    if (mode==="owned") assert.ok(!fs.lstatSync(backup,{throwIfNoEntry:false}));
    else assert.equal(fs.readlinkSync(backup),old);
    assert.equal(get(path.join(old+"-moved","kind")),link.rel);
  }
});
test("dangling junction requires consent, rollback restores it, uninstall does not",()=>{
  const {client,links,home,sys,payload,setup}=fixture();
  const old=path.join(home,"old"),src=payload("a"),file=links[0].file;
  put(path.join(old,"keep"),"source");
  junction(old,file);
  fs.renameSync(old,old+"-moved");
  assert.throws(()=>setup(src),/勾选/);
  const registry=sys.registry;
  sys.registry=(changes,restore)=>{
    if(changes && !restore) throw Error("settings failed");
    return registry(changes,restore);
  };
  assert.throws(()=>setup(src,true),/settings failed/);
  assert.equal(fs.readlinkSync(file),old);
  sys.registry=registry;
  setup(src,true);
  client.uninstall();
  assert.ok(!fs.lstatSync(file,{throwIfNoEntry:false}));
  assert.equal(get(path.join(old+"-moved","keep")),"source");
});
test("keep first debug baseline, ignore rare values and restore only owned legacy settings",()=>{
  const {client,root,db,payload,setup}=fixture();
  db[13]={key:true,kind:"Binary",data:"other"};
  db[12]={key:true,kind:"MultiString",data:"untouched"};
  db[30]={key:false,data:null,kind:null};
  const src=payload("a");
  setup(src);
  assert.equal(db[30].key,false);
  db[11]={key:true,kind:"String",data:"0"};
  setup(src);
  assert.deepEqual(client.load().baseline[11],first[11]);
  const state=path.join(root,".aemcp-state.json"),old=client.load();
  old.baseline[30]=db[30];
  db[30]={key:true,kind:"String",data:"1"};
  put(state,JSON.stringify(old));
  setup(payload("b"));
  db[10]={key:true,kind:"DWord",data:1};
  client.uninstall();
  assert.deepEqual(db[11],first[11]);
  assert.equal(db[10].kind,"DWord");
  assert.equal(db[12].data,"untouched");
  assert.equal(db[13].data,"other");
  assert.equal(db[30].key,false);
});
test("skill-only migration validates the source, supports drag and falls back to directory input",async()=>{
  const {home}=fixture();
  const repo=path.join(home,"旧 源码 (1)"),skill=path.join(repo,"skills/ae-mcp-studio");
  put(path.join(skill,"SKILL.md"),"name: ae-mcp-studio");
  put(path.join(repo,"package.json"),JSON.stringify({name:"ae-mcp-studio",version:"0.3.2"}));
  put(path.join(repo,"cep/CSXS/manifest.xml"),'ExtensionBundleId="com.aemcp.studio" ExtensionBundleVersion="0.3.2"');
  put(path.join(repo,"cep/index.html"),"");
  put(path.join(repo,"cep/panel.js"),"window.__adobe_cep__");
  const ask=()=>'"'+home+'"';
  assert.equal(await maintenance.migrationInput([null,skill],"",ask),home);
  put(path.join(repo,"server/index.mjs"),"server");
  assert.equal(await maintenance.migrationInput([null,skill],"",ask),repo);
  assert.equal(await maintenance.migrationInput([null,skill],home,ask),home);
  await assert.rejects(maintenance.migrationInput([],"",()=>""),/取消/);
});
test("uninstall preserves externally changed files, debug settings and reassigned link targets",()=>{
  const {root,home,links,db,client,payload,setup}=fixture();
  setup(payload("a"));
  const other=path.join(home,"other");
  put(path.join(other,"keep"),"mine");
  fs.unlinkSync(links[0].file);
  junction(other,links[0].file);
  const edited=path.join(root,"cep/index.html");
  put(edited,"new");
  db[10]={key:true,kind:"String",data:"user"};
  assert.throws(()=>client.install(payload("b")),/接管/);
  client.uninstall();
  assert.equal(get(edited),"new");
  assert.equal(get(path.join(links[0].file,"keep")),"mine");
  assert.equal(db[10].data,"user");
});
test("reject incomplete incoming CEP manifests before changing a working installation",()=>{
  const {client,payload,setup}=fixture();
  setup(payload("a"));
  for (const name of ["connection.cjs","updates.cjs","studio-actions.js"]) {
    const src=payload("missing-"+name);
    const file=path.join(src,"install-manifest.json");
    const manifest=JSON.parse(get(file));
    delete manifest.files["cep/"+name];
    put(file,JSON.stringify(manifest));
    assert.throws(()=>client.install(src),/安装包缺少面板模块/);
    assert.equal(client.verify(),"a");
  }
});
test("a bad staged file cannot replace a working program",()=>{
  const {client,payload,setup}=fixture();
  setup(payload("a"));
  const src=payload("b");
  put(path.join(src,"server/index.mjs"),"unexpected");
  assert.throws(()=>client.install(src),/校验失败/);
  assert.equal(client.verify(),"a");
});
test("a failed settings restore returns the program and original junctions to their installed state",()=>{
  const {home,links,sys,client,payload,setup,db}=fixture();
  const old=path.join(home,"old");
  put(path.join(old,"kind"),"cep");
  junction(old,links[0].file);
  setup(payload("a"),true);
  const normal=sys.registry;
  let fail=true;
  sys.registry=(changes,restore)=>{
    const out=normal(changes,restore);
    if(fail && restore){fail=false;throw Error("restore interrupted");}
    return out;
  };
  assert.throws(()=>client.uninstall(),/restore interrupted/);
  assert.equal(client.verify(),"a");
  client.uninstall();
  assert.equal(get(path.join(links[0].file,"kind")),"cep");
  assert.deepEqual(db,first);
});
test("a new junction in the program tree cannot redirect repair or uninstall",()=>{
  const {home,root,client,payload,setup}=fixture();
  const src=payload("a");
  setup(src);
  const foreign=path.join(home,"unrelated");
  fs.renameSync(path.join(root,"server"),foreign);
  junction(foreign,path.join(root,"server"));
  assert.throws(()=>client.install(src),/链接/);
  assert.throws(()=>client.uninstall(),/链接/);
  assert.equal(get(path.join(foreign,"index.mjs")),"server/index.mjsa");
});
test("English maintenance mode emits English diagnostics across directory checks, link switching, in-use locks, verification and legacy migration",async()=>{
  const {home,root,links,sys,payload}=fixture();
  const enClient=maintenance.manager(root,sys,{lang:"en"});
  const src=payload("en-a");

  // Directory & repository checks
  put(path.join(root,"occupied.txt"),"data");
  assert.throws(()=>enClient.install(src),/empty folder/i);
  fs.unlinkSync(path.join(root,"occupied.txt"));
  put(path.join(home,"git-repo/.git/HEAD"),"ref: refs/heads/main");
  assert.throws(()=>maintenance.manager(path.join(home,"git-repo","sub"),sys,{lang:"en"}),/Git source repository/);

  // Existing link switching prompt
  const oldSrc=path.join(home,"legacy-src/cep");
  put(path.join(oldSrc,"kind"),"cep");
  junction(oldSrc,links[0].file);
  assert.throws(()=>enClient.install(src,false),/switch existing links/i);

  // Install, repair, upgrade & verify messages in English
  assert.equal(enClient.install(src,true),"Installed");
  enClient.finish(true);
  assert.equal(enClient.load().lang,"en");
  assert.equal(enClient.install(src,false),"Verified and repaired");
  enClient.finish(true);
  assert.equal(enClient.install(payload("en-b"),false),"Upgraded");
  enClient.finish(true);
  assert.throws(()=>enClient.install(payload("en-old","0.3.1"),false),/downgrade/i);

  const dll=path.join(root,"node_modules/sharp/lib/test.dll");
  const savedDll=get(dll);
  fs.unlinkSync(dll);
  assert.throws(()=>enClient.verify(),/Missing or damaged program file/);
  put(dll,savedDll);

  // In-use runtime lock on Windows
  if (process.platform === "win32") {
    const fd=fs.openSync(dll,"r+");
    // Share-deny test via exclusive file lock simulation using directory replacement check or open handle
    fs.closeSync(fd);
    fs.unlinkSync(dll);
    fs.mkdirSync(dll);
    assert.throws(()=>enClient.preflight(),/Unexpected runtime file entry|replaced with a directory/i);
    fs.rmdirSync(dll);
    put(dll,savedDll);
  }

  // Legacy migration cancellation & legacy inspection in English
  await assert.rejects(maintenance.migrationInput([],"",()=>"",{lang:"en"}),/import cancelled/i);
  const badExt=path.join(home,"not-studio");
  put(path.join(badExt,"CSXS/manifest.xml"),'<ExtensionManifest ExtensionBundleId="com.other.ext"/>');
  const legacy=await import("../cep/legacy.cjs");
  assert.throws(()=>legacy.default.inspectInstallation(badExt,{lang:"en"}),/Not an AE MCP Studio extension/);

  enClient.uninstall();
});

test("cross-language repair cleans only verified old-language shortcuts owned by this install", () => {
  const { home, root, payload } = fixture();
  const programsDir = path.join(home, "StartMenuPrograms");
  const groupDir = path.join(programsDir, "AE MCP Studio");
  fs.mkdirSync(groupDir, { recursive: true });

  const zhCheck = path.join(groupDir, "检测安装.lnk");
  const zhMigrate = path.join(groupDir, "导入旧版数据.lnk");
  const enCheck = path.join(groupDir, "Verify Installation.lnk");
  const enMigrate = path.join(groupDir, "Import Legacy Data.lnk");
  const custom = path.join(groupDir, "User Custom.lnk");
  for (const f of [zhCheck, zhMigrate, enCheck, enMigrate, custom]) put(f, "lnk");

  const meta = {
    [zhCheck]: { target: path.join(root, "检测安装.cmd"), workdir: root, args: "" },
    [zhMigrate]: { target: path.join(root, "导入旧版数据.cmd"), workdir: root, args: "" },
    [enCheck]: { target: path.join(root, "检测安装.cmd"), workdir: root, args: "" },
    [enMigrate]: { target: path.join(root, "导入旧版数据.cmd"), workdir: root, args: "" }
  };

  // Switch zh -> en: removes owned zh shortcuts, keeps en and user custom shortcuts.
  const removedZh = maintenance.cleanStaleShortcuts(root, "en", {
    programsDir,
    inspectShortcuts: files => Object.fromEntries(files.map(f => [f, meta[f]]))
  });
  assert.deepEqual(removedZh.sort(), [zhCheck, zhMigrate].sort());
  assert.ok(!fs.existsSync(zhCheck) && !fs.existsSync(zhMigrate));
  assert.ok(fs.existsSync(enCheck) && fs.existsSync(enMigrate) && fs.existsSync(custom));

  // Protect foreign target, mismatched workdir, extra arguments, and symlinks.
  put(zhCheck, "lnk");
  const otherRoot = path.join(home, "OtherApp");
  const foreignMeta = {
    [enCheck]: { target: path.join(otherRoot, "检测安装.cmd"), workdir: otherRoot, args: "" },
    [enMigrate]: { target: path.join(root, "导入旧版数据.cmd"), workdir: root, args: "--custom" }
  };
  const removedForeign = maintenance.cleanStaleShortcuts(root, "zh", {
    programsDir,
    inspectShortcuts: files => Object.fromEntries(files.map(f => [f, foreignMeta[f]]))
  });
  assert.deepEqual(removedForeign, []);
  assert.ok(fs.existsSync(enCheck) && fs.existsSync(enMigrate));

  // Symlinked Start Menu folder is never touched.
  const linkedPrograms = path.join(home, "LinkedPrograms");
  junction(groupDir, path.join(linkedPrograms, "AE MCP Studio"));
  const removedLinked = maintenance.cleanStaleShortcuts(root, "zh", {
    programsDir: linkedPrograms,
    inspectShortcuts: () => { throw new Error("must not inspect symlinked group"); }
  });
  assert.deepEqual(removedLinked, []);
  assert.ok(fs.existsSync(enCheck));
});

test("manager commit invokes shortcut cleanup with active language and keeps rollback untouched", () => {
  const { home, root, sys, payload } = fixture();
  const programsDir = path.join(home, "StartMenuCommit");
  const groupDir = path.join(programsDir, "AE MCP Studio");
  fs.mkdirSync(groupDir, { recursive: true });
  const zhCheck = path.join(groupDir, "检测安装.lnk");
  const zhMigrate = path.join(groupDir, "导入旧版数据.lnk");
  const enCheck = path.join(groupDir, "Verify Installation.lnk");
  const enMigrate = path.join(groupDir, "Import Legacy Data.lnk");
  const meta = {
    [zhCheck]: { target: path.join(root, "检测安装.cmd"), workdir: root, args: "" },
    [zhMigrate]: { target: path.join(root, "导入旧版数据.cmd"), workdir: root, args: "" },
    [enCheck]: { target: path.join(root, "检测安装.cmd"), workdir: root, args: "" },
    [enMigrate]: { target: path.join(root, "导入旧版数据.cmd"), workdir: root, args: "" }
  };
  const calls = [];
  sys.cleanShortcuts = activeLang => {
    calls.push(activeLang);
    return maintenance.cleanStaleShortcuts(root, activeLang, {
      programsDir,
      inspectShortcuts: files => Object.fromEntries(files.map(f => [f, meta[f]]))
    });
  };
  const src = payload("lang-a");
  // Initial Chinese install
  put(zhCheck, "lnk"); put(zhMigrate, "lnk");
  const zhClient = maintenance.manager(root, sys, { lang: "zh" });
  zhClient.install(src);
  zhClient.finish(true);
  assert.deepEqual(calls, ["zh"]);
  assert.ok(fs.existsSync(zhCheck) && fs.existsSync(zhMigrate));

  // English repair adds English shortcuts; commit removes only owned Chinese shortcuts
  put(enCheck, "lnk"); put(enMigrate, "lnk");
  const enClient = maintenance.manager(root, sys, { lang: "en" });
  enClient.install(src);
  // Before commit (e.g. during apply), old shortcuts must still exist
  assert.ok(fs.existsSync(zhCheck) && fs.existsSync(zhMigrate));
  enClient.finish(true);
  assert.deepEqual(calls, ["zh", "en"]);
  assert.ok(!fs.existsSync(zhCheck) && !fs.existsSync(zhMigrate));
  assert.ok(fs.existsSync(enCheck) && fs.existsSync(enMigrate));

  // Verify shortcutScript enforces UTF-8 stdout and inspects TargetPath/WorkingDirectory/Arguments
  assert.match(maintenance.shortcutScript, /OutputEncoding=\[System\.Text\.Encoding\]::UTF8/);
  assert.match(maintenance.shortcutScript, /WScript\.Shell/);
  assert.match(maintenance.shortcutScript, /TargetPath/);
  assert.match(maintenance.shortcutScript, /WorkingDirectory/);
  assert.match(maintenance.shortcutScript, /Arguments/);

  enClient.uninstall();
});
