import { tempRoot } from "./support/isolation.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { createHash } from "node:crypto";
import { loadHost } from "./support/production-host.mjs";
import { registerProjectTool } from "../server/tools/project.mjs";
import { createSnapshotCopy, listSnapshots, resolveSnapshotPath } from "../server/services/snapshots.mjs";

const digest = file => createHash("sha256").update(fs.readFileSync(file)).digest("hex");

function setup() {
  const dir = fs.mkdtempSync(path.join(tempRoot, "项目 "));
  const source = path.join(dir, "源 工程.aep");
  fs.writeFileSync(source, "revision one");
  const host = loadHost();
  const { app, File } = host.context;
  host.studio.ensureParentFolder = name => ({ fsName: name, exists: fs.existsSync(name) });
  // Unlike the stub File constructor, real AE checks disk existence for Save As.
  host.context.File = function (name) { this.fsName = name; this.exists = fs.existsSync(name); };
  const events = [];
  app.project = {
    file: new File(source), dirty: false, numItems: 0,
    save(file) {
      events.push("save");
      if (file) this.file = file;
      fs.writeFileSync(this.file.fsName, "saved changes");
      this.file = new File(this.file.fsName);
      this.dirty = false;
    }
  };
  app.open = file => {
    events.push("open");
    assert.ok(fs.existsSync(file.fsName));
    app.project.file = file;
  };
  let call;
  registerProjectTool({ registerTool(name, schema, fn) { call = fn; } }, {
    async callOp(op, args) {
      const result = host.run(op, args);
      if (!result.ok) throw Object.assign(new Error(result.error.message), {
        code: "EXTENDSCRIPT_ERROR", details: result.error
      });
      return result.data;
    }
  });
  async function invoke(args, expectedError) {
    const result = await call(args);
    const data = JSON.parse(result.content[0].text);
    assert.equal(!!result.isError, !!expectedError, data.message);
    if (expectedError) assert.match(data.message, expectedError);
    return data;
  }
  return { dir, source, host, app, invoke, events };
}

test("AC-007/010 same-second copies remain independent across restore and save", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: 1700000000000 });
  const { source, invoke, app } = setup();
  const args = { action: "snapshot", name: "same" };
  const first = await invoke(args);
  const hash = digest(first.snapshotPath);
  fs.writeFileSync(source, "revision two");
  const second = await invoke(args);
  const originalHash = digest(source);
  assert.notEqual(first.snapshotPath, second.snapshotPath);
  assert.notEqual(first.snapshotId, second.snapshotId);
  assert.equal(app.project.file.fsName, source);
  assert.equal((await invoke({ action: "snapshots_list" })).snapshots.length, 2);
  const a = await invoke({ action: "revert", snapshot: first.snapshotId });
  assert.equal(a.snapshotPath, first.snapshotPath);
  assert.equal(a.file, a.workingCopyPath);
  assert.notEqual(a.file, source);
  assert.notEqual(a.file, first.snapshotPath);
  assert.equal(digest(a.file), hash);
  app.project.dirty = true;
  await invoke({ action: "save" });
  const b = await invoke({ action: "revert", snapshot: second.snapshotPath });
  assert.notEqual(a.file, b.file);
  assert.equal(digest(b.file), originalHash);
  assert.equal(digest(first.snapshotPath), hash);
  assert.equal(digest(second.snapshotPath), originalHash);
  assert.equal(digest(source), originalHash);
});

test("AC-008 shared directory rejects partial, cross-project and unrelated paths before open", async () => {
  const { source, dir, invoke, events } = setup();
  const other = path.join(dir, "other.aep");
  fs.writeFileSync(other, "other");
  const a = createSnapshotCopy(source, "before");
  const b = createSnapshotCopy(other, "before");
  createSnapshotCopy(source, "before");
  assert.equal(listSnapshots(source).snapshots.length, 2);
  for (const snapshot of ["before", b.snapshotId, b.snapshotPath, other, "../" + a.fileName]) {
    const err = await invoke({ action: "revert", snapshot }, /exact ID/);
    if (snapshot === "before") assert.equal(err.details.candidates.length, 2);
  }
  assert.deepEqual(events, []);
  assert.equal(resolveSnapshotPath(a.fileName, source), a.snapshotPath);
  const legacy = "20251231-235959_old_label_source.aep";
  fs.writeFileSync(path.join(a.dir, legacy), "old");
  assert.equal(resolveSnapshotPath(legacy, source), path.join(a.dir, legacy));
});

test("AC-009 refuse dirty untitled, failed save or switched project before open", async () => {
  const { source, dir, invoke, app, host, events } = setup();
  const snap = createSnapshotCopy(source);
  const args = { action: "revert", snapshot: snap.snapshotPath, saveCurrentFirst: true };
  app.project.file = null;
  app.project.dirty = true;
  await invoke(args, /saveAsPath/);
  const direct = host.run("project_open", { path: source, saveCurrentFirst: true });
  assert.equal(direct.ok, false);
  assert.match(direct.error.message, /saveAsPath/);
  assert.deepEqual(events, []);
  const unsavedFile = path.join(dir, "未命名另存.aep");
  const original = digest(source);
  for (const saveAsPath of [source, snap.snapshotPath, "relative.aep", unsavedFile + ".txt"]) {
    await invoke({ ...args, saveAsPath }, /unused absolute/);
  }
  assert.deepEqual(events, []);
  const first = await invoke({ ...args, saveAsPath: unsavedFile });
  assert.equal(first.previousProjectFile, unsavedFile);
  assert.equal(fs.readFileSync(unsavedFile, "utf8"), "saved changes");
  assert.equal(digest(source), original);
  assert.equal(digest(snap.snapshotPath), original);
  const changed = host.run("project_open", { path: source, expectedProjectFile: path.join(dir, "other.aep") });
  assert.equal(changed.ok, false);
  app.project.dirty = true;
  await invoke({ ...args, saveCurrentFirst: false }, /saveCurrentFirst/);
  const save = app.project.save;
  app.project.save = () => { events.push("save-failed"); };
  const rejected = await invoke(args, /did not confirm the save/);
  assert.equal(rejected.details.workingCopyRemoved, true);
  assert.equal(fs.existsSync(rejected.details.workingCopyPath), false);
  await invoke({ action: "snapshot" }, /did not confirm the save/);
  assert.equal(listSnapshots(source).snapshots.length, 1);
  app.project.save = save;
  await invoke(args);
  assert.deepEqual(events, ["save", "open", "save-failed", "save-failed", "save", "open"]);
});

