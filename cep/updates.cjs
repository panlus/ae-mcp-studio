// Asynchronous update discovery for CEP. Only the panel may act on a user's click.
"use strict";
const fs = require("fs").promises;
const path = require("path");
const https = require("https");
const { URL } = require("url");
const releases = "https://github.com/panlus/ae-mcp-studio/releases";
const latest = "https://api.github.com/repos/panlus/ae-mcp-studio/releases/latest";
const day = 24 * 60 * 60 * 1000;
const limit = 512 * 1024;
const pending = new Map();
const stable = /^v?(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})\.(0|[1-9]\d{0,8})$/;

function newer(version, installed) {
  if (typeof version !== "string" || typeof installed !== "string") return false;
  const cur = stable.exec(version.split(/[-+]/)[0]);
  const match = stable.exec(installed.split(/[-+]/)[0]);
  if (!cur || !match) return false;
  for (let i = 1; i <= 3; i++) {
    const diff = Number(cur[i]) - Number(match[i]);
    if (diff) return diff > 0;
  }
  return !version.split("+")[0].includes("-") && installed.split("+")[0].includes("-");
}

function requestLatest(get, timeout) {
  return new Promise(resolve => {
    let req, done = false;
    const timer = setTimeout(fail, timeout);
    function finish(result) {
      done = true;
      clearTimeout(timer);
      resolve(result);
    }
    function fail() {
      if (done) return;
      finish({ status: "offline" });
      if (req) req.destroy();
    }
    function send(endpoint, redirects) {
      try {
        const current = get(endpoint, { headers: {
          "User-Agent": "ae-mcp-studio", Accept: "application/vnd.github+json"
        } }, response => {
          if (done || req !== current) return response.destroy();
          response.on("error", () => { if (req === current) fail(); });
          const code = response.statusCode;
          if ([301, 302, 307, 308].includes(code) && redirects < 2) {
            // Repository moves can redirect to a numeric repository ID. Keep the
            // original deadline and stay on the GitHub API's latest-release route.
            let next;
            try { next = new URL(response.headers.location, endpoint); } catch (_) { return fail(); }
            if (next.origin !== "https://api.github.com" || next.username || next.password ||
                next.search || next.hash ||
                !/^\/(?:repos\/[\w.-]+\/[\w.-]+|repositories\/\d+)\/releases\/latest$/.test(next.pathname)) return fail();
            response.destroy();
            return send(next.href, redirects + 1);
          }
          if (code === 404) {
            response.destroy();
            return finish({ status: "missing" });
          }
          if (code !== 200 || Number(response.headers["content-length"]) > limit) return fail();
          let size = 0;
          const chunks = [];
          response.on("aborted", fail);
          response.on("data", chunk => {
            size += chunk.length;
            if (size > limit) return fail();
            chunks.push(chunk);
          });
          response.on("end", () => {
            if (done) return;
            try {
              const raw = JSON.parse(Buffer.concat(chunks).toString("utf8"));
              finish(parseRelease(raw) ? { raw } : { status: "skipped" });
            } catch (_) { fail(); }
          });
        });
        req = current;
        current.on("error", () => { if (req === current) fail(); });
      } catch (_) { fail(); }
    }
    send(latest, 0);
  });
}

