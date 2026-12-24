import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { findFfmpeg } from "../../platform/index.mjs";

const execute = promisify(execFile);

function occupied(outputPath) {
  throw Object.assign(new Error("Choose a new video output path. The destination already exists."), {
    code: "OUTPUT_EXISTS", details: { outputPath }
  });
}

export function requireNewVideo(outputPath) {
  if (fs.lstatSync(outputPath, { throwIfNoEntry: false })) occupied(outputPath);
}

// The initial check avoids wasted rendering. This exclusive publish also
// protects a file created by another client while the renderer was running.
export async function publishNewVideo(staged, outputPath) {
  try {
    try { fs.linkSync(staged, outputPath); }
    catch (err) {
      if (err.code === "EEXIST") throw err;
      await fs.promises.copyFile(staged, outputPath, fs.constants.COPYFILE_EXCL);
    }
  } catch (err) {
    if (err.code === "EEXIST") occupied(outputPath);
    throw err;
  }
}

function invalid(message, outputPath, actual) {
  throw Object.assign(new Error(message), { code: "RENDER_OUTPUT_INVALID", details: { outputPath, actual } });
}

// Check the video stream, not the container duration (audio can end later).
// A metadata-only probe can count frames the decoder can no longer read.
export async function verifyRenderOutput(outputPath, expected, {
  signal, timeoutMs = 300000, ffmpegPath, run = execute
} = {}) {
  signal?.throwIfAborted();
  const before = fs.statSync(outputPath, { throwIfNoEntry: false });
  if (!before?.isFile() || !before.size) invalid("No readable video was produced.", outputPath);
  ffmpegPath ||= await findFfmpeg();
  if (!ffmpegPath) invalid("Install FFmpeg and ffprobe to verify this render.", outputPath);
  const name = process.platform === "win32" ? "ffprobe.exe" : "ffprobe";
  const sibling = path.join(path.dirname(ffmpegPath), name);
  const ffprobe = fs.existsSync(sibling) ? sibling : name;
  const options = { windowsHide: true, timeout: timeoutMs, signal, maxBuffer: 4 * 1024 * 1024 };
  let stream, frames, format, frameRate;
  try {
    signal?.throwIfAborted();
    const probe = await run(ffprobe, [
      "-v", "error", "-select_streams", "v:0", "-show_entries",
      "stream=codec_name,width,height,avg_frame_rate,duration,pix_fmt:format=format_name:format_tags=major_brand",
      "-of", "json", "-i", outputPath
    ], options);
    const metadata = JSON.parse(probe.stdout);
    stream = metadata.streams?.[0];
    format = metadata.format;
    if (!stream) throw new Error("No video stream.");
    const [num, den] = String(stream.avg_frame_rate ?? "").split("/").map(Number);
    frameRate = num / den;
    if (!Number.isFinite(frameRate) || frameRate <= 0) throw new Error("Missing or invalid video frame rate.");
    signal?.throwIfAborted();
    const decoded = await run(ffmpegPath, [
      "-nostdin", "-v", "error", "-xerror", "-i", outputPath, "-map", "0:v:0",
      "-fps_mode", "passthrough", "-nostats", "-stats_period", "5", "-progress", "pipe:1", "-f", "null", "-"
    ], options);
    signal?.throwIfAborted();
    const lines = decoded.stdout.trim().split(/\r?\n/);
    frames = Number(lines.findLast(line => line.startsWith("frame="))?.slice(6));
    if (lines.at(-1) !== "progress=end" || !Number.isInteger(frames) || frames < 1) {
      throw new Error("Video decoding did not reach an end frame.");
    }
  } catch (err) {
    signal?.throwIfAborted();
    invalid("Video verification failed. " + (err.code === "ENOENT" ? "Install FFmpeg and ffprobe." :
      String(err.stderr || err.message).trim().slice(-420)), outputPath);
  }

  const duration = Number(stream.duration) || frames / frameRate;
  const expectedFrames = Math.round(expected.duration * expected.frameRate);
  const actual = {
    width: stream.width, height: stream.height, frameRate, duration, frames, codec: stream.codec_name,
    pixelFormat: stream.pix_fmt, alpha: /^(?:rgba|bgra|argb|abgr|yuva|gbrap|ya\d)/.test(stream.pix_fmt),
    container: format?.format_name, brand: format?.tags?.major_brand, sizeBytes: before.size
  };
  const after = fs.statSync(outputPath);
  if (after.mtimeMs !== before.mtimeMs || after.size !== before.size || after.ino !== before.ino) {
    invalid("The output changed during verification.", outputPath, actual);
  }
  if ((expected.width && expected.width !== actual.width) || (expected.height && expected.height !== actual.height) ||
      Math.abs(frameRate - expected.frameRate) > Math.max(0.001, expected.frameRate * 0.0001) ||
      frames !== expectedFrames || Math.abs(duration - expected.duration) > 0.51 / expected.frameRate) {
    invalid("Rendered dimensions, timing or decoded frame count do not match the requested range.", outputPath, actual);
  }
  return { verified: true, lastFrameDecoded: true, ...actual };
}