test("AC-011 saveFirst=false reports a disk-only snapshot, keeps dirty state and preserves copies on open failure", async () => {
  const { source, dir, invoke, app, events } = setup();
  app.project.dirty = true;
  const snapshotDir = path.join(dir, "自定义备份");
  const snap = await invoke({ action: "snapshot", snapshotDir, saveFirst: false });
  assert.equal(snap.dirty, true);
  assert.match(snap.warning, /Unsaved/);
  assert.equal(app.project.dirty, true);
  assert.equal(app.project.file.fsName, source);
  assert.deepEqual(events, []);
  const before = digest(source);
  assert.equal(digest(snap.snapshotPath), before);
  app.project.dirty = false;
  app.open = () => null;
  const err = await invoke({ action: "revert", snapshot: snap.fileName, snapshotDir }, /did not open/);
  assert.equal(digest(err.details.workingCopyPath), before);
  assert.equal(digest(err.details.snapshotPath), before);
  assert.equal(digest(source), before);
});

test("manual snapshot open: no in-place save, nested snapshots or raw original open", async () => {
  for (const custom of [false, true]) {
    const { dir, source, app, invoke, host, events } = setup();
    const folder = custom ? path.join(dir, "自定义 备份") : undefined;
    const a = createSnapshotCopy(source, "one", folder);
    const b = createSnapshotCopy(source, "two", folder);
    const original = digest(a.snapshotPath);
    app.project.file = new host.context.File(a.snapshotPath);
    app.project.dirty = true;
    await invoke({ action: "save" }, /snapshot is open/);
    await invoke({ action: "save", saveAsPath: b.snapshotPath }, /read-only/);
    await invoke({ action: "snapshot" }, /snapshot is open/);
    await invoke({ action: "revert", snapshot: b.snapshotId, saveCurrentFirst: true }, /snapshot is open/);
    assert.equal(host.run("project_save").ok, false);
    assert.equal(host.run("project_snapshot_prep").ok, false);
    assert.equal(host.run("project_open", { path: b.snapshotPath }).ok, false);
    assert.equal((await invoke({ action: "snapshots_list" })).snapshots.length, 2);
    const duplicate = await invoke({ action: "snapshot", saveFirst: false });
    assert.equal(duplicate.dir, a.dir);
    assert.equal(duplicate.dirty, true);
    assert.deepEqual(events, []);
    assert.equal(fs.existsSync(path.join(a.dir, ".ae-studio-snapshots")), false);
    await invoke({ action: "save", saveAsPath: path.join(dir, "working.aep") });
    assert.deepEqual(events, ["save"]);
    app.project.file = new host.context.File(a.snapshotPath);
    const restored = await invoke({ action: "revert", snapshot: b.snapshotId });
    assert.notEqual(path.dirname(restored.workingCopyPath), a.dir);
    assert.equal(digest(a.snapshotPath), original);
    assert.equal(digest(b.snapshotPath), original);
    assert.equal(host.hostEvents.some(name => name.includes("Undo")), false);
  }
});

test("legacy snapshot protects original and rejects Save As targeting a backup", async () => {
  const { source, app, host, events, invoke } = setup();
  const a = createSnapshotCopy(source);
  const legacy = path.join(a.dir, "20251231-235959_old_label_source.aep");
  fs.writeFileSync(legacy, "legacy");
  await invoke({ action: "save", saveAsPath: legacy }, /read-only/);
  app.project.file = new host.context.File(legacy);
  app.project.dirty = true;
  await invoke({ action: "save" }, /snapshot is open/);
  await invoke({ action: "save", saveAsPath: source }, /snapshot is open/);
  assert.deepEqual(events, []);
  assert.equal(fs.readFileSync(legacy, "utf8"), "legacy");
});

test("a failure inside open retains the working copy even when an exception is thrown", async () => {
  const { source, app, invoke } = setup();
  const snap = createSnapshotCopy(source);
  app.open = () => { throw new Error("host failed during open"); };
  const rejected = await invoke({ action: "revert", snapshot: snap.snapshotId }, /during open/);
  assert.equal(fs.existsSync(rejected.details.workingCopyPath), true);
  assert.equal(digest(rejected.details.workingCopyPath), digest(source));
});

test("Chinese snapshot labels stay recognizable without admitting path separators", async () => {
  const { source, invoke } = setup();
  const snap = await invoke({action:"snapshot",name:"修改前 / 动画:第一稿"});
  assert.match(snap.fileName,/修改前_动画_第一稿/);
  assert.equal(path.dirname(snap.snapshotPath),path.join(path.dirname(source),".ae-studio-snapshots"));
  assert.equal((await invoke({action:"snapshots_list"})).snapshots[0].snapshotId,snap.snapshotId);
});
