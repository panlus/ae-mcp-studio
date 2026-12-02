import { BridgeError } from "../../server/bridge-client.mjs";

export function recordingBridge() {
  const calls = [];
  return {
    calls,
    async callOp(op, args, options) {
      calls.push({ op, args, options });
      if (args?.comp === "FAIL_FIXTURE") throw new BridgeError("Synthetic host failure", "FIXTURE_HOST_ERROR", { op, fixture: true });
      return { fixture: true, op, args, sequence: calls.length };
    },
    async getHealth() { return { ok: true, fixture: true, busy: false }; }
  };
}
