import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import sharp from "./sharp.mjs";
import { frameBoundary, runAerender } from "./render-background.mjs";

const execFileAsync = promisify(execFile);

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

async function validatePng(filePath) {
  const bytes = fs.readFileSync(filePath);
  if (!bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) ||
      !bytes.subarray(-12).equals(Buffer.from([0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130]))) {
    throw new Error("Incomplete or invalid PNG");
  }
  await sharp(bytes, { failOn: "warning" }).raw().toBuffer();
  return bytes.length;
}

// Seconds are relative to the comp, independent of the displayed start timecode.
export function resolveFrameTime(comp, time = comp.time ?? 0) {
  const frameDuration = comp.frameDuration || 1 / (comp.frameRate || 30);
  const lastFrame = Math.max(0, Math.ceil(frameBoundary(comp, comp.duration ?? Infinity)) - 1);
  if (!Number.isFinite(Number(time))) throw new Error("Invalid frame time");
  const frameIndex = Math.max(0, Math.min(lastFrame, Math.floor(frameBoundary(comp, Number(time)))));
  const startFrame = comp.displayStartFrame ?? Math.round((comp.displayStartTime || 0) / frameDuration);
  return { time: frameIndex * frameDuration, frameIndex, aerenderFrame: startFrame + frameIndex };
}

export async function waitForFileStable(filePath, timeoutMs = 60000) {
  const deadline = Date.now() + timeoutMs;
  let lastSize = -1;
  let stableCount = 0;

  while (Date.now() < deadline) {
    if (fs.existsSync(filePath)) {
      const stat = fs.statSync(filePath);
      if (stat.size > 0) {
        if (stat.size === lastSize) {
          stableCount++;
          if (stableCount >= 2) {
            try { return await validatePng(filePath); } catch { /* A paused write is not a complete PNG. */ }
          }
        } else {
          lastSize = stat.size;
          stableCount = 0;
        }
      }
    }
    await sleep(120);
  }
  throw new Error(`Timed out waiting for rendered PNG to flush: ${filePath}`);
}

export async function buildContactSheet(items, { columns = 2, tileWidth = 720, outPath }) {
  if (!items || items.length === 0) {
    throw new Error("buildContactSheet requires at least one image item");
  }
  if (!outPath) {
    throw new Error("buildContactSheet requires outPath");
  }
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  const cols = Math.max(1, Math.min(items.length, Number(columns) || 2));
  const width = Math.max(160, Number(tileWidth) || 720);
  const labelHeight = 28;
  const pad = 12;

  const firstMeta = await sharp(items[0].path).metadata();
  const srcW = firstMeta.width || 1920;
  const srcH = firstMeta.height || 1080;
  const tileImgHeight = Math.max(40, Math.round((width * srcH) / srcW));
  const cellHeight = labelHeight + tileImgHeight;

  const rows = Math.ceil(items.length / cols);
  const canvasW = pad + cols * (width + pad);
  const canvasH = pad + rows * (cellHeight + pad);

  const composites = [];
  for (let i = 0; i < items.length; i++) {
    const it = items[i];
    const col = i % cols;
    const row = Math.floor(i / cols);
    const left = pad + col * (width + pad);
    const top = pad + row * (cellHeight + pad);

    const headerSvg = Buffer.from(
      `<svg width="${width}" height="${labelHeight}" xmlns="http://www.w3.org/2000/svg">` +
      `<rect width="${width}" height="${labelHeight}" fill="#22252a"/>` +
      `<text x="10" y="19" fill="#e6edf3" font-family="Consolas, monospace" font-size="14">${escapeXml(it.label || path.basename(it.path))}</text>` +
      `</svg>`
    );

    const resizedTile = await sharp(it.path)
      .resize(width, tileImgHeight, { fit: "contain", background: { r: 16, g: 16, b: 18, alpha: 1 } })
      .png()
      .toBuffer();

    composites.push({ input: headerSvg, left, top });
    composites.push({ input: resizedTile, left, top: top + labelHeight });
  }

  await sharp({
    create: {
      width: canvasW,
      height: canvasH,
      channels: 4,
      background: { r: 18, g: 18, b: 20, alpha: 1 }
    }
  })
    .composite(composites)
    .png()
    .toFile(outPath);

  return {
    outPath,
    width: canvasW,
    height: canvasH,
    columns: cols,
    rows,
    tileWidth: width,
    tileHeight: tileImgHeight,
    count: items.length
  };
}

