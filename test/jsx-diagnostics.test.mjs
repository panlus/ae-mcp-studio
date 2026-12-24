import "./support/isolation.mjs";
import assert from "node:assert/strict";
import test from "node:test";
import { loadHost } from "./support/production-host.mjs";
import { panelFixture } from "./support/production-panel.mjs";

test("JSX maps AE dynamic source lines and preserves a helper's distinct origin", () => {
  const { run, context } = loadHost();
  const code = "var a=1;\r\n\r\nmissing();\r\nreturn a;";
  for (const phase of ["syntax", "runtime", "helper"]) {
    context.Function = function (param, body) {
      // Native AE may report the invoking file for a dynamic ReferenceError.
      const source = phase === "helper" ? "function helper() {}" : "function anonymous(ctx) {\n\t" + body + "\n}";
      const error = { line: 5, fileName: "host.jsx", source, message: "fixture" };
      if (phase === "syntax") throw error;
      return () => { throw error; };
    };
    const result = run("__eval", { code });
    assert.equal(result.ok, false);
    assert.equal(result.error.phase, phase === "syntax" ? "syntax" : "runtime");
    assert.equal(result.error.line, phase === "helper" ? null : 3);
    assert.equal(result.error.sourceLine, phase === "helper" ? null : "missing();");
    assert.match(result.error.hint, phase === "syntax" ? /ES3/ : /Inspect/);
  }
});

test("JSX errors separate compilation, partial execution and guard rejection", () => {
  const { run, context } = loadHost();
  context.app.project.count = 0;
  const invalid = run("__eval", { code: "project.count++; var x=;" });
  assert.equal(invalid.error.phase, "syntax");
  assert.equal(context.app.project.count, 0);
  const runtime = run("__eval", { code: "project.count++; throw null;" });
  assert.equal(runtime.error.phase, "runtime");
  assert.equal(runtime.error.line, null);
  assert.equal(context.app.project.count, 1);
  const guard = run("__eval", { code: "project.count++;" }, null);
  assert.equal(guard.error.code, "PROJECT_UNCONFIRMED");
  assert.equal(guard.error.phase, undefined);
  assert.equal(context.app.project.count, 1);
});

test("panel labels domain failures, effect writes and JSX phases without logging the script", async () => {
  const f = panelFixture();
  const send = async (op, result) => {
    const job = f.panel.enqueueOp("op", { op, args: {} }, 100);
    f.reply(f.callbacks.length - 1, result);
    await job;
    return f.elements.get("logList").children.at(-1).children[1].textContent;
  };
  const error = { message: "bad argument", line: 3, sourceLine: "privateSource" };
  const domain = await send("property_set", { ok: false, error });
  assert.match(domain, /FAIL property_set.*bad argument/);
  assert.doesNotMatch(domain, /JSX|line 3/);
  for (const phase of ["syntax", "runtime"]) {
    const msg = await send("__eval", { ok: false, error: { ...error, phase } });
    assert.match(msg, phase === "syntax" ? /syntax error line 3.*ES3/ : /runtime error line 3.*Read back/);
    assert.doesNotMatch(msg, /privateSource/);
  }
  f.click("btnLang");
  const msg = await send("__eval", { ok: false, error: { ...error, phase: "syntax" } });
  assert.match(msg, /语法错误.*第 3 行.*ES3/);
  const fx = await send("effect_set", { ok: true, data: {
    ok: false, code: "EFFECT_SET_FAILED", status: "partial", message: "Bad key 'ADBE Ramp-0001'"
  } });
  assert.match(fx, /效果参数.*ADBE Ramp-0001.*部分写入/);
});
