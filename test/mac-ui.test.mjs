import assert from "node:assert/strict";
import child from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { run, showError } from "../scripts/installer/mac-ui.cjs";

const target = '/Users/测试 "Joe" $(false)/Applications/AE MCP Studio.app';
function simulate(t, answers, manager = {}, en = false) {
  const events = [];
  const exec = child.execFileSync;
  let source;
  t.mock.method(child, "execFileSync", (binary, args, opts) => {
    if (binary === "/usr/bin/pbcopy") {
      events.push(["copied", opts.input]);
      return "";
    }
    assert.equal(binary, "/usr/bin/osascript");
    assert.equal(args[0], "-");
    assert.ok(!opts.input.includes(target));
    source = opts.input;
    events.push(args.slice(1));
    if (args[1] === "message") return "\n";
    assert.ok(answers.length, "unexpected dialog");
    return answers.shift() + "\n";
  });
  run({ app: target, installed: () => true, sameApp: true, ...manager }, en);
  assert.equal(answers.length, 0);
  return { events, source, exec };
}

test("Mac setup prompts before install, switches only confirmed links and copies literal UTF-8", t => {
  let installed = false;
  const { events, source, exec } = simulate(t, ["安装", "切换链接", "复制 AI 接入指令"], {
    installed: () => false,
    install(confirm) { installed = confirm([target]); },
    prompt: () => target
  });
  assert.equal(installed, true);
  assert.deepEqual(events.map(row => row[0]), ["confirm", "confirm", "confirm", "copied", "message"]);
  assert.equal(events[1].at(-1), "1");
  assert.equal(events[3][1], target);
  if (process.platform === "darwin") {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "studio-ui-"));
    try { exec("/usr/bin/osacompile", ["-o", path.join(dir, "ui.scpt"), "-"], { input: source }); }
    finally { fs.rmSync(dir, { force: true, recursive: true }); }
  }
});

test("Mac update handles cancelled link handoff without reporting success", t => {
  const { events } = simulate(t, ["Update or repair", "Update or repair", ""], {
    sameApp: false,
    install(confirm) {
      assert.equal(confirm([target]), false);
      throw Error("cancelled");
    }
  }, true);
  assert.deepEqual(events.map(row => row[0]), ["menu", "confirm", "confirm"]);
});

test("Mac maintenance keeps uninstall opt-in and omits in-place repair", t => {
  const { events } = simulate(t, ["卸载", ""]);
  assert.ok(!events[0].includes("更新或修复"));
  assert.equal(events[1].at(-1), "1");
  showError(Error(target), false);
  assert.ok(events.at(-1)[1].endsWith(target));
});

test("Mac import previews the selected folder and confirms before applying", t => {
  const seen = [];
  simulate(t, ["Import legacy data", target, "Import"], {
    migrate(folder, apply) {
      assert.equal(folder, target);
      seen.push(apply);
      return apply ? { state: "imported", written: 1 } : { state: "ready", snippets: 1, roots: false };
    }
  }, true);
  assert.deepEqual(seen, [false, true]);
});

test("Mac migration conflicts leave data alone", t => {
  const { events } = simulate(t, ["导入旧版数据", target], {
    migrate(folder, apply) {
      assert.equal(apply, false);
      return { state: "conflict", conflicts: [{ name: "snippet.json", reason: "重复" }] };
    }
  });
  assert.match(events.at(-1)[1], /snippet.json/);
});
