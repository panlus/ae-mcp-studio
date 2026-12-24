import "./support/isolation.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createBridgeClient, DialogBlockedError } from "../server/bridge-client.mjs";
import { loopbackFetch } from "./support/loopback-fetch.mjs";

test("bridge-client verifies token auth, callOp, and 4s-style dialog watchdog abort", async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ae-studio-bridge-test-"));
  const bridgeFile = path.join(tmpDir, "bridge.json");
  const token = "test-secret-token";
  let server = null;
  const timers = new Set();

  try {
    server = http.createServer((req, res) => {
      if (req.url === "/health") {
        res.writeHead(200, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: true, plugin: "ae-mcp-studio", busy: false, dialogPolicy: "notify" }));
        return;
      }
      if (req.headers["x-ae-studio-token"] !== token) {
        res.writeHead(401, { "Content-Type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: { code: "UNAUTHORIZED", message: "Bad token" } }));
        return;
      }
      const chunks = [];
      req.on("data", (c) => chunks.push(c));
      req.on("end", () => {
        const body = JSON.parse(Buffer.concat(chunks).toString("utf8") || "{}");
        if (body.op === "fast_ok") {
          res.writeHead(200, { "Content-Type": "application/json" });
          res.end(JSON.stringify({ ok: true, data: { ping: "pong" }, ms: 3 }));
        } else if (body.op === "slow_blocked") {
          // Intentionally hang longer than watchdog so dialog detector triggers
          const timer = setTimeout(() => {
            if (!res.writableEnded) {
              res.writeHead(200, { "Content-Type": "application/json" });
              res.end(JSON.stringify({ ok: true, data: {} }));
            }
          }, 5000);
          timers.add(timer);
        }
      });
    });

    await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
    const port = server.address().port;
    fs.writeFileSync(
      bridgeFile,
      JSON.stringify({ host: "127.0.0.1", port, token, projectGuard: 1, dialogPolicy: "notify" }),
      "utf8"
    );

    const client = createBridgeClient({
      bridgeFile,
      fetchImpl: loopbackFetch,
      watchdogDelayMs: 60,
      watchdogIntervalMs: 60,
      detectDialogs: async () => ({
        supported: true,
        running: true,
        dialogs: [{ handle: "0x1234", title: "Trapcode Particular", text: "Sprite layer exceeds 500px", buttons: ["OK"] }]
      })
    });

    const health = await client.getHealth();
    assert.equal(health.ok, true);

    const fast = await client.callOp("fast_ok", {}, { useWatchdog: false });
    assert.equal(fast.ping, "pong");

    await assert.rejects(
      () => client.callOp("slow_blocked", {}, { timeoutMs: 4000 }),
      (err) => {
        assert.ok(err instanceof DialogBlockedError);
        assert.equal(err.code, "BLOCKED_BY_DIALOG");
        assert.match(err.message, /Sprite layer exceeds 500px/);
        return true;
      }
    );
  } finally {
    for (const timer of timers) clearTimeout(timer);
    if (server) {
      server.closeAllConnections();
      await new Promise((r) => server.close(r));
    }
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
