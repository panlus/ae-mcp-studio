// Live integration check for renderFramesWithAerender (no AE GUI needed).
import { renderFramesWithAerender } from "../server/services/visual.mjs";
import { findAerender, findFfmpeg } from "../platform/index.mjs";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const [projectPath, compName, ...timeArgs] = process.argv.slice(2);
const times = timeArgs.length ? timeArgs.map(Number) : [0];
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aer-int-"));
const items = times.map((t, i) => ({ time: t, path: path.join(dir, `f_${i}.png`) }));
const t0 = Date.now();
const res = await renderFramesWithAerender({
  aerenderPath: await findAerender(),
  ffmpegPath: await findFfmpeg(),
  projectPath,
  compName,
  frameRate: 30,
  items
});
console.log(JSON.stringify({ ...res, wallMs: Date.now() - t0, outputs: items.map((i) => ({ t: i.time, path: i.path, bytes: fs.existsSync(i.path) ? fs.statSync(i.path).size : 0 })) }, null, 1));
