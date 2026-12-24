import { execFile } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export function windowsPowerShellPath() {
  return path.join(process.env.SystemRoot || "C:\\Windows", "System32", "WindowsPowerShell", "v1.0", "powershell.exe");
}

function runEncodedPs(script, timeout = 10000, { sta = false } = {}) {
  const encoded = Buffer.from(script, "utf16le").toString("base64");
  const args = [];
  if (sta) args.push("-STA");
  args.push("-NoProfile", "-NonInteractive", "-EncodedCommand", encoded);
  return execFileAsync(
    windowsPowerShellPath(),
    args,
    { timeout, windowsHide: true, maxBuffer: 1024 * 1024 }
  );
}

const LOADER_PS = `
$ErrorActionPreference = 'SilentlyContinue'
$ProgressPreference = 'SilentlyContinue'
$dll = Join-Path $env:TEMP 'ae-studio-winprobe-v1.dll'
if (-not ('AeWinProbe' -as [type])) {
  if (Test-Path $dll) {
    try { Add-Type -Path $dll -ErrorAction Stop } catch {}
  }
  if (-not ('AeWinProbe' -as [type])) {
    $cs = @'
using System;
using System.Text;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public class AeDialogInfo {
  public string handle;
  public string className;
  public string title;
  public string text;
  public string[] buttons;
}

public static class AeWinProbe {
  private delegate bool EnumProc(IntPtr hWnd, IntPtr lParam);

  [DllImport("user32.dll")] private static extern bool EnumWindows(EnumProc lpEnumFunc, IntPtr lParam);
  [DllImport("user32.dll")] private static extern bool EnumChildWindows(IntPtr hWndParent, EnumProc lpEnumFunc, IntPtr lParam);
  [DllImport("user32.dll")] private static extern bool IsWindowVisible(IntPtr hWnd);
  [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowText(IntPtr hWnd, StringBuilder lpString, int nMaxCount);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetClassName(IntPtr hWnd, StringBuilder lpClassName, int nMaxCount);
  [DllImport("user32.dll")] private static extern IntPtr SendMessage(IntPtr hWnd, uint Msg, IntPtr wParam, IntPtr lParam);

  private const uint BM_CLICK = 0x00F5;

  private static string ReadText(IntPtr h) {
    var sb = new StringBuilder(1024);
    GetWindowText(h, sb, sb.Capacity);
    return sb.ToString().Trim();
  }

  private static string ReadClass(IntPtr h) {
    var sb = new StringBuilder(256);
    GetClassName(h, sb, sb.Capacity);
    return sb.ToString().Trim();
  }

  private static bool IsIgnoredClass(string cls) {
    if (string.IsNullOrEmpty(cls)) return false;
    return cls.IndexOf("DroverLord", StringComparison.OrdinalIgnoreCase) >= 0
      || cls.IndexOf("IME", StringComparison.OrdinalIgnoreCase) >= 0
      || cls.IndexOf("MSCTFIME", StringComparison.OrdinalIgnoreCase) >= 0
      || cls.IndexOf("tooltips_class32", StringComparison.OrdinalIgnoreCase) >= 0;
  }

  public static AeDialogInfo[] Probe(uint[] pids, long[] mainHandles) {
    var pidSet = new HashSet<uint>(pids ?? new uint[0]);
    var mainSet = new HashSet<long>(mainHandles ?? new long[0]);
    var found = new List<AeDialogInfo>();

    EnumWindows(delegate(IntPtr hWnd, IntPtr lParam) {
      if (!IsWindowVisible(hWnd)) return true;
      uint wpid = 0;
      GetWindowThreadProcessId(hWnd, out wpid);
      if (!pidSet.Contains(wpid)) return true;
      if (mainSet.Contains(hWnd.ToInt64())) return true;

      string cls = ReadClass(hWnd);
      string title = ReadText(hWnd);
      var texts = new List<string>();
      var buttons = new List<string>();

      EnumChildWindows(hWnd, delegate(IntPtr ch, IntPtr cp) {
        if (!IsWindowVisible(ch)) return true;
        string cCls = ReadClass(ch);
        string cTxt = ReadText(ch);
        if (string.IsNullOrEmpty(cTxt)) return true;
        if (cCls.IndexOf("Button", StringComparison.OrdinalIgnoreCase) >= 0) {
          if (!buttons.Contains(cTxt)) buttons.Add(cTxt);
        } else if (
          cCls.IndexOf("Static", StringComparison.OrdinalIgnoreCase) >= 0 ||
          cCls.IndexOf("Edit", StringComparison.OrdinalIgnoreCase) >= 0 ||
          cCls.IndexOf("RichEdit", StringComparison.OrdinalIgnoreCase) >= 0
        ) {
          if (!texts.Contains(cTxt)) texts.Add(cTxt);
        }
        return true;
      }, IntPtr.Zero);

      if (cls == "#32770" || buttons.Count > 0 || (!string.IsNullOrEmpty(title) && !IsIgnoredClass(cls))) {
        found.Add(new AeDialogInfo {
          handle = "0x" + hWnd.ToInt64().ToString("X"),
          className = cls,
          title = title,
          text = string.Join("\\n", texts.ToArray()),
          buttons = buttons.ToArray()
        });
      }
      return true;
    }, IntPtr.Zero);

    return found.ToArray();
  }

  public static string ClickButton(long hWndLong, string preferredLabel) {
    IntPtr target = new IntPtr(hWndLong);
    if (!IsWindowVisible(target)) return "not_visible";
    string clicked = null;
    string pref = (preferredLabel ?? "OK").Replace("&", "");

    EnumChildWindows(target, delegate(IntPtr ch, IntPtr cp) {
      if (!IsWindowVisible(ch)) return true;
      string cCls = ReadClass(ch);
      if (cCls.IndexOf("Button", StringComparison.OrdinalIgnoreCase) < 0) return true;
      string clean = ReadText(ch).Replace("&", "");
      if (
        string.Equals(clean, pref, StringComparison.OrdinalIgnoreCase) ||
        string.Equals(clean, "OK", StringComparison.OrdinalIgnoreCase) ||
        clean == "确定" ||
        string.Equals(clean, "Continue", StringComparison.OrdinalIgnoreCase) ||
        clean == "继续" ||
        string.Equals(clean, "Yes", StringComparison.OrdinalIgnoreCase) ||
        clean == "是"
      ) {
        SendMessage(ch, BM_CLICK, IntPtr.Zero, IntPtr.Zero);
        clicked = clean;
        return false;
      }
      return true;
    }, IntPtr.Zero);

    return clicked != null ? ("clicked:" + clicked) : "not_found";
  }
}
'@
    $tmpDll = Join-Path $env:TEMP ("ae-studio-winprobe-" + $PID + ".dll")
    try {
      Add-Type -TypeDefinition $cs -OutputAssembly $tmpDll -ErrorAction Stop
      Move-Item -Path $tmpDll -Destination $dll -Force -ErrorAction SilentlyContinue
      Add-Type -Path $dll -ErrorAction Stop
    } catch {
      if (Test-Path $dll) {
        try { Add-Type -Path $dll -ErrorAction Stop } catch { Add-Type -TypeDefinition $cs -ErrorAction Stop }
      } else {
        Add-Type -TypeDefinition $cs -ErrorAction Stop
      }
    } finally {
      if (Test-Path $tmpDll) { Remove-Item $tmpDll -Force -ErrorAction SilentlyContinue }
    }
  }
}
`;

