import { tempRoot } from "./support/isolation.mjs";
import { EventEmitter } from "node:events";
import { Readable } from "node:stream";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import assert from "node:assert/strict";
import { check, actionFor } from "../cep/updates.cjs";

const base = "https://github.com/panlus/ae-mcp-studio/releases";
const name = "AE-MCP-Studio-0.10.1-win-x64.exe";
const url = base + "/download/v0.10.1/" + name;
const latest = {
  tag_name: "v0.10.1", prerelease: false, draft: false,
  published_at: "2026-12-24T18:00:00Z", body: "## **更新**\n[说明](https://example.invalid/)",
  assets: [{ name, browser_download_url: url }]
};
function setup(raw = latest) {
  const requests = [];
  const options = {
    cacheDir: fs.mkdtempSync(path.join(tempRoot, "更新 ")), version: "0.9.9",
    kind: "bundled", platform: "win32", arch: "x64",
    get(endpoint, settings, receive) {
      requests.push({ endpoint, settings });
      const req = new EventEmitter();
      req.destroy = () => {};
      if (raw !== null) setImmediate(() => {
        const response = Readable.from([Buffer.from(JSON.stringify(raw))]);
        response.statusCode = 200;
        response.headers = {};
        receive(response);
      });
      return req;
    }
  };
  return { options, requests };
}

test("only newer stable releases qualify, summaries contain plain text and the request carries no client data", async () => {
  const { options, requests } = setup();
  const { status, release } = await check(options);
  assert.equal(status, "available");
  assert.equal(release.version, "0.10.1");
  assert.equal(release.date, "2026-12-24");
  assert.equal(release.summary, "更新\n说明");
  assert.deepEqual(requests, [{
    endpoint: "https://api.github.com/repos/panlus/ae-mcp-studio/releases/latest",
    settings: { headers: { "User-Agent": "ae-mcp-studio", Accept: "application/vnd.github+json" } }
  }]);
  for (const version of ["0.10.1", "v1.0.0", "0.10.1+local"]) {
    assert.equal((await check({ ...options, version })).status, "current");
  }
  assert.equal((await check({ ...options, version: "0.10.1-rc.1" })).status, "available");
  for (const change of [{ draft: true }, { prerelease: true }, { tag_name: "v1.0.0-beta" }, { tag_name: "../1.0.0" }]) {
    assert.equal((await check(setup({ ...latest, ...change }).options)).status, "skipped");
  }
});

test("checks coalesce, use a 24-hour cache across installations and allow an explicit refresh", async () => {
  const { options, requests } = setup();
  await Promise.all([check(options), check(options)]);
  assert.equal((await check(options)).cached, true);
  assert.equal(requests.length, 1);
  await check({ ...options, manual: true });
  assert.equal(requests.length, 2);
  const file = path.join(options.cacheDir, "release-check.json");
  fs.writeFileSync(file, JSON.stringify({ time: Date.now() - 86400001, raw: latest }));
  assert.equal((await check(options)).cached, false);
  fs.writeFileSync(file, "{");
  assert.equal((await check(options)).cached, false);
  assert.equal(requests.length, 4);
});

test("timeouts and oversize responses degrade quietly and failed automatic checks are throttled", async () => {
  for (const raw of [null, { ...latest, body: "a".repeat(524289) }]) {
    const { options, requests } = setup(raw);
    const result = await check({ ...options, timeoutMs: 100 });
    assert.equal(result.status, "offline");
    assert.equal((await check(options)).cached, true);
    assert.equal(requests.length, 1);
  }
});

test("each source returns one action and untrusted URLs or mismatched packages never trigger download", async () => {
  const { options } = setup();
  const { release } = await check(options);
  assert.deepEqual(actionFor(release, options), { type: "download", url });
  for (const override of [{ arch: "arm64" }, { platform: "darwin" }, { kind: "unknown" }]) {
    assert.equal(actionFor(release, { ...options, ...override }).type, "details");
  }
  const bad = setup({ ...latest, assets: [{ name, browser_download_url: url + "?redirect=bad" }] });
  assert.equal(actionFor((await check(bad.options)).release, options).type, "details");
  assert.equal(actionFor({ ...release, tag: "../x" }, options).type, "details");
  const git = actionFor(release, { kind: "git", root: tempRoot });
  assert.equal(git.type, "git");
  assert.match(git.prompt, /本地改动.*停止.*快进/);
  const zip = actionFor(release, { kind: "zip", root: tempRoot, lang: "en" });
  assert.equal(zip.type, "zip");
  assert.match(zip.prompt, /new directory/);
});

