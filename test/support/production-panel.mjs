import "./isolation.mjs";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { EventEmitter } from "node:events";
import { repoRoot } from "./isolation.mjs";

// Entire production IIFE runs unchanged; every CEP/OS dependency is an in-memory fake.
export function panelFixture({ start = false } = {}) {
  let time = 0, serial = 0, handler;
  const timers = new Map(), files = new Map(), callbacks = [], fileEvents = [];
  const elements = new Map();
  const element = () => ({ handlers: {}, addEventListener(name, fn) { this.handlers[name] = fn; },
    children: [], set innerHTML(value) { if (!value) this.children = []; }, appendChild(child) { this.children.push(child); },
    classList: { add() {}, remove() {} } });
  const fakeFs = {
    realpathSync: p => p,
    writeFileSync(p, data) { files.set(p, String(data)); fileEvents.push(["write", p]); },
    readFileSync(p) { if (!files.has(p)) throw new Error("Missing fixture file"); return files.get(p); },
    existsSync: p => files.has(p),
    unlinkSync(p) { files.delete(p); fileEvents.push(["unlink", p]); }
  };
  const fakeServer = { once() { return this; }, listen(port, host, cb) { if (start) cb(); }, close() {} };
  const deps = { http: { createServer(fn) { handler = fn; return fakeServer; } }, fs: fakeFs,
    os: { tmpdir: () => "/wp00-memory" }, path: path.posix,
    crypto: { randomBytes: () => ({ toString: () => String(++serial) }) } };
  class ClockDate extends Date { constructor(...args) { super(...(args.length ? args : [time])); } static now() { return time; } }
  const window = { addEventListener() {}, dispatchEvent() {} };
  const context = vm.createContext({
    require(name) { if (!(name in deps)) throw new Error(`Unexpected dependency ${name}`); return deps[name]; },
    process: { pid: 0 }, Buffer, Promise, Date: ClockDate,
    setTimeout(fn, ms) { const id = ++serial; timers.set(id, { fn, at: time + ms }); return id; },
    clearTimeout(id) { timers.delete(id); }, setInterval() { return 0; }, clearInterval() {},
    CSInterface: function () { this.getSystemPath = () => "/wp00-memory/cep"; this.evalScript = (script, cb) => callbacks.push({ script, cb }); },
    SystemPath: { EXTENSION: 0 }, window, navigator: {},
    document: { getElementById(id) { if (!elements.has(id)) elements.set(id, element()); return elements.get(id); }, createElement: element, querySelectorAll: () => [] }
  });
  vm.runInContext(fs.readFileSync(path.join(repoRoot, "cep/panel.js"), "utf8"), context, { filename: "cep/panel.js", timeout: 1000 });
  async function flush() { for (let i = 0; i < 12; i++) await Promise.resolve(); }
  return { elements, files, callbacks, fileEvents, panel: window.AEMCP_PANEL, flush,
    click(id) { elements.get(id).handlers.click(); },
    tick(ms) { time += ms; for (const [id, timer] of [...timers]) if (timer.at <= time && timers.has(id)) { timers.delete(id); timer.fn(); } },
    reply(index, result = { ok: true, data: { sentinel: "fixture" }, ms: 1 }) { callbacks[index].cb(typeof result === "string" ? result : JSON.stringify(result)); },
    request(url, body = {}, method = "POST") {
      const req = new EventEmitter();
      Object.assign(req, { url, method, headers: { "x-ae-studio-token": "1" }, destroy() { this.emit("close"); } });
      const res = Object.assign(new EventEmitter(), { status: null, body: null, destroyed: false, writableEnded: false,
        writeHead(status) { this.status = status; }, end(raw) { this.body = JSON.parse(raw); this.writableEnded = true; this.emit("close"); } });
      handler(req, res);
      req.emit("data", Buffer.from(JSON.stringify(body))); req.emit("end");
      return { req, res };
    }
  };
}
