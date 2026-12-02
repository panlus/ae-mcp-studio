import { repoRoot, tempRoot, expectDenied, isolationState } from "./support/isolation.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import childProcess from "node:child_process";
import assert from "node:assert/strict";
import test from "node:test";

test("AC-093 negative sentinels reject user library, home, bridge default, OS execution and foreign network before I/O", () => {
  expectDenied(() => fs.existsSync(path.join(repoRoot, "library/user/DO_NOT_READ.json")));
  expectDenied(() => os.homedir());
  expectDenied(() => fs.readFileSync(path.resolve(repoRoot, "../DO_NOT_READ/ae-mcp-studio-bridge.json")));
  expectDenied(() => fs.writeFileSync(path.join(repoRoot, "DO_NOT_WRITE"), "fixture"));
  expectDenied(() => childProcess.execFile("powershell.exe", []));
  expectDenied(() => fetch("http://127.0.0.1:47921/health"));
  expectDenied(() => fetch("https://example.invalid/"));
  assert.equal(os.tmpdir(), tempRoot);
  assert.equal(isolationState().unexpectedDenials, 0);
});
