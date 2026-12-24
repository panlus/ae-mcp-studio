import { createRequire } from "node:module";

// The locked sharp ESM entry uses JSON import attributes unavailable on Node 20.9.
// Its CommonJS entry supports the same native library across our Node versions.
const require = createRequire(import.meta.url);
let sharp;
try { sharp = require("sharp"); }
catch (cause) {
  throw new Error("无法加载图像运行库 sharp/libvips。独立版请完整解压对应平台的验证包，源码版请检查 Node 版本并运行 npm ci --include=optional。", { cause });
}

export default sharp;
