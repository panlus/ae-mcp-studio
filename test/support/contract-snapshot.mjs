import { createHash } from "node:crypto";

function withoutDescriptions(value) {
  if (Array.isArray(value)) return value.map(withoutDescriptions);
  if (!value || typeof value !== "object") return value;
  return Object.fromEntries(Object.entries(value).filter(([key]) => key !== "description").sort(([a], [b]) => a.localeCompare(b)).map(([key, val]) => [key, withoutDescriptions(val)]));
}
export function contractSnapshot(tools, host) {
  return {
    version: "0.3.2", layer: "SDK schema + production JSX registration in VM; not AE capability certification",
    tools: tools.map(tool => ({
      name: tool.name,
      actions: tool.inputSchema.properties?.action?.enum || [],
      required: tool.inputSchema.required || [],
      schemaSha256: createHash("sha256").update(JSON.stringify(withoutDescriptions(tool.inputSchema))).digest("hex")
    })).sort((a, b) => a.name.localeCompare(b.name)),
    hostOps: Object.keys(host.studio.ops).sort().map(op => ({ op, readOnly: !!host.studio.readOnlyOps[op] }))
  };
}