const DETECT_PS = LOADER_PS + `
$procs = Get-Process -Name 'AfterFX' -ErrorAction SilentlyContinue
if (-not $procs) {
  Write-Output '{"supported":true,"running":false,"dialogs":[]}'
  exit 0
}
[uint32[]]$pids = @($procs | ForEach-Object { [uint32]$_.Id })
[int64[]]$mains = @($procs | Where-Object { $_.MainWindowHandle -ne [IntPtr]::Zero } | ForEach-Object { $_.MainWindowHandle.ToInt64() })
$dialogs = @([AeWinProbe]::Probe($pids, $mains))
@{
  supported = $true
  running = $true
  processCount = @($procs).Count
  dialogs = $dialogs
} | ConvertTo-Json -Depth 4 -Compress
`;

export async function detectAeDialogs() {
  try {
    const { stdout } = await runEncodedPs(DETECT_PS, 10000);
    const trimmed = String(stdout || "").trim();
    if (!trimmed) throw new Error("Empty AE process probe response");
    const parsed = JSON.parse(trimmed);
    const dialogs = Array.isArray(parsed.dialogs) ? parsed.dialogs : parsed.dialogs ? [parsed.dialogs] : [];
    return {
      supported: true,
      running: typeof parsed.running === "boolean" ? parsed.running : null,
      processCount: parsed.processCount,
      dialogs
    };
  } catch (err) {
    return {
      supported: true,
      running: null,
      dialogs: [],
      error: err?.message || String(err)
    };
  }
}