// Never use arbitrary links from the API, release notes or a local cache.
function parseRelease(raw) {
  const tag = raw && raw.tag_name;
  if (typeof tag !== "string" || !stable.test(tag) || raw.draft !== false || raw.prerelease !== false) return null;
  const version = tag.replace(/^v/, "");
  const assets = (Array.isArray(raw.assets) ? raw.assets : []).filter(a =>
    a && typeof a.name === "string" && /^[a-z0-9._-]{1,150}$/i.test(a.name) &&
    a.browser_download_url === releases + "/download/" + tag + "/" + a.name
  ).map(a => a.name);
  const summary = String(raw.body || "").slice(0, 2500)
    .replace(/^[ \t]*(?:>[ \t]?)+/gm, "")
    .replace(/^[ \t]*(\x60{3,}|~{3,})[^\n]*\n[\s\S]*?(?:^[ \t]*\1[ \t]*\r?$|(?![\s\S]))/gm, "")
    .replace(/<[^>]*>/g, "")
    .replace(/\[!(?:NOTE|TIP|IMPORTANT|WARNING|CAUTION)\][ \t]*/gi, "")
    .replace(/^[ \t]*(?:[-*_][ \t]*){3,}\r?$/gm, "")
    .replace(/^[ \t]*[*+][ \t]+/gm, "- ")
    .replace(/!?\[([^\]\n]*)\]\((?:[^()\n]|\([^()\n]*\))*\)/g, "$1")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/\*{3}([^\s*](?:[^\n]*?[^\s*])?)\*{3}/g, "$1")
    .replace(/_{3}([^\s_](?:[^\n]*?[^\s_])?)_{3}/g, "$1")
    .replace(/\*\*([^\s*](?:[^\n]*?[^\s*])?)\*\*/g, "$1")
    .replace(/(?<![A-Za-z0-9])__([^\s_](?:[^\n]*?[^\s_])?)__(?![A-Za-z0-9])/g, "$1")
    .replace(/~~([^\s~](?:[^\n]*?[^\s~])?)~~/g, "$1")
    .replace(/(?<![0-9/*])\*([^\s*](?:[^\n]*?[^\s*])?)\*(?![0-9/*])/g, "$1")
    .replace(/(?<![A-Za-z0-9_])_([^\s_](?:[^\n]*?[^\s_])?)_(?![A-Za-z0-9_])/g, "$1")
    .replace(/\*\*|~~|[^\S\r\n]+$/gm, "")
    .replace(/\x60/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  const date = /^\d{4}-\d{2}-\d{2}/.test(raw.published_at) ? raw.published_at.slice(0, 10) : "";
  return { version, tag, date, summary, url: releases + "/tag/" + tag, assets };
}

async function lookup(file, options) {
  const now = Date.now();
  let saved = {};
  try {
    const stat = await fs.lstat(file);
    if (stat.isFile() && stat.size <= limit * 2) {
      const entry = JSON.parse(await fs.readFile(file, "utf8"));
      if (entry && Number.isFinite(entry.time) && entry.time <= now) saved = entry;
    }
  } catch (_) { /* First launch or an unusable cache. */ }
  // "time" is the last automatic attempt or successful refresh. A failed manual
  // refresh never resets that clock or discards the last verified release.
  if (!options.manual && now - saved.time < day) {
    return { raw: saved.raw, status: saved.status, cached: true };
  }
  // A short-lived exclusive file also coalesces separate CEP processes.
  const lock = file + ".lock";
  let owner;
  try {
    await fs.mkdir(path.dirname(file), { recursive: true });
    try { owner = await fs.open(lock, "wx"); }
    catch (error) {
      if (error.code !== "EEXIST") throw error;
      if (now - (await fs.stat(lock)).mtimeMs < 30000) return { deferred: true };
      await fs.unlink(lock);
      owner = await fs.open(lock, "wx");
    }
  } catch (_) { /* Read-only profiles may still check. */ }
  const result = await requestLatest(options.get || https.get, options.timeoutMs || 6000);
  const keep = result.status === "offline" && parseRelease(saved.raw);
  const record = { time: now, status: result.status, raw: result.raw || (keep ? saved.raw : null) };
  if (owner) {
    const tmp = file + "." + process.pid + ".tmp";
    try {
      if (!options.manual || result.raw) {
        await fs.writeFile(tmp, JSON.stringify(record), { flag: "wx" });
        await fs.rename(tmp, file);
      }
    } catch (_) { /* Cache failure must not hide a valid result. */ }
    finally {
      await owner.close().catch(() => {});
      await fs.unlink(lock).catch(() => {});
    }
  }
  return options.manual ? result : record;
}

async function check(options = {}) {
  if (typeof options.version !== "string" || !stable.test(options.version.split(/[-+]/)[0])) return { status: "skipped" };
  try {
    const dir = options.cacheDir || path.dirname(require("./user-data.cjs").paths().index);
    const file = path.join(dir, "release-check.json");
    if (!pending.has(file)) pending.set(file, lookup(file, options).finally(() => pending.delete(file)));
    const result = await pending.get(file);
    if (result.deferred) return { status: "deferred" };
    const cached = !!result.cached;
    const release = parseRelease(result.raw);
    if (!release) {
      const status = ["missing", "skipped"].includes(result.status) ? result.status : "offline";
      return { status, cached };
    }
    const available = newer(release.version, options.version);
    if (result.status === "offline") {
      if (!available || options.manual) return { status: "offline", cached: true };
      return { status: "available", release, cached: true, stale: true };
    }
    return { status: available ? "available" : "current", release, cached };
  } catch (_) { return { status: "offline" }; }
}

function actionFor(release, options = {}) {
  const tag = release && release.tag;
  if (typeof tag !== "string" || !stable.test(tag) || tag.replace(/^v/, "") !== release.version) {
    return { type: "details", url: releases };
  }
  const url = releases + "/tag/" + tag;
  const en = options.lang === "en";
  const root = JSON.stringify(options.root || "");
  if (options.kind === "git") {
    const prompt = en ?
      "Check the origin, branch and working tree of AE MCP Studio in " + root + ". Stop if it has local changes, a different origin or is not on main. Preserve personal files. Review the release " + url + " and use the repository update guide for a fast-forward only. Never force a reset. Tell me how to restart and verify ae_status." :
      "请检查 AE MCP Studio 仓库 " + root + " 的远端、分支和工作区。遇到本地改动、远端不符或当前分支不是 main 时停止。保留个人数据，查看 " + url + " 并按仓库更新指南仅快进升级，禁止强制重置。说明重启方式并验证 ae_status。";
    return { type: "git", url, prompt };
  }
  if (options.kind === "zip") {
    const prompt = en ?
      "Download the source ZIP from " + url + " and extract to a new directory. Keep " + root + " intact. Migrate personal data, point the panel and client at the new installation, then verify ae_status." :
      "请从 " + url + " 下载源码 ZIP，解压到新目录。保留原目录 " + root + "，迁移个人数据，更新面板链接和客户端路径后验证 ae_status。";
    return { type: "zip", url, prompt };
  }
  const platform = options.platform || process.platform;
  const arch = options.arch || process.arch;
  const suffix = platform === "win32" && arch === "x64" ? "win-x64.exe"
    : platform === "darwin" && arch === "arm64" ? "mac-arm64.dmg" : null;
  const name = "AE-MCP-Studio-" + release.version + "-" + suffix;
  if (options.kind === "bundled" && suffix && Array.isArray(release.assets) && release.assets.includes(name)) {
    return { type: "download", url: releases + "/download/" + tag + "/" + name };
  }
  return { type: "details", url };
}

module.exports = { check, actionFor, newer };