test("only a matching Apple silicon installer can be offered on an arm64 Mac", async () => {
  const mac = "AE-MCP-Studio-0.10.1-mac-arm64.dmg";
  const uri = base + "/download/v0.10.1/" + mac;
  const { options } = setup({ ...latest, assets: [...latest.assets, { name: mac, browser_download_url: uri }] });
  const { release } = await check(options);
  const apple = { ...options, platform: "darwin", arch: "arm64" };
  assert.deepEqual(actionFor(release, apple), { type: "download", url: uri });
  assert.deepEqual(actionFor(release, options), { type: "download", url });
  assert.equal(actionFor(release, { ...apple, arch: "x64" }).type, "details");
  assert.equal(actionFor({ ...release, assets: [name] }, apple).type, "details");
  assert.equal(actionFor(release, { ...apple, kind: "git" }).type, "git");
});

function responses(...steps) {
  const urls = [];
  function get(endpoint, settings, receive) {
    urls.push(endpoint);
    const req = new EventEmitter();
    req.destroy = () => {};
    const [statusCode, location, body = latest] = steps.shift() || [500];
    setImmediate(() => {
      const res = Readable.from([Buffer.from(JSON.stringify(body))]);
      res.statusCode = statusCode;
      res.headers = { location };
      receive(res);
    });
    return req;
  }
  return { get, urls };
}

test("manual timeouts, rate limits and invalid responses keep the working release and its original check time", async () => {
  const { options } = setup();
  await check(options);
  const file = path.join(options.cacheDir, "release-check.json");
  const original = fs.readFileSync(file, "utf8");
  for (const [get, expected] of [
    [setup(null).options.get, "offline"], [responses([403]).get, "offline"],
    [responses([404]).get, "missing"], [responses([200, null, { draft: true }]).get, "skipped"]
  ]) {
    const manual = await check({ ...options, get, manual: true, timeoutMs: 100 });
    assert.equal(manual.status, expected);
    assert.equal(fs.readFileSync(file, "utf8"), original);
    const reopened = await check(options);
    assert.equal(reopened.status, "available");
    assert.equal(reopened.release.version, "0.10.1");
    assert.equal(reopened.cached, true);
  }
  const first = setup();
  await check({ ...first.options, get: responses([503]).get, manual: true });
  assert.equal((await check(first.options)).status, "available");
  assert.equal(first.requests.length, 1);
});

test("expired valid updates survive offline startup without repeated calls or a false 'current' result", async () => {
  const { options } = setup();
  const file = path.join(options.cacheDir, "release-check.json");
  fs.writeFileSync(file, JSON.stringify({ time: Date.now() - 86400001, raw: latest }));
  const offline = responses([503]);
  for (let i = 0; i < 2; i++) {
    const result = await check({ ...options, get: offline.get });
    assert.equal(result.status, "available");
    assert.equal(result.stale, true);
    assert.equal(result.release.version, "0.10.1");
  }
  assert.equal(offline.urls.length, 1);
  assert.equal((await check({ ...options, version: "0.10.1" })).status, "offline");
  const fresh = await check({ ...options, manual: true });
  assert.equal(fresh.status, "available");
  assert.equal(fresh.cached, false);
  assert.equal((await check(options)).stale, undefined);
});

test("redirects stay on GitHub's release API, have a hop limit and distinguish unavailable releases", async () => {
  const moved = "/repositories/100/releases/latest";
  const valid = responses([301, moved], [200]);
  assert.equal((await check({ ...setup().options, get: valid.get })).status, "available");
  assert.equal(valid.urls[1], "https://api.github.com" + moved);
  for (const url of ["https://somewhere.invalid" + moved, "http://api.github.com" + moved, "/repos/panlus/other/issues"]) {
    const bad = responses([302, url], [200]);
    assert.equal((await check({ ...setup().options, get: bad.get })).status, "offline");
    assert.equal(bad.urls.length, 1);
  }
  const loop = responses([307, moved], [308, moved], [307, moved]);
  assert.equal((await check({ ...setup().options, get: loop.get })).status, "offline");
  assert.equal(loop.urls.length, 3);
  const missing = responses([404]);
  const opts = { ...setup().options, get: missing.get };
  assert.equal((await check(opts)).status, "missing");
  assert.equal((await check(opts)).status, "missing");
  assert.equal(missing.urls.length, 1);
});

test("release summaries omit fenced and quoted code blocks, alerts, CJK emphasis and underscores while preserving identifiers", async () => {
  const body = [
    "> [!IMPORTANT]",
    "> 请先*保存工程*并阅读__升级说明__：",
    "> \x60\x60\x60json",
    '> { "mcpServers": { "ae-studio": {} } }',
    "> \x60\x60\x60",
    "---",
    "* 新增*独立安装包*，优化_面板交互_与 _ae_keyframe_ ([PR](https://example.org/foo_(1)))",
    "* 保留 ae_render_visual、1920*1080 与 test/*.mjs",
    "~~~json",
    "{ }",
    "~~~",
    "**说明** ~~旧版~~"
  ].join("\n");
  const { release } = await check(setup({ ...latest, body }).options);
  assert.equal(
    release.summary,
    "请先保存工程并阅读升级说明：\n\n- 新增独立安装包，优化面板交互与 ae_keyframe (PR)\n- 保留 ae_render_visual、1920*1080 与 test/*.mjs\n\n说明 旧版"
  );
});
