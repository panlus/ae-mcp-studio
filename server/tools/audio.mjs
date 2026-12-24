import fs from "node:fs";
import { z } from "zod";
import { findFfmpeg } from "../../platform/index.mjs";
import {
  analyzeMultiBandBeats,
  decodeAudioToMonoFloat32,
  extractAudioEnvelope,
  parseSubtitles
} from "../services/audio.mjs";
import { wrapHandler } from "./util.mjs";

const ref = z.union([z.string(), z.number()]);

async function resolveAudioInput(bridge, args) {
  let audioPath = args.audioPath;
  let layerOffset = args.timeOffset;

  if (!audioPath) {
    const res = await bridge.callOp("audio_layer_sources", { comp: args.comp });
    const list = res?.layers || [];
    let picked = null;
    if (args.layer !== undefined) {
      const want = String(args.layer);
      picked = list.find(
        (l) => `@id:${l.id}` === want || String(l.index) === want || l.name === want
      );
    } else {
      picked = list.find((l) => l.sourcePath) || list[0];
    }
    if (!picked || !picked.sourcePath) {
      throw new Error(
        "No audio layer with a readable file source found in composition; provide 'audioPath' explicitly."
      );
    }
    audioPath = picked.sourcePath;
    if (layerOffset === undefined) layerOffset = picked.startTime || 0;
  }

  return { audioPath, timeOffset: Number(layerOffset || 0) };
}

