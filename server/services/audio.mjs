import { execFile } from "node:child_process";
import fs from "node:fs";
import { promisify } from "node:util";
import FFT from "fft.js";
import MusicTempo from "music-tempo";
import SrtParser2 from "srt-parser-2";

const execFileAsync = promisify(execFile);

export async function decodeAudioToMonoFloat32(
  audioPath,
  { ffmpegPath, sampleRate = 44100, startTime, duration } = {}
) {
  if (!ffmpegPath) throw new Error("ffmpeg binary not found; required for audio analysis");
  if (!audioPath || !fs.existsSync(audioPath)) {
    throw new Error(`Audio source file not found: ${audioPath}`);
  }
  const args = ["-v", "error"];
  if (startTime !== undefined && startTime > 0) args.push("-ss", String(startTime));
  args.push("-i", audioPath);
  if (duration !== undefined && duration > 0) args.push("-t", String(duration));
  args.push("-ac", "1", "-ar", String(sampleRate), "-f", "f32le", "-");

  const { stdout } = await execFileAsync(ffmpegPath, args, {
    encoding: "buffer",
    maxBuffer: 64 * 1024 * 1024,
    windowsHide: true,
    timeout: 60000
  });
  const buf = Buffer.isBuffer(stdout) ? stdout : Buffer.from(stdout);
  const sampleCount = Math.floor(buf.byteLength / 4);
  const samples = new Float32Array(sampleCount);
  for (let i = 0; i < sampleCount; i++) {
    samples[i] = buf.readFloatLE(i * 4);
  }
  return {
    samples,
    sampleRate,
    duration: sampleCount / sampleRate
  };
}

function hannWindow(size) {
  const w = new Float32Array(size);
  for (let i = 0; i < size; i++) {
    w[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (size - 1)));
  }
  return w;
}

function pickOnsetsFromFlux(flux, hopSec, { sensitivity = 0.5, minIntervalSec = 0.15 } = {}) {
  const n = flux.length;
  if (n < 3) return [];
  const winRadius = Math.max(4, Math.round(0.35 / hopSec));
  const sensClamped = Math.max(0.05, Math.min(0.99, Number(sensitivity) || 0.5));
  const kStd = 0.4 + (1 - sensClamped) * 2.2;
  const globalMax = Math.max(...flux);
  const minFloor = globalMax * 0.08;

  const peaks = [];
  let lastTime = -1e9;
  for (let i = 1; i < n - 1; i++) {
    const val = flux[i];
    if (val < flux[i - 1] || val < flux[i + 1] || val <= minFloor) continue;

    const a = Math.max(0, i - winRadius);
    const b = Math.min(n - 1, i + winRadius);
    let sum = 0;
    let cnt = 0;
    for (let j = a; j <= b; j++) {
      sum += flux[j];
      cnt++;
    }
    const mean = sum / cnt;
    let sq = 0;
    for (let j = a; j <= b; j++) {
      const d = flux[j] - mean;
      sq += d * d;
    }
    const std = Math.sqrt(sq / cnt);
    const threshold = mean + std * kStd;
    const t = i * hopSec;
    if (val >= threshold && t - lastTime >= minIntervalSec) {
      peaks.push(Number(t.toFixed(4)));
      lastTime = t;
    }
  }
  return peaks;
}

function estimateBpmFallback(onsets) {
  if (!onsets || onsets.length < 2) return null;
  const bins = new Map();
  for (let i = 0; i < onsets.length - 1; i++) {
    for (let j = i + 1; j < Math.min(onsets.length, i + 4); j++) {
      const dt = onsets[j] - onsets[i];
      if (dt < 0.25 || dt > 1.5) continue;
      let bpm = 60 / dt;
      while (bpm < 70) bpm *= 2;
      while (bpm > 175) bpm /= 2;
      const key = Math.round(bpm);
      bins.set(key, (bins.get(key) || 0) + 1);
    }
  }
  let bestBpm = null;
  let bestCount = 0;
  for (const [k, c] of bins.entries()) {
    if (c > bestCount) {
      bestCount = c;
      bestBpm = k;
    }
  }
  return bestBpm;
}

