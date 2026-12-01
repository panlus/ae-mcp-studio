import * as win from "./win.mjs";
import * as mac from "./mac.mjs";

const fallback = {
  platform: process.platform,
  async detectAeDialogs() {
    return { supported: false, dialogs: [], note: `Unsupported platform: ${process.platform}` };
  },
  async dismissWhitelistedDialog() {
    return { dismissed: false, reason: `Unsupported platform: ${process.platform}` };
  },
  async findAerender() {
    return null;
  },
  async findFfmpeg() {
    return null;
  },
  async getClipboardImagePath() {
    return { hasImage: false, path: null, note: `Unsupported platform: ${process.platform}` };
  },
  async findAePresetDirs() {
    return [];
  },
  async findDefaultAssetRoots() {
    return [];
  }
};

const impl = process.platform === "win32" ? win : process.platform === "darwin" ? mac : fallback;

export const detectAeDialogs = impl.detectAeDialogs;
export const dismissWhitelistedDialog = impl.dismissWhitelistedDialog;
export const findAerender = impl.findAerender;
export const findFfmpeg = impl.findFfmpeg;
export const getClipboardImagePath = impl.getClipboardImagePath;
export const findAePresetDirs = impl.findAePresetDirs;
export const findDefaultAssetRoots = impl.findDefaultAssetRoots;
export default impl;