export function registerAudioTool(server, bridge) {
  server.registerTool(
    "ae_audio",
    {
      description:
        "Audio rhythm & subtitle automation powered by ffmpeg + FFT + SRT/LRC parsing. Actions: list_audio_layers, analyze_beats (multi-band low/mid/high onset & BPM detection + optional marker placement), envelope_keyframes (sparse audio energy keyframes to Slider Control or target property), import_subtitles (.srt / .lrc to Hold-keyframed Text Layer, split layers, or markers).",
      inputSchema: {
        action: z.enum(["list_audio_layers", "analyze_beats", "envelope_keyframes", "import_subtitles"]),
        comp: ref.optional().describe("Comp name or '@id:N' (defaults to active comp)."),
        layer: ref.optional().describe("Target audio/marker/control layer."),
        audioPath: z.string().optional().describe("Audio/video file path (auto-resolved from comp audio layer if omitted)."),
        startTime: z.number().min(0).optional().describe("Decode slice start time in seconds within audio file."),
        duration: z.number().positive().optional().describe("Decode slice duration in seconds."),
        timeOffset: z.number().optional().describe("Timeline start offset in seconds (auto-aligned to audio layer startTime when resolved from comp)."),
        band: z.enum(["all", "low", "mid", "high", "full"]).optional().describe("Frequency band focus: low(20-250Hz), mid(250-2500Hz), high(2.5-16kHz), full, or all."),
        sensitivity: z.number().min(0.05).max(0.99).optional().describe("Onset threshold sensitivity (default 0.5)."),
        minIntervalSec: z.number().positive().optional().describe("Minimum seconds between detected beats in same band (default 0.15)."),
        applyMarkers: z.boolean().optional().describe("Write detected beats directly to comp/layer markers (default false)."),
        clearExisting: z.boolean().optional().describe("For animated envelope targets choose true to replace or false to merge. With markers, true clears existing markers."),
        fps: z.number().positive().optional().describe("Comp fps fallback for envelope_keyframes (auto-queried if omitted)."),
        stepFrames: z.number().int().min(1).max(30).optional().describe("Frame stride for envelope keyframes (default 2)."),
        minValue: z.union([z.number(), z.array(z.number())]).optional().describe("Minimum mapped output value (default 0)."),
        maxValue: z.union([z.number(), z.array(z.number())]).optional().describe("Maximum mapped output value (default 100)."),
        simplifyThreshold: z.number().min(0).max(0.5).optional().describe("Skip near-flat intermediate samples within normalized delta."),
        controllerName: z.string().optional().describe("Controller null layer name when applying envelope sliders (default CTRL_Audio_Envelope)."),
        property: ref.optional().describe("Optional direct property on 'layer' instead of creating Slider Control."),
        applyToComp: z.boolean().optional().describe("Apply generated envelope keyframes to AE comp (default true)."),
        filePath: z.string().optional().describe("Path to .srt or .lrc subtitle file."),
        content: z.string().optional().describe("Inline .srt or .lrc subtitle text."),
        format: z.enum(["auto", "srt", "lrc"]).optional(),
        subtitleMode: z.enum(["text_layer", "separate_layers", "markers"]).optional().describe("How subtitles are imported (default 'text_layer')."),
        layerName: z.string().optional(),
        font: z.string().optional(),
        fontSize: z.number().positive().optional(),
        fillColor: z.array(z.number()).optional(),
        position: z.array(z.number()).optional(),
        justification: z.enum(["left", "center", "right"]).optional(),
        label: z.number().int().min(0).max(16).optional()
      }
    },
    wrapHandler(async (args) => {
      if (args.action === "list_audio_layers") {
        return await bridge.callOp("audio_layer_sources", { comp: args.comp });
      }

      if (args.action === "analyze_beats") {
        const ffmpegPath = await findFfmpeg();
        const { audioPath, timeOffset } = await resolveAudioInput(bridge, args);
        const decoded = await decodeAudioToMonoFloat32(audioPath, {
          ffmpegPath,
          startTime: args.startTime,
          duration: args.duration
        });
        const analysis = analyzeMultiBandBeats(decoded.samples, {
          sampleRate: decoded.sampleRate,
          sensitivity: args.sensitivity ?? 0.5,
          minIntervalSec: args.minIntervalSec ?? 0.15
        });

        let applied = null;
        if (args.applyMarkers) {
          const bandChoice = args.band || "low";
          const markers = [];
          const pushBand = (arr, prefix, labelColor) => {
            for (let i = 0; i < arr.length; i++) {
              markers.push({
                time: Number((arr[i] + timeOffset).toFixed(4)),
                comment: `${prefix}_${i + 1}`,
                label: labelColor
              });
            }
          };
          if (bandChoice === "all") {
            pushBand(analysis.bands.low, "LOW", 1);
            pushBand(analysis.bands.mid, "MID", 2);
            pushBand(analysis.bands.high, "HIGH", 14);
          } else if (bandChoice === "full") {
            pushBand(analysis.beats.length ? analysis.beats : analysis.bands.full, "BEAT", 9);
          } else {
            const lbl = bandChoice === "low" ? 1 : bandChoice === "mid" ? 2 : 14;
            pushBand(analysis.bands[bandChoice] || [], bandChoice.toUpperCase(), lbl);
          }
          if (markers.length > 0) {
            applied = await bridge.callOp("marker_batch_add", {
              comp: args.comp,
              layer: args.layer,
              markers,
              clearExisting: !!args.clearExisting
            });
          }
        }

        return {
          audioPath,
          timeOffset,
          ...analysis,
          appliedMarkers: applied
        };
      }

      if (args.action === "envelope_keyframes") {
        if (args.applyToComp !== false && args.property == null &&
            (Array.isArray(args.minValue) || Array.isArray(args.maxValue))) {
          throw new Error("Slider Control takes scalar minValue and maxValue. For vectors, specify a matching target property.");
        }
        const ffmpegPath = await findFfmpeg();
        const { audioPath, timeOffset } = await resolveAudioInput(bridge, args);
        const decoded = await decodeAudioToMonoFloat32(audioPath, {
          ffmpegPath,
          startTime: args.startTime,
          duration: args.duration
        });
        let fps = args.fps;
        if (!fps && args.applyToComp !== false) {
          try {
            const cInfo = await bridge.callOp("comp_time_get", { comp: args.comp });
            fps = cInfo?.frameRate;
          } catch {
            // fallback 30
          }
        }
        const env = extractAudioEnvelope(decoded.samples, {
          sampleRate: decoded.sampleRate,
          fps: fps || 30,
          stepFrames: args.stepFrames || 2,
          minValue: args.minValue ?? 0,
          maxValue: args.maxValue ?? 100,
          band: args.band && args.band !== "all" ? args.band : "full",
          simplifyThreshold: args.simplifyThreshold || 0
        });

        const shiftedKeys = env.keys.map((k) => ({
          t: Number((k.t + timeOffset).toFixed(4)),
          v: k.v
        }));

        let applied = null;
        if (args.applyToComp !== false) {
          applied = await bridge.callOp("audio_apply_envelope", {
            comp: args.comp,
            layer: args.layer,
            controllerName: args.controllerName || "CTRL_Audio_Envelope",
            clearExisting: args.clearExisting,
            channels: [
              {
                name: `Audio_${env.band}`,
                property: args.property,
                keys: shiftedKeys
              }
            ]
          });
        }

        return {
          audioPath,
          timeOffset,
          fps: env.fps,
          stepFrames: env.stepFrames,
          band: env.band,
          peakRaw: env.peakRaw,
          keyCount: shiftedKeys.length,
          applied
        };
      }

      if (args.action === "import_subtitles") {
        let rawText = args.content;
        if (!rawText && args.filePath) {
          rawText = fs.readFileSync(args.filePath, "utf8");
        }
        if (!rawText) {
          throw new Error("import_subtitles requires 'filePath' or 'content'");
        }
        const parsed = parseSubtitles(rawText, args.format || "auto");
        const imported = await bridge.callOp("audio_import_subtitles", {
          comp: args.comp,
          cues: parsed.cues,
          mode: args.subtitleMode || "text_layer",
          layerName: args.layerName,
          font: args.font,
          fontSize: args.fontSize,
          fillColor: args.fillColor,
          position: args.position,
          justification: args.justification,
          timeOffset: args.timeOffset || 0,
          label: args.label
        });
        return {
          format: parsed.format,
          cueCount: parsed.count,
          imported
        };
      }

      throw new Error(`Unsupported ae_audio action: ${args.action}`);
    })
  );
}