export function analyzeMultiBandBeats(
  samples,
  { sampleRate = 44100, fftSize = 2048, hopSize = 512, sensitivity = 0.5, minIntervalSec = 0.15 } = {}
) {
  if (!samples || samples.length < fftSize) {
    throw new Error("Audio sample buffer is too short for spectral analysis");
  }
  const fft = new FFT(fftSize);
  const win = hannWindow(fftSize);
  const input = new Array(fftSize);
  const out = fft.createComplexArray();

  const binHz = sampleRate / fftSize;
  const toBin = (hz) => Math.max(1, Math.min(fftSize / 2 - 1, Math.round(hz / binHz)));
  const ranges = {
    low: [toBin(20), toBin(250)],
    mid: [toBin(250), toBin(2500)],
    high: [toBin(2500), toBin(16000)],
    full: [toBin(20), toBin(16000)]
  };

  const numFrames = Math.floor((samples.length - fftSize) / hopSize) + 1;
  const flux = {
    low: new Float32Array(numFrames),
    mid: new Float32Array(numFrames),
    high: new Float32Array(numFrames),
    full: new Float32Array(numFrames)
  };
  const halfBins = fftSize / 2;
  const prevMag = new Float32Array(halfBins);
  const mag = new Float32Array(halfBins);

  for (let f = 0; f < numFrames; f++) {
    const start = f * hopSize;
    for (let i = 0; i < fftSize; i++) {
      input[i] = samples[start + i] * win[i];
    }
    fft.realTransform(out, input);

    for (let k = 0; k < halfBins; k++) {
      const re = out[2 * k];
      const im = out[2 * k + 1];
      mag[k] = Math.sqrt(re * re + im * im);
    }

    if (f > 0) {
      for (const bandName of Object.keys(ranges)) {
        const [b0, b1] = ranges[bandName];
        let bandFlux = 0;
        for (let k = b0; k <= b1; k++) {
          const diff = mag[k] - prevMag[k];
          if (diff > 0) bandFlux += diff;
        }
        flux[bandName][f] = bandFlux;
      }
    }
    prevMag.set(mag);
  }

  const hopSec = hopSize / sampleRate;
  const bands = {
    low: pickOnsetsFromFlux(flux.low, hopSec, { sensitivity, minIntervalSec }),
    mid: pickOnsetsFromFlux(flux.mid, hopSec, { sensitivity, minIntervalSec }),
    high: pickOnsetsFromFlux(flux.high, hopSec, { sensitivity, minIntervalSec }),
    full: pickOnsetsFromFlux(flux.full, hopSec, { sensitivity, minIntervalSec })
  };

  let bpm = null;
  let beats = [];
  try {
    const hop44 = Math.max(1, Math.round(0.01 * sampleRate));
    const mt = new MusicTempo(samples, { bufferSize: 2048, hopSize: hop44 });
    if (mt && Number.isFinite(Number(mt.tempo))) {
      bpm = Number(Number(mt.tempo).toFixed(2));
    }
    if (mt && Array.isArray(mt.beats)) {
      beats = mt.beats.map((t) => Number(Number(t).toFixed(4)));
    }
  } catch {
    bpm = estimateBpmFallback(bands.low.length >= 2 ? bands.low : bands.full);
    beats = bands.low.length >= 2 ? bands.low : bands.full;
  }

  /* On very short clips (< 5s) with sparse kicks, cross-check against dominant low IOI BPM */
  const ioiBpm = estimateBpmFallback(bands.low.length >= 3 ? bands.low : bands.full);
  if (!bpm) {
    bpm = ioiBpm;
  } else if (ioiBpm && samples.length / sampleRate < 5 && Math.abs(bpm - ioiBpm) > 15) {
    bpm = ioiBpm;
  }

  return {
    bpm,
    beats,
    duration: Number((samples.length / sampleRate).toFixed(3)),
    bands
  };
}