export async function buildCrops(imagePath, regions, { outPath, stitch = true } = {}) {
  if (!regions || regions.length === 0) {
    throw new Error("buildCrops requires at least one region { x, y, width, height, label }");
  }
  const meta = await sharp(imagePath).metadata();
  const imgW = meta.width || 0;
  const imgH = meta.height || 0;
  if (!imgW || !imgH) {
    throw new Error(`Invalid image dimensions for ${imagePath}`);
  }

  const extracted = [];
  for (let i = 0; i < regions.length; i++) {
    const r = regions[i];
    const left = Math.max(0, Math.min(imgW - 1, Math.round(Number(r.x || 0))));
    const top = Math.max(0, Math.min(imgH - 1, Math.round(Number(r.y || 0))));
    const width = Math.max(1, Math.min(imgW - left, Math.round(Number(r.width))));
    const height = Math.max(1, Math.min(imgH - top, Math.round(Number(r.height))));
    const buf = await sharp(imagePath)
      .extract({ left, top, width, height })
      .png()
      .toBuffer();
    extracted.push({
      label: r.label || `crop_${i + 1} (${left},${top} ${width}x${height})`,
      left,
      top,
      width,
      height,
      buffer: buf
    });
  }

  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  if (!stitch && extracted.length === 1) {
    fs.writeFileSync(outPath, extracted[0].buffer);
    return {
      outPath,
      width: extracted[0].width,
      height: extracted[0].height,
      crops: extracted.map(({ buffer, ...rest }) => rest)
    };
  }

  const labelHeight = 26;
  const pad = 12;
  const maxW = Math.max(280, ...extracted.map((e) => e.width));
  const totalH = pad + extracted.reduce((acc, e) => acc + labelHeight + e.height + pad, 0);
  const canvasW = pad * 2 + maxW;

  const composites = [];
  let yCursor = pad;
  for (const e of extracted) {
    const svg = Buffer.from(
      `<svg width="${maxW}" height="${labelHeight}" xmlns="http://www.w3.org/2000/svg">` +
      `<rect width="100%" height="${labelHeight}" fill="#22252a"/>` +
      `<text x="8" y="18" fill="#e6edf3" font-family="Consolas, monospace" font-size="13">${escapeXml(e.label)}</text>` +
      `</svg>`
    );
    composites.push({ input: svg, left: pad, top: yCursor });
    composites.push({ input: e.buffer, left: pad, top: yCursor + labelHeight });
    yCursor += labelHeight + e.height + pad;
  }

  await sharp({
    create: {
      width: canvasW,
      height: totalH,
      channels: 4,
      background: { r: 18, g: 18, b: 20, alpha: 1 }
    }
  })
    .composite(composites)
    .png()
    .toFile(outPath);

  return {
    outPath,
    width: canvasW,
    height: totalH,
    crops: extracted.map(({ buffer, ...rest }) => rest)
  };
}

export async function samplePixels(imagePath, points) {
  if (!points || points.length === 0) {
    throw new Error("samplePixels requires at least one point { x, y }");
  }
  const { data, info } = await sharp(imagePath)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const samples = points.map((pt) => {
    const rx = Math.round(Number(pt.x));
    const ry = Math.round(Number(pt.y));
    const x = Math.max(0, Math.min(info.width - 1, rx));
    const y = Math.max(0, Math.min(info.height - 1, ry));
    const offset = (y * info.width + x) * 4;
    const r = data[offset];
    const g = data[offset + 1];
    const b = data[offset + 2];
    const a = data[offset + 3];
    const toHex = (n) => n.toString(16).padStart(2, "0").toUpperCase();
    return {
      requested: { x: pt.x, y: pt.y },
      clamped: { x, y },
      rgba: [r, g, b, a],
      normalized: [
        Number((r / 255).toFixed(4)),
        Number((g / 255).toFixed(4)),
        Number((b / 255).toFixed(4)),
        Number((a / 255).toFixed(4))
      ],
      hex: `#${toHex(r)}${toHex(g)}${toHex(b)}`
    };
  });

  return {
    imagePath,
    width: info.width,
    height: info.height,
    samples
  };
}