export async function dismissWhitelistedDialog(handleHex, buttonText = "OK") {
  if (!handleHex) return { dismissed: false, reason: "Missing dialog handle" };
  const safeHandle = String(handleHex);
  if (!/^0x[\da-f]+$/i.test(safeHandle)) return { dismissed: false, reason: "Invalid dialog handle" };
  const safeBtn = String(buttonText || "OK").replace(/'/g, "''");
  const script = LOADER_PS + `
$ae = @(Get-Process -Name 'AfterFX' -ErrorAction SilentlyContinue)
if ($ae.Count -ne 1) {
  Write-Output '{"dismissed":false,"reason":"Cannot isolate one After Effects instance"}'
  exit 0
}
$match = @([AeWinProbe]::Probe([uint32[]]@($ae[0].Id), [int64[]]@($ae[0].MainWindowHandle.ToInt64())) | Where-Object { $_.handle -eq '${safeHandle}' })
if ($match.Count -ne 1) {
  Write-Output '{"dismissed":false,"reason":"Dialog no longer belongs to this instance"}'
  exit 0
}
$hLong = [Convert]::ToInt64('${safeHandle}', 16)
$res = [AeWinProbe]::ClickButton($hLong, '${safeBtn}')
if ($res -like 'clicked:*') {
  @{ dismissed = $true; button = $res.Substring(8) } | ConvertTo-Json -Compress
} else {
  @{ dismissed = $false; reason = $res } | ConvertTo-Json -Compress
}
`;
  try {
    const { stdout } = await runEncodedPs(script, 10000);
    return JSON.parse(String(stdout || '{"dismissed":false}').trim());
  } catch (err) {
    return { dismissed: false, reason: err?.message || String(err) };
  }
}

export async function findAerender() {
  const adobeRoot = "C:\\Program Files\\Adobe";
  try {
    if (!fs.existsSync(adobeRoot)) return null;
    const dirs = fs.readdirSync(adobeRoot, { withFileTypes: true })
      .filter((d) => d.isDirectory() && /^Adobe After Effects/i.test(d.name))
      .map((d) => path.join(adobeRoot, d.name, "Support Files", "aerender.exe"))
      .filter((p) => fs.existsSync(p))
      .sort()
      .reverse();
    return dirs[0] || null;
  } catch {
    return null;
  }
}

export async function findFfmpeg() {
  try {
    const { stdout } = await execFileAsync("where.exe", ["ffmpeg"], { timeout: 3000, windowsHide: true });
    const first = String(stdout || "").split(/\r?\n/).map((s) => s.trim()).find(Boolean);
    if (first && fs.existsSync(first)) return first;
  } catch {
    // Fallback to common install locations when PATH is stripped
  }

  const fallbacks = [
    path.join(process.env.LOCALAPPDATA || "", "Microsoft", "WinGet", "Links", "ffmpeg.exe"),
    "C:\\ffmpeg\\bin\\ffmpeg.exe",
    "C:\\Program Files\\ffmpeg\\bin\\ffmpeg.exe"
  ];
  for (const p of fallbacks) {
    if (p && fs.existsSync(p)) return p;
  }
  return null;
}

export async function getClipboardImagePath(outPath) {
  const dest =
    outPath ||
    path.join(os.tmpdir(), "ae-mcp-studio-visuals", `clipboard_${Date.now()}.png`);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  const safeDest = dest.replace(/'/g, "''");

  const ps = `
$ErrorActionPreference = 'Stop'
$ProgressPreference = 'SilentlyContinue'
Add-Type -AssemblyName System.Windows.Forms
Add-Type -AssemblyName System.Drawing
$dest = '${safeDest}'
if ([System.Windows.Forms.Clipboard]::ContainsImage()) {
  $img = [System.Windows.Forms.Clipboard]::GetImage()
  try {
    $img.Save($dest, [System.Drawing.Imaging.ImageFormat]::Png)
    @{
      hasImage = $true
      path = $dest
      width = $img.Width
      height = $img.Height
      source = 'clipboard_image'
    } | ConvertTo-Json -Compress
  } finally {
    $img.Dispose()
  }
} elseif ([System.Windows.Forms.Clipboard]::ContainsFileDropList()) {
  $files = [System.Windows.Forms.Clipboard]::GetFileDropList()
  $match = $null
  foreach ($f in $files) {
    if ($f -match '\\.(png|jpe?g|webp|bmp|tiff?)$') {
      $match = $f
      break
    }
  }
  if ($match -and (Test-Path $match)) {
    @{
      hasImage = $true
      path = $match
      source = 'clipboard_file'
    } | ConvertTo-Json -Compress
  } else {
    @{ hasImage = $false; path = $null } | ConvertTo-Json -Compress
  }
} else {
  @{ hasImage = $false; path = $null } | ConvertTo-Json -Compress
}
`;
  try {
    const { stdout } = await runEncodedPs(ps, 8000, { sta: true });
    const trimmed = String(stdout || "").trim();
    if (!trimmed) return { hasImage: false, path: null };
    return JSON.parse(trimmed);
  } catch (err) {
    return { hasImage: false, path: null, error: err?.message || String(err) };
  }
}

export async function findAePresetDirs() {
  const dirs = [];
  const docsAdobe = path.join(os.homedir(), "Documents", "Adobe");
  try {
    if (fs.existsSync(docsAdobe)) {
      const aeUserDirs = fs
        .readdirSync(docsAdobe, { withFileTypes: true })
        .filter((d) => d.isDirectory() && /^After Effects/i.test(d.name))
        .map((d) => ({
          name: d.name,
          path: path.join(docsAdobe, d.name, "User Presets")
        }))
        .filter((x) => fs.existsSync(x.path))
        .sort((a, b) => b.name.localeCompare(a.name));
      for (const u of aeUserDirs) {
        dirs.push({ source: "user", label: `${u.name} User Presets`, path: u.path });
      }
    }
  } catch {
    // ignore
  }

  const adobeProg = "C:\\Program Files\\Adobe";
  try {
    if (fs.existsSync(adobeProg)) {
      const aeBuiltinDirs = fs
        .readdirSync(adobeProg, { withFileTypes: true })
        .filter((d) => d.isDirectory() && /^Adobe After Effects/i.test(d.name))
        .map((d) => ({
          name: d.name,
          path: path.join(adobeProg, d.name, "Support Files", "Presets")
        }))
        .filter((x) => fs.existsSync(x.path))
        .sort((a, b) => b.name.localeCompare(a.name));
      if (aeBuiltinDirs[0]) {
        dirs.push({
          source: "builtin",
          label: `${aeBuiltinDirs[0].name} Built-in Presets`,
          path: aeBuiltinDirs[0].path
        });
      }
    }
  } catch {
    // ignore
  }
  return dirs;
}

export async function findDefaultAssetRoots() {
  const docs = path.join(os.homedir(), "Documents");
  const candidates = [
    { label: "Motion Bro", path: path.join(docs, "Motion Bro") },
    { label: "Aeviewer Packs", path: path.join(docs, "Aeviewer Packs") },
    { label: "AtomX", path: path.join(docs, "AtomX") },
    { label: "Motiontill", path: path.join(docs, "Motiontill Liveview") }
  ];
  return candidates.filter((c) => fs.existsSync(c.path));
}
