import assert from "node:assert/strict";
import test from "node:test";

// Only the exact registered assertion may become TODO. Fixture errors remain failures.
// An unexpected pass fails the gate so a fix must be reviewed and the manifest updated.
export function knownFailure(id, title, signature, body) {
  test(`[${id}] ${title}`, async (t) => {
    try {
      await body();
    } catch (err) {
      if (err.code !== "ERR_ASSERTION" || !err.message.startsWith(id) || !signature(err)) throw err;
      t.todo(`expected known failure: ${id}; production fix belongs to a later WP`);
      throw err;
    }
    assert.fail(`UNEXPECTED_PASS: ${id}; review before removing expected failure`);
  });
}