export async function buildOnionSkin(
  items,
  { outPath, tint = true, baseOpacity = 0.22, maxOpacity = 1.0, maxWidth = 1280 } = {}
) {
  if (!items || items.length === 0) {
    throw new Error("buildOnionSkin requires at least one image item");
  }
  if (!outPath) throw new Error("buildOnionSkin requires outPath");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  const firstMeta = await sharp(items[0].path).metadata();
  const srcW = firstMeta.width || 1280;
  const srcH = firstMeta.height || 720;
  const targetW = Math.max(160, Math.min(srcW, Number(maxWidth) || 1280));
  const targetH = Math.max(40, Math.round((targetW * srcH) / srcW));
  const pxCount = targetW * targetH;

  const accum = new Float32Array(pxCount * 3);
  /* Dark backdrop #101012 */
  for (let i = 0; i < pxCount; i++) {
    accum[i * 3] = 16;
    accum[i * 3 + 1] = 16;
    accum[i * 3 + 2] = 18;
  }

  const n = items.length;
  for (let fIdx = 0; fIdx < n; fIdx++) {
    const frac = n === 1 ? 1 : fIdx / (n - 1);
    const layerOpacity = n === 1 ? maxOpacity : baseOpacity + (maxOpacity - baseOpacity) * frac;

    const { data } = await sharp(items[fIdx].path)
      .resize(targetW, targetH, { fit: "fill" })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true });

    /* Older frames get cool cyan->blue trail tint; final frame stays true color */
    const useTint = tint && fIdx < n - 1;
    const tr = useTint ? (0.45 + 0.55 * frac) : 1.0;
    const tg = useTint ? (0.85 + 0.15 * frac) : 1.0;
    const tb = 1.0;

    for (let i = 0; i < pxCount; i++) {
      const off4 = i * 4;
      const off3 = i * 3;
      const srcA = (data[off4 + 3] / 255) * layerOpacity;
      if (srcA <= 0.001) continue;
      const invA = 1 - srcA;
      accum[off3] = accum[off3] * invA + data[off4] * tr * srcA;
      accum[off3 + 1] = accum[off3 + 1] * invA + data[off4 + 1] * tg * srcA;
      accum[off3 + 2] = accum[off3 + 2] * invA + data[off4 + 2] * tb * srcA;
    }
  }

  const outRgba = Buffer.alloc(pxCount * 4);
  for (let i = 0; i < pxCount; i++) {
    const off4 = i * 4;
    const off3 = i * 3;
    outRgba[off4] = Math.max(0, Math.min(255, Math.round(accum[off3])));
    outRgba[off4 + 1] = Math.max(0, Math.min(255, Math.round(accum[off3 + 1])));
    outRgba[off4 + 2] = Math.max(0, Math.min(255, Math.round(accum[off3 + 2])));
    outRgba[off4 + 3] = 255;
  }

  const compositePng = await sharp(outRgba, {
    raw: { width: targetW, height: targetH, channels: 4 }
  })
    .png()
    .toBuffer();

  const headerH = 30;
  const labels = items.map((it, idx) => it.label || `t${idx}`).join("  ->  ");
  const svgW = Math.max(280, targetW);
  const headerSvg = Buffer.from(
    `<svg width="${svgW}" height="${headerH}" xmlns="http://www.w3.org/2000/svg">` +
      `<rect width="100%" height="${headerH}" fill="#1b1e23"/>` +
      `<text x="10" y="20" fill="#e6edf3" font-family="Consolas, monospace" font-size="13">ONION SKIN (${n} frames): ${escapeXml(labels.slice(0, 120))}</text>` +
      `</svg>`
  );

  await sharp({
    create: {
      width: svgW,
      height: headerH + targetH,
      channels: 4,
      background: { r: 16, g: 16, b: 18, alpha: 1 }
    }
  })
    .composite([
      { input: headerSvg, left: 0, top: 0 },
      { input: compositePng, left: 0, top: headerH }
    ])
    .png()
    .toFile(outPath);

  return {
    outPath,
    width: svgW,
    height: headerH + targetH,
    frameCount: n,
    labels: items.map((it) => it.label || path.basename(it.path))
  };
}