export function extractAudioEnvelope(
  samples,
  {
    sampleRate = 44100,
    fps = 30,
    stepFrames = 2,
    minValue = 0,
    maxValue = 100,
    band = "full",
    simplifyThreshold = 0
  } = {}
) {
  if (!samples || samples.length === 0) throw new Error("Empty audio samples");
  const dt = Math.max(1, Number(stepFrames) || 2) / Math.max(1, Number(fps) || 30);
  const winSamples = Math.max(64, Math.round(dt * sampleRate));
  const numSteps = Math.max(1, Math.floor(samples.length / winSamples));

  /* Simple band emphasis via 1-pole filter when requested */
  const rawLevels = new Float32Array(numSteps);
  let peak = 1e-9;
  let lp = 0;
  let prev = 0;
  const alpha = 0.08;

  for (let s = 0; s < numSteps; s++) {
    const start = s * winSamples;
    const end = Math.min(samples.length, start + winSamples);
    let sq = 0;
    for (let i = start; i < end; i++) {
      let x = samples[i];
      if (band === "low") {
        lp = lp + alpha * (x - lp);
        x = lp;
      } else if (band === "high") {
        const hp = x - prev;
        prev = x;
        x = hp;
      }
      sq += x * x;
    }
    const rms = Math.sqrt(sq / Math.max(1, end - start));
    rawLevels[s] = rms;
    if (rms > peak) peak = rms;
  }

  const isArrayTarget = Array.isArray(minValue) || Array.isArray(maxValue);
  const lerpVal = (norm) => {
    if (!isArrayTarget) {
      const a = Number(minValue) || 0;
      const b = Number(maxValue ?? 100);
      return Number((a + (b - a) * norm).toFixed(3));
    }
    const aArr = Array.isArray(minValue) ? minValue : [Number(minValue) || 0];
    const bArr = Array.isArray(maxValue) ? maxValue : [Number(maxValue) || 100];
    const dims = Math.max(aArr.length, bArr.length);
    const res = [];
    for (let d = 0; d < dims; d++) {
      const av = Number(aArr[d] ?? aArr[aArr.length - 1] ?? 0);
      const bv = Number(bArr[d] ?? bArr[bArr.length - 1] ?? 100);
      res.push(Number((av + (bv - av) * norm).toFixed(3)));
    }
    return res;
  };

  let keys = [];
  for (let s = 0; s < numSteps; s++) {
    const norm = Math.max(0, Math.min(1, rawLevels[s] / peak));
    keys.push({
      t: Number((s * dt).toFixed(4)),
      v: lerpVal(norm),
      _norm: norm
    });
  }

  if (simplifyThreshold > 0 && keys.length > 2) {
    const filtered = [keys[0]];
    for (let i = 1; i < keys.length - 1; i++) {
      const prevNorm = filtered[filtered.length - 1]._norm;
      if (Math.abs(keys[i]._norm - prevNorm) >= simplifyThreshold) {
        filtered.push(keys[i]);
      }
    }
    filtered.push(keys[keys.length - 1]);
    keys = filtered;
  }

  return {
    fps,
    stepFrames,
    band,
    peakRaw: Number(peak.toFixed(6)),
    keyCount: keys.length,
    keys: keys.map(({ t, v }) => ({ t, v }))
  };
}

function parseSrtTimeToSec(s) {
  const m = String(s || "").trim().match(/^(\d+):(\d{2}):(\d{2})[,.](\d{1,3})$/);
  if (!m) return 0;
  const h = Number(m[1]);
  const min = Number(m[2]);
  const sec = Number(m[3]);
  const ms = Number(m[4].padEnd(3, "0"));
  return Number((h * 3600 + min * 60 + sec + ms / 1000).toFixed(3));
}

export function parseSubtitles(content, format = "auto") {
  const clean = String(content || "").replace(/^\uFEFF/, "");
  if (!clean.trim()) throw new Error("Subtitle content is empty");

  let fmt = String(format || "auto").toLowerCase();
  if (fmt === "auto") {
    fmt = /-->/.test(clean) ? "srt" : "lrc";
  }

  if (fmt === "srt") {
    const parser = new SrtParser2();
    const parsed = parser.fromSrt(clean);
    const cues = parsed
      .map((item, idx) => ({
        index: Number(item.id || idx + 1),
        start: typeof item.startSeconds === "number" ? item.startSeconds : parseSrtTimeToSec(item.startTime),
        end: typeof item.endSeconds === "number" ? item.endSeconds : parseSrtTimeToSec(item.endTime),
        text: String(item.text || "").trim()
      }))
      .filter((c) => c.text.length > 0);
    return { format: "srt", count: cues.length, cues };
  }

  /* LRC parser with [offset:ms] & multi-timestamp support */
  const lines = clean.split(/\r?\n/);
  let offsetSec = 0;
  const rawCues = [];

  for (const line of lines) {
    const offMatch = line.match(/^\[offset:\s*([+-]?\d+)\s*\]$/i);
    if (offMatch) {
      offsetSec = Number(offMatch[1]) / 1000;
      continue;
    }
    const tagRe = /\[(\d{1,3}):(\d{1,2}(?:[.:]\d{1,3})?)\]/g;
    const matches = [...line.matchAll(tagRe)];
    if (matches.length === 0) continue;
    const text = line.replace(tagRe, "").trim();
    for (const m of matches) {
      const mins = Number(m[1]);
      const secs = Number(m[2].replace(":", "."));
      const t = Math.max(0, Number((mins * 60 + secs + offsetSec).toFixed(3)));
      rawCues.push({ start: t, text });
    }
  }

  rawCues.sort((a, b) => a.start - b.start);
  const cues = [];
  for (let i = 0; i < rawCues.length; i++) {
    const cur = rawCues[i];
    if (!cur.text) continue; /* Empty [mm:ss.xx] line acts only as end marker for previous cue */
    const nextStart = i + 1 < rawCues.length ? rawCues[i + 1].start : cur.start + 4.0;
    const end = Number(Math.max(cur.start + 0.2, Math.min(cur.start + 8.0, nextStart)).toFixed(3));
    cues.push({
      index: cues.length + 1,
      start: cur.start,
      end,
      text: cur.text
    });
  }

  return { format: "lrc", count: cues.length, cues };
}
