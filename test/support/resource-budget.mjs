import fs from "node:fs";
import path from "node:path";

export const BUDGET = Object.freeze({ rssKiB: 768 * 1024, tempBytes: 64 * 1024 * 1024, files: 10010, timeoutMs: 45000 });
export function measureTree(root) {
  let bytes = 0, files = 0;
  for (const ent of fs.readdirSync(root, { withFileTypes: true })) {
    const p = path.join(root, ent.name);
    if (ent.isDirectory()) { const child = measureTree(p); bytes += child.bytes; files += child.files; }
    else { files++; bytes += fs.statSync(p).size; }
  }
  return { bytes, files };
}
export function checkBudget(usage, limits = BUDGET) {
  if (usage.peakRssKiB > limits.rssKiB || usage.tempBytes > limits.tempBytes || usage.files > limits.files) throw new Error("WP00_RESOURCE_BUDGET_EXCEEDED");
}