export async function buildAlphaView(imagePath, { outPath, maxWidth = 960 } = {}) {
  if (!imagePath) throw new Error("buildAlphaView requires imagePath");
  if (!outPath) throw new Error("buildAlphaView requires outPath");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  const meta = await sharp(imagePath).metadata();
  const srcW = meta.width || 960;
  const srcH = meta.height || 540;
  const w = Math.max(120, Math.min(srcW, Number(maxWidth) || 960));
  const h = Math.max(40, Math.round((w * srcH) / srcW));

  const { data } = await sharp(imagePath)
    .resize(w, h, { fit: "fill" })
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const pxCount = w * h;
  const checkerBuf = Buffer.alloc(pxCount * 4);
  const alphaBuf = Buffer.alloc(pxCount * 4);
  let transparent = 0;
  let semi = 0;
  let opaque = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const off = i * 4;
      const r = data[off];
      const g = data[off + 1];
      const b = data[off + 2];
      const a = data[off + 3];

      if (a === 0) transparent++;
      else if (a === 255) opaque++;
      else semi++;

      const tile = (((x >> 4) + (y >> 4)) & 1) ? 46 : 74;
      const af = a / 255;
      checkerBuf[off] = Math.round(r * af + tile * (1 - af));
      checkerBuf[off + 1] = Math.round(g * af + tile * (1 - af));
      checkerBuf[off + 2] = Math.round(b * af + tile * (1 - af));
      checkerBuf[off + 3] = 255;

      alphaBuf[off] = a;
      alphaBuf[off + 1] = a;
      alphaBuf[off + 2] = a;
      alphaBuf[off + 3] = 255;
    }
  }

  const leftPng = await sharp(checkerBuf, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
  const rightPng = await sharp(alphaBuf, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();

  const pad = 12;
  const headerH = 28;
  const panelW = Math.max(220, w);
  const canvasW = pad * 3 + panelW * 2;
  const canvasH = pad * 2 + headerH + h;

  const leftSvg = Buffer.from(
    `<svg width="${panelW}" height="${headerH}" xmlns="http://www.w3.org/2000/svg">` +
      `<rect width="100%" height="${headerH}" fill="#22252a"/>` +
      `<text x="8" y="19" fill="#e6edf3" font-family="Consolas, monospace" font-size="13">RGB (Checkerboard Composite)</text>` +
      `</svg>`
  );
  const rightSvg = Buffer.from(
    `<svg width="${panelW}" height="${headerH}" xmlns="http://www.w3.org/2000/svg">` +
      `<rect width="100%" height="${headerH}" fill="#22252a"/>` +
      `<text x="8" y="19" fill="#e6edf3" font-family="Consolas, monospace" font-size="13">ALPHA MATTE (White=Opaque)</text>` +
      `</svg>`
  );

  await sharp({
    create: {
      width: canvasW,
      height: canvasH,
      channels: 4,
      background: { r: 18, g: 18, b: 20, alpha: 1 }
    }
  })
    .composite([
      { input: leftSvg, left: pad, top: pad },
      { input: leftPng, left: pad, top: pad + headerH },
      { input: rightSvg, left: pad * 2 + panelW, top: pad },
      { input: rightPng, left: pad * 2 + panelW, top: pad + headerH }
    ])
    .png()
    .toFile(outPath);

  return {
    outPath,
    width: canvasW,
    height: canvasH,
    stats: {
      transparentRatio: Number((transparent / pxCount).toFixed(4)),
      semiTransparentRatio: Number((semi / pxCount).toFixed(4)),
      opaqueRatio: Number((opaque / pxCount).toFixed(4))
    }
  };
}

export async function buildRefComparison(
  currentPath,
  referencePath,
  { outPath, compareMode = "side_by_side", opacity = 0.5, maxWidth = 960 } = {}
) {
  if (!currentPath || !referencePath) {
    throw new Error("buildRefComparison requires currentPath and referencePath");
  }
  if (!outPath) throw new Error("buildRefComparison requires outPath");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  const curMeta = await sharp(currentPath).metadata();
  const srcW = curMeta.width || 960;
  const srcH = curMeta.height || 540;
  const w = Math.max(120, Math.min(srcW, Number(maxWidth) || 960));
  const h = Math.max(40, Math.round((w * srcH) / srcW));

  const curRaw = (
    await sharp(currentPath).resize(w, h, { fit: "fill" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  ).data;
  const refRaw = (
    await sharp(referencePath)
      .resize(w, h, { fit: "contain", background: { r: 16, g: 16, b: 18, alpha: 1 } })
      .ensureAlpha()
      .raw()
      .toBuffer({ resolveWithObject: true })
  ).data;

  const pxCount = w * h;
  const overlayBuf = Buffer.alloc(pxCount * 4);
  const diffBuf = Buffer.alloc(pxCount * 4);
  const blend = Math.max(0, Math.min(1, Number(opacity)));
  let absSum = 0;
  let sqSum = 0;
  let changedPixels = 0;

  for (let i = 0; i < pxCount; i++) {
    const off = i * 4;
    const dr = Math.abs(curRaw[off] - refRaw[off]);
    const dg = Math.abs(curRaw[off + 1] - refRaw[off + 1]);
    const db = Math.abs(curRaw[off + 2] - refRaw[off + 2]);

    absSum += dr + dg + db;
    sqSum += dr * dr + dg * dg + db * db;
    if (dr > 10 || dg > 10 || db > 10) changedPixels++;

    overlayBuf[off] = Math.round(refRaw[off] * (1 - blend) + curRaw[off] * blend);
    overlayBuf[off + 1] = Math.round(refRaw[off + 1] * (1 - blend) + curRaw[off + 1] * blend);
    overlayBuf[off + 2] = Math.round(refRaw[off + 2] * (1 - blend) + curRaw[off + 2] * blend);
    overlayBuf[off + 3] = 255;

    const mag = Math.min(255, Math.round(((dr + dg + db) / 3) * 4));
    diffBuf[off] = mag;
    diffBuf[off + 1] = Math.min(255, Math.round(dg * 4));
    diffBuf[off + 2] = Math.min(255, Math.round((dr + db) * 2.5));
    diffBuf[off + 3] = 255;
  }

  const metrics = {
    mae: Number((absSum / (pxCount * 3)).toFixed(3)),
    rmse: Number(Math.sqrt(sqSum / (pxCount * 3)).toFixed(3)),
    changedPixelRatio: Number((changedPixels / pxCount).toFixed(4))
  };

  const refPng = await sharp(refRaw, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
  const curPng = await sharp(curRaw, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
  const ovPng = await sharp(overlayBuf, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();
  const dfPng = await sharp(diffBuf, { raw: { width: w, height: h, channels: 4 } }).png().toBuffer();

  const label = (txt, panelW) =>
    Buffer.from(
      `<svg width="${panelW}" height="28" xmlns="http://www.w3.org/2000/svg">` +
        `<rect width="100%" height="28" fill="#22252a"/>` +
        `<text x="8" y="19" fill="#e6edf3" font-family="Consolas, monospace" font-size="13">${escapeXml(txt)}</text>` +
        `</svg>`
    );

  const pad = 12;
  const headerH = 28;
  const panelW = Math.max(220, w);

  if (compareMode === "overlay" || compareMode === "diff") {
    const imgBuf = compareMode === "overlay" ? ovPng : dfPng;
    const title = compareMode === "overlay"
      ? `OVERLAY (cur opacity=${blend}) | changed=${(metrics.changedPixelRatio * 100).toFixed(1)}%`
      : `DIFF x4 HEATMAP | MAE=${metrics.mae} | changed=${(metrics.changedPixelRatio * 100).toFixed(1)}%`;
    const canvasW = pad * 2 + panelW;
    const canvasH = pad * 2 + headerH + h;
    await sharp({
      create: { width: canvasW, height: canvasH, channels: 4, background: { r: 18, g: 18, b: 20, alpha: 1 } }
    })
      .composite([
        { input: label(title, panelW), left: pad, top: pad },
        { input: imgBuf, left: pad, top: pad + headerH }
      ])
      .png()
      .toFile(outPath);
    return { outPath, width: canvasW, height: canvasH, compareMode, metrics };
  }

  if (compareMode === "all") {
    const canvasW = pad * 3 + panelW * 2;
    const canvasH = pad * 3 + (headerH + h) * 2;
    await sharp({
      create: { width: canvasW, height: canvasH, channels: 4, background: { r: 18, g: 18, b: 20, alpha: 1 } }
    })
      .composite([
        { input: label("REFERENCE", panelW), left: pad, top: pad },
        { input: refPng, left: pad, top: pad + headerH },
        { input: label("CURRENT RENDER", panelW), left: pad * 2 + panelW, top: pad },
        { input: curPng, left: pad * 2 + panelW, top: pad + headerH },
        { input: label(`OVERLAY (${Math.round(blend * 100)}%)`, panelW), left: pad, top: pad * 2 + headerH + h },
        { input: ovPng, left: pad, top: pad * 2 + headerH * 2 + h },
        { input: label(`DIFF x4 (MAE ${metrics.mae})`, panelW), left: pad * 2 + panelW, top: pad * 2 + headerH + h },
        { input: dfPng, left: pad * 2 + panelW, top: pad * 2 + headerH * 2 + h }
      ])
      .png()
      .toFile(outPath);
    return { outPath, width: canvasW, height: canvasH, compareMode, metrics };
  }

  const canvasW = pad * 3 + panelW * 2;
  const canvasH = pad * 2 + headerH + h;
  await sharp({
    create: { width: canvasW, height: canvasH, channels: 4, background: { r: 18, g: 18, b: 20, alpha: 1 } }
  })
    .composite([
      { input: label("REFERENCE", panelW), left: pad, top: pad },
      { input: refPng, left: pad, top: pad + headerH },
      { input: label(`CURRENT (changed ${(metrics.changedPixelRatio * 100).toFixed(1)}%)`, panelW), left: pad * 2 + panelW, top: pad },
      { input: curPng, left: pad * 2 + panelW, top: pad + headerH }
    ])
    .png()
    .toFile(outPath);
  return { outPath, width: canvasW, height: canvasH, compareMode: "side_by_side", metrics };
}

export async function buildPreviewVideo({
  ffmpegPath,
  aerenderPath,
  signal,
  checkSource,
  mode = "frames",
  framePattern,
  fps = 8,
  width = 960,
  outPath,
  projectPath,
  compName,
  startFrame,
  endFrame,
  rsTemplate,
  omTemplate,
  timeoutMs = 120000
} = {}) {
  if (!ffmpegPath) throw new Error("ffmpeg binary not found; cannot encode preview MP4");
  if (!outPath) throw new Error("buildPreviewVideo requires outPath");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });

  const targetW = Math.max(160, Math.round(Number(width) || 960));
  const scaleFilter = `scale='trunc(min(iw,${targetW})/2)*2':-2`;
  signal?.throwIfAborted();

  if (mode === "aerender") {
    if (!aerenderPath) throw new Error("aerender binary not found");
    if (!projectPath || !compName) throw new Error("aerender mode requires projectPath and compName");
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ae-studio-aerender-"));
    const tmpRaw = path.join(tmpDir, "preview.mov");
    const aeArgs = ["-project", projectPath, "-comp", compName];
    if (startFrame !== undefined) aeArgs.push("-s", String(startFrame));
    if (endFrame !== undefined) aeArgs.push("-e", String(endFrame));
    if (rsTemplate) aeArgs.push("-RStemplate", rsTemplate);
    if (omTemplate) aeArgs.push("-OMtemplate", omTemplate);
    aeArgs.push("-output", tmpRaw);

    try {
      await runAerender(aerenderPath, aeArgs, { timeoutMs, signal, checkSource });
      signal?.throwIfAborted();
      const rendered = fs.readdirSync(tmpDir).filter(file => /^preview(?:\.[^.]+)?\.(mov|mp4|avi|mxf|m4v)$/i.test(file));
      if (rendered.length !== 1) throw new Error("aerender did not produce one preview video. Check the output module.");
      await execFileAsync(
        ffmpegPath,
        [
          "-y",
          "-i", path.join(tmpDir, rendered[0]),
          "-vf", scaleFilter,
          "-c:v", "libx264",
          "-pix_fmt", "yuv420p",
          "-crf", "24",
          "-movflags", "+faststart",
          outPath
        ],
        { timeout: timeoutMs, signal, windowsHide: true, maxBuffer: 2 * 1024 * 1024 }
      );
      return { outPath, mode: "aerender", width: targetW, sizeBytes: fs.statSync(outPath).size };
    } finally {
      try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
    }
  }

  if (!framePattern) throw new Error("frames mode requires framePattern");
  await execFileAsync(
    ffmpegPath,
    [
      "-y",
      "-framerate", String(fps || 8),
      "-i", framePattern,
      "-vf", scaleFilter,
      "-c:v", "libx264",
      "-pix_fmt", "yuv420p",
      "-crf", "24",
      "-movflags", "+faststart",
      outPath
    ],
    { timeout: timeoutMs, signal, windowsHide: true, maxBuffer: 2 * 1024 * 1024 }
  );
  return { outPath, mode: "frames", fps: fps || 8, hasAudio: false, width: targetW, sizeBytes: fs.statSync(outPath).size };
}

/**
 * Render specific comp frames out-of-process with aerender and extract them as PNGs with ffmpeg.
 * Used when the render tree contains third-party plugins: scripted GUI renders of some plugins
 * (Deep Glow 2, Red Giant Universe on AE 27 / Win11) dead-locked AE's main thread, while aerender
 * renders the same comps reliably. Reads the project file on disk (save first).
 * <= perFrameThreshold frames: one aerender run per frame; otherwise a single run over the
 * [min, max] frame range and ffmpeg picks the requested frames.
 */
export async function renderFramesWithAerender({
  aerenderPath,
  signal,
  checkSource,
  ffmpegPath,
  projectPath,
  compName,
  frameRate = 30,
  frameDuration,
  duration,
  displayStartTime = 0,
  displayStartFrame,
  items,
  timeoutMs = 300000,
  perFrameThreshold = 3,
  rsTemplate,
  omTemplate
} = {}) {
  if (!aerenderPath) throw new Error("aerender binary not found");
  if (!ffmpegPath) throw new Error("ffmpeg binary not found; required to extract aerender frames");
  if (!projectPath || !compName) throw new Error("renderFramesWithAerender requires projectPath and compName");
  if (!items || items.length === 0) return { engine: "aerender", runs: 0, frames: [] };
  const comp = { frameRate, frameDuration, duration, displayStartTime, displayStartFrame };
  const frames = items.map((it) => resolveFrameTime(comp, it.time).aerenderFrame);
  const runs = [];
  if (frames.length <= perFrameThreshold) {
    frames.forEach((f, i) => runs.push({ s: f, e: f, picks: [{ idx: i, offset: 0 }] }));
  } else {
    const s0 = Math.min(...frames);
    const e0 = Math.max(...frames);
    runs.push({ s: s0, e: e0, picks: frames.map((f, i) => ({ idx: i, offset: f - s0 })) });
  }
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ae-studio-aer-"));
  const t0 = Date.now();
  try {
    for (let r = 0; r < runs.length; r++) {
      const run = runs[r];
      const base = `run_${r}`;
      const aeArgs = ["-project", projectPath, "-comp", compName, "-s", String(run.s), "-e", String(run.e)];
      if (rsTemplate) aeArgs.push("-RStemplate", rsTemplate);
      if (omTemplate) aeArgs.push("-OMtemplate", omTemplate);
      aeArgs.push("-output", path.join(tmpDir, `${base}.mp4`));
      const { stdout } = await runAerender(aerenderPath, aeArgs, { timeoutMs, signal, checkSource });
      signal?.throwIfAborted();
      // The output module decides the container/extension; pick whatever aerender produced for this base name.
      const produced = fs.readdirSync(tmpDir).filter((n) => n.startsWith(base + ".")).map((n) => path.join(tmpDir, n));
      if (produced.length !== 1) {
        const tail = stdout.split(/\r?\n/).filter((l) => /ERROR|WARNING/.test(l)).slice(-5).join(" | ");
        throw new Error(`aerender produced no output for frames ${run.s}-${run.e}${tail ? ": " + tail : ""}`);
      }
      const src = produced[0];
      // Select by decoded frame index (exact; time-based -ss can miss the last frame of a short clip).
      const offsets = Array.from(new Set(run.picks.map((pk) => pk.offset))).sort((a, b) => a - b);
      const pattern = path.join(tmpDir, `${base}_pick_%04d.png`);
      await execFileAsync(
        ffmpegPath,
        ["-y", "-v", "error", "-i", src, "-vf", `select='${offsets.map((o) => `eq(n,${o})`).join("+")}'`, "-fps_mode", "passthrough", pattern],
        { timeout: timeoutMs, signal, windowsHide: true, maxBuffer: 4 * 1024 * 1024 }
      );
      const validated = new Set();
      for (const pick of run.picks) {
        signal?.throwIfAborted();
        const picked = path.join(tmpDir, `${base}_pick_${String(offsets.indexOf(pick.offset) + 1).padStart(4, "0")}.png`);
        if (!fs.existsSync(picked)) throw new Error(`ffmpeg failed to extract frame ${frames[pick.idx]} from aerender output`);
        if (!validated.has(picked)) {
          await validatePng(picked);
          validated.add(picked);
        }
        const outPath = items[pick.idx].path;
        fs.mkdirSync(path.dirname(outPath), { recursive: true });
        fs.copyFileSync(picked, outPath);
      }
    }
    return { engine: "aerender", runs: runs.length, frames, ms: Date.now() - t0 };
  } finally {
    try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
  }
}
