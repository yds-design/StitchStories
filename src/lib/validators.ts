import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { QUALITY_CRF, type AppSettings } from "./appSettings";
import { probeDurationSeconds } from "./project";

export const ALLOWED_EXTENSIONS = {
  video: [".mp4", ".mov", ".webm", ".mkv", ".m4v"],
  audio: [".m4a", ".mp3", ".wav", ".aac", ".ogg", ".flac"],
  image: [".png", ".jpg", ".jpeg", ".webp"],
  csv: [".csv"],
  markdown: [".md"],
} as const;

export type AssetKind = "video" | "voice" | "music" | "image" | "csv" | "markdown" | "unknown";

export function detectAssetKind(fileName: string): AssetKind {
  const lower = path.basename(fileName).toLowerCase();
  const ext = path.extname(lower);
  if ((ALLOWED_EXTENSIONS.csv as readonly string[]).includes(ext)) return "csv";
  if ((ALLOWED_EXTENSIONS.markdown as readonly string[]).includes(ext)) return "markdown";
  if ((ALLOWED_EXTENSIONS.image as readonly string[]).includes(ext)) return "image";
  if ((ALLOWED_EXTENSIONS.video as readonly string[]).includes(ext)) return "video";
  if ((ALLOWED_EXTENSIONS.audio as readonly string[]).includes(ext)) {
    return lower.startsWith("music") ? "music" : "voice";
  }
  return "unknown";
}

export function getMaxSizeMBForKind(kind: AssetKind, settings: AppSettings): number {
  switch (kind) {
    case "video":
      return settings.maxClipSizeMB;
    case "voice":
      return settings.maxVoiceSizeMB;
    case "music":
      return settings.maxMusicSizeMB;
    case "image":
      return settings.maxImageSizeMB;
    case "csv":
    case "markdown":
      return settings.maxCsvSizeMB;
    default:
      return 0;
  }
}

export interface FileValidationResult {
  ok: boolean;
  kind: AssetKind;
  sizeMB: number;
  maxAllowedMB: number;
  durationSec?: number;
  error?: string;
  warnings: string[];
}

export async function validateUploadedFile(
  filePath: string,
  originalName: string,
  settings: AppSettings
): Promise<FileValidationResult> {
  const kind = detectAssetKind(originalName);
  const warnings: string[] = [];

  if (kind === "unknown") {
    return {
      ok: false,
      kind,
      sizeMB: 0,
      maxAllowedMB: 0,
      error: `Unsupported file type for "${originalName}". Allowed: video, audio, image, .csv, or .md.`,
      warnings,
    };
  }

  const stat = await fsp.stat(/*turbopackIgnore: true*/ filePath);
  const sizeMB = Number((stat.size / (1024 * 1024)).toFixed(2));
  const maxAllowedMB = getMaxSizeMBForKind(kind, settings);

  if (stat.size <= 0) {
    return {
      ok: false,
      kind,
      sizeMB,
      maxAllowedMB,
      error: `"${originalName}" is empty (0 bytes).`,
      warnings,
    };
  }

  if (sizeMB > maxAllowedMB) {
    return {
      ok: false,
      kind,
      sizeMB,
      maxAllowedMB,
      error: `"${originalName}" is ${sizeMB} MB, exceeding limit of ${maxAllowedMB} MB for ${kind} files (adjustable in Settings).`,
      warnings,
    };
  }

  if (kind === "video" || kind === "voice" || kind === "music") {
    try {
      const dur = await probeDurationSeconds(filePath);
      if (kind === "video") {
        if (dur < settings.minClipDurationSec) {
          warnings.push(
            `"${originalName}" is ${dur.toFixed(1)}s (shorter than recommended min ${settings.minClipDurationSec}s).`
          );
        }
        if (dur > settings.maxClipDurationSec) {
          warnings.push(
            `"${originalName}" is ${dur.toFixed(1)}s (longer than configured max ${settings.maxClipDurationSec}s).`
          );
        }
      }
      return { ok: true, kind, sizeMB, maxAllowedMB, durationSec: dur, warnings };
    } catch {
      return {
        ok: false,
        kind,
        sizeMB,
        maxAllowedMB,
        error: `"${originalName}" appears corrupt or unreadable by ffprobe.`,
        warnings,
      };
    }
  }

  return { ok: true, kind, sizeMB, maxAllowedMB, warnings };
}

export interface SceneBudgetSummary {
  maxOutputSizeMB: number;
  qualityPreset: AppSettings["qualityPreset"];
  estimatedMBPerScene: number;
  maxScenesAllowed: number;
  currentScenes: number;
  estimatedOutputMB: number;
  overBudget: boolean;
  message: string;
}

export function calculateSceneBudget(
  settings: AppSettings,
  currentScenes: number,
  avgSceneDurationSecOverride?: number
): SceneBudgetSummary {
  const q = QUALITY_CRF[settings.qualityPreset];
  const avgDur = Math.max(2, avgSceneDurationSecOverride ?? settings.avgSceneDurationSec);
  // Video bitrate (Mbps -> MB/s = /8) + ~0.192 Mbps stereo AAC overhead
  const estMBPerScene = Number((((q.estMbps + 0.2) * avgDur) / 8).toFixed(2));
  const rawMax = Math.floor(settings.maxOutputSizeMB / Math.max(0.2, estMBPerScene));
  const maxScenesAllowed = Math.max(1, Math.min(settings.hardMaxScenes, rawMax));
  const estimatedOutputMB = Number((estMBPerScene * currentScenes).toFixed(1));
  const overBudget = currentScenes > maxScenesAllowed;

  return {
    maxOutputSizeMB: settings.maxOutputSizeMB,
    qualityPreset: settings.qualityPreset,
    estimatedMBPerScene: estMBPerScene,
    maxScenesAllowed,
    currentScenes,
    estimatedOutputMB,
    overBudget,
    message: overBudget
      ? `Budget exceeded: ${currentScenes} scenes (~${estimatedOutputMB} MB) > ${maxScenesAllowed} max scenes for ${settings.maxOutputSizeMB} MB (${settings.qualityPreset}). Remove scenes, switch to Compact, or raise cap in Settings.`
      : `Within budget: ${currentScenes} / ${maxScenesAllowed} max scenes (~${estimatedOutputMB} MB of ${settings.maxOutputSizeMB} MB cap).`,
  };
}

export function scanBannedWords(
  texts: string[],
  settings: AppSettings
): { clean: boolean; hits: string[] } {
  const list = settings.bannedWords
    .map((w) => w.trim().toLowerCase())
    .filter(Boolean);
  if (list.length === 0) return { clean: true, hits: [] };

  const joined = texts.join("\n").toLowerCase();
  const hits = list.filter((word) => joined.includes(word));
  return { clean: hits.length === 0, hits };
}

export function removeFileQuietly(filePath: string): void {
  try {
    if (fs.existsSync(/*turbopackIgnore: true*/ filePath)) {
      fs.unlinkSync(/*turbopackIgnore: true*/ filePath);
    }
  } catch {
    // ignore cleanup errors
  }
}
