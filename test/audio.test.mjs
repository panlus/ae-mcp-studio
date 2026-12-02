import "./support/isolation.mjs";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import {
  analyzeMultiBandBeats,
  decodeAudioToMonoFloat32,
  extractAudioEnvelope,
  parseSubtitles
} from "../server/services/audio.mjs";

function writePcmWav(filePath, samples, sampleRate = 44100) {
  const numSamples = samples.length;
  const dataSize = numSamples * 2;
  const buf = Buffer.alloc(44 + dataSize);
  buf.write("RIFF", 0);
  buf.writeUInt32LE(36 + dataSize, 4);
  buf.write("WAVE", 8);
  buf.write("fmt ", 12);
  buf.writeUInt32LE(16, 16);
  buf.writeUInt16LE(1, 20); /* PCM */
  buf.writeUInt16LE(1, 22); /* mono */
  buf.writeUInt32LE(sampleRate, 24);
  buf.writeUInt32LE(sampleRate * 2, 28);
  buf.writeUInt16LE(2, 32);
  buf.writeUInt16LE(16, 34);
  buf.write("data", 36);
  buf.writeUInt32LE(dataSize, 40);
  for (let i = 0; i < numSamples; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    buf.writeInt16LE(Math.round(clamped * 32767), 44 + i * 2);
  }
  fs.writeFileSync(filePath, buf);
}

function pulseFixture() {
  const sr = 44100;
  const dur = 3.0;
  const n = Math.floor(sr * dur);
  const samples = new Float32Array(n);

  /* Low kicks every 0.5s (120 BPM) at 0.5, 1.0, 1.5, 2.0, 2.5s */
  for (const beatT of [0.5, 1.0, 1.5, 2.0, 2.5]) {
    const start = Math.floor(beatT * sr);
    for (let k = 0; k < Math.floor(0.12 * sr) && start + k < n; k++) {
      const t = k / sr;
      samples[start + k] += Math.sin(2 * Math.PI * 80 * t) * Math.exp(-t * 22) * 0.9;
    }
  }
  /* High-frequency hi-hats at 0.75, 1.75, 2.75s */
  for (const hatT of [0.75, 1.75, 2.75]) {
    const start = Math.floor(hatT * sr);
    for (let k = 0; k < Math.floor(0.05 * sr) && start + k < n; k++) {
      const t = k / sr;
      samples[start + k] += Math.sin(2 * Math.PI * 6500 * t) * Math.exp(-t * 45) * 0.6;
    }
  }

  return { samples, sr };
}

test("audio service analyzes known synthetic beats and envelope", () => {
  const { samples, sr } = pulseFixture();
  const beatsRes = analyzeMultiBandBeats(samples, { sampleRate: sr, sensitivity: 0.6 });
  assert.ok(beatsRes.bands.low.length >= 4, `Expected >=4 low peaks, got ${beatsRes.bands.low}`);
  assert.ok(beatsRes.bands.high.length >= 2, `Expected >=2 high peaks, got ${beatsRes.bands.high}`);
  assert.ok(beatsRes.bpm >= 110 && beatsRes.bpm <= 130, `Expected BPM near 120, got ${beatsRes.bpm}`);

  const env = extractAudioEnvelope(samples, {
    sampleRate: sr,
    fps: 30,
    stepFrames: 3,
    minValue: 100,
    maxValue: 120
  });
  assert.ok(env.keyCount >= 25);
  assert.ok(env.keys.every((k) => k.v >= 100 && k.v <= 120));

  // Real decoding is an explicit integration layer; never auto-discover a binary here.
  for (const expected of [0.5, 1, 1.5, 2, 2.5]) {
    assert.ok(beatsRes.bands.low.some(t => Math.abs(t - expected) < 0.1), `Missing low pulse at ${expected}`);
  }
  const silence = analyzeMultiBandBeats(new Float32Array(sr * 3), { sampleRate: sr, sensitivity: 0.6 });
  assert.equal(silence.bands.low.length, 0, "Silence must not produce low-band peaks");
});

test("FFmpeg WAV decode integration", { skip: "WP-00: no explicit isolated FFmpeg runner/binary; no discovery or external process executed" }, async () => {
  // Retains the historical decode assertions as a reviewable opt-in recipe.
  // Requires a separately authorized runner; this test never reads an environment path.
  const ffmpegPath = null;
  const { samples, sr } = pulseFixture();
  if (!ffmpegPath) throw new Error("Supply a verified runner and synthetic pulse fixture before enabling");
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ae-studio-aud-test-"));
    try {
      const wavPath = path.join(tmpDir, "beat120.wav");
      writePcmWav(wavPath, samples, sr);
      const decoded = await decodeAudioToMonoFloat32(wavPath, { ffmpegPath, sampleRate: sr });
      assert.ok(decoded.samples.length > sr * 2.5);
      const res2 = analyzeMultiBandBeats(decoded.samples, { sampleRate: sr, sensitivity: 0.6 });
      assert.ok(res2.bands.low.length >= 4);
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
});

test("subtitle parser handles SRT and LRC (multi-tag & offset) accurately", () => {
  const srt = `1
00:00:01,000 --> 00:00:03,250
AE MCP Studio

2
00:00:04,500 --> 00:00:06,000
Line One
Line Two
`;
  const srtParsed = parseSubtitles(srt, "auto");
  assert.equal(srtParsed.format, "srt");
  assert.equal(srtParsed.count, 2);
  assert.equal(srtParsed.cues[0].start, 1);
  assert.equal(srtParsed.cues[0].end, 3.25);
  assert.equal(srtParsed.cues[0].text, "AE MCP Studio");

  const lrc = `[offset:+500]
[00:01.00][00:08.00]Chorus Hook
[00:03.50]
[00:05.00]Bridge Line
`;
  const lrcParsed = parseSubtitles(lrc, "lrc");
  assert.equal(lrcParsed.format, "lrc");
  assert.equal(lrcParsed.count, 3);
  assert.equal(lrcParsed.cues[0].start, 1.5);
  assert.equal(lrcParsed.cues[0].end, 4.0);
  assert.equal(lrcParsed.cues[2].start, 8.5);
});
