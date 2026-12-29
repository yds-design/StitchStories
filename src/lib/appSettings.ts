import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

export const QUALITY_CRF: Record<"compact" | "balanced" | "high", { crf: number; estMbps: number; label: string }> = {
  compact: { crf: 28, estMbps: 2.8, label: "Compact (~2.8 Mbps · smaller MP4)" },
  balanced: { crf: 22, estMbps: 5.0, label: "Balanced (~5.0 Mbps · social ready)" },
  high: { crf: 18, estMbps: 8.5, label: "High (~8.5 Mbps · crisp HD)" },
};

export const AppSettingsSchema = z.object({
  // Per-asset file size caps (MB)
  maxClipSizeMB: z.number().min(0.5).max(500).default(5),
  maxVoiceSizeMB: z.number().min(0.2).max(100).default(2),
  maxMusicSizeMB: z.number().min(0.5).max(100).default(10),
  maxImageSizeMB: z.number().min(0.2).max(50).default(5),
  maxCsvSizeMB: z.number().min(0.1).max(20).default(1),

  // Output cap & scene limits
  maxOutputSizeMB: z.number().min(5).max(1024).default(50),
  hardMaxScenes: z.number().int().min(1).max(50).default(20),
  avgSceneDurationSec: z.number().min(2).max(30).default(10),
  qualityPreset: z.enum(["compact", "balanced", "high"]).default("balanced"),

  // Media duration & quality bounds
  minClipDurationSec: z.number().min(0.5).max(30).default(2),
  maxClipDurationSec: z.number().min(3).max(120).default(15),
  maxTotalDurationSec: z.number().min(10).max(600).default(150),

  // Caption & content safety filters
  maxWordsPerCaption: z.number().int().min(3).max(40).default(14),
  maxCharsPerLine: z.number().int().min(15).max(120).default(48),
  audienceSafetyMode: z
    .enum(["kids_safe", "general", "brand_safe_strict"])
    .default("kids_safe"),
  bannedWords: z.array(z.string()).default([]),

  // BYOK generation & reliability guardrails
  preferredLlmProvider: z
    .enum(["gemini", "groq", "openai", "anthropic", "paste_only"])
    .default("gemini"),
  preferredTtsProvider: z
    .enum(["free_edge_tts", "elevenlabs", "upload_only"])
    .default("free_edge_tts"),
  preferredVisualProvider: z
    .enum(["upload_only", "upload_image_motion", "pexels_stock"])
    .default("upload_only"),
  maxCostPerProjectUSD: z.number().min(0).max(100).default(2),
  maxRetriesPerScene: z.number().int().min(0).max(5).default(2),
  maxConcurrentApiCalls: z.number().int().min(1).max(5).default(2),

  // 15-30 day Canva-inspired Style Refresh Engine
  styleRefreshIntervalDays: z.number().int().min(15).max(30).default(21),

  // Output delivery & storage minimization (Phase 1 local + Phase 3 Drive ready)
  outputDestination: z
    .enum(["local", "google_drive", "both_dev"])
    .default("local"),
  defaultDriveFolderId: z.string().default(""),
  autoPurgeAfterUpload: z.boolean().default(false),
  tempRetentionHours: z.number().int().min(1).max(168).default(24),

  // Phase 3 Fair-usage quota settings (config placeholder for Firebase/Billing)
  weeklyFreeLimit: z.number().int().min(1).max(10).default(2),
  ownerUnlimitedEmails: z.array(z.string()).default(["vishal.kr.gupta@gmail.com"]),
});

export type AppSettings = z.infer<typeof AppSettingsSchema>;

export const DEFAULT_APP_SETTINGS: AppSettings = AppSettingsSchema.parse({});

export type ApiKeyProvider =
  | "gemini"
  | "groq"
  | "openai"
  | "anthropic"
  | "elevenlabs"
  | "pexels";

export interface ApiKeysStore {
  gemini?: string;
  groq?: string;
  openai?: string;
  anthropic?: string;
  elevenlabs?: string;
  pexels?: string;
}

const CONFIG_DIR = path.resolve(process.cwd(), "config");
const SETTINGS_PATH = path.join(CONFIG_DIR, "app-settings.json");
const SECRETS_PATH = path.join(CONFIG_DIR, ".secrets.json");

export async function readAppSettings(): Promise<AppSettings> {
  try {
    if (!fs.existsSync(/*turbopackIgnore: true*/ SETTINGS_PATH)) {
      return DEFAULT_APP_SETTINGS;
    }
    const raw = await fsp.readFile(/*turbopackIgnore: true*/ SETTINGS_PATH, "utf-8");
    const parsed = JSON.parse(raw);
    return AppSettingsSchema.parse({ ...DEFAULT_APP_SETTINGS, ...parsed });
  } catch {
    return DEFAULT_APP_SETTINGS;
  }
}

export async function writeAppSettings(partial: Partial<AppSettings>): Promise<AppSettings> {
  await fsp.mkdir(/*turbopackIgnore: true*/ CONFIG_DIR, { recursive: true });
  const current = await readAppSettings();
  const merged = AppSettingsSchema.parse({ ...current, ...partial });
  await fsp.writeFile(
    /*turbopackIgnore: true*/ SETTINGS_PATH,
    JSON.stringify(merged, null, 2),
    "utf-8"
  );
  return merged;
}

const ENV_KEY_MAP: Record<ApiKeyProvider, string> = {
  gemini: "GEMINI_API_KEY",
  groq: "GROQ_API_KEY",
  openai: "OPENAI_API_KEY",
  anthropic: "ANTHROPIC_API_KEY",
  elevenlabs: "ELEVENLABS_API_KEY",
  pexels: "PEXELS_API_KEY",
};

/** Server-side only — never send raw keys to client bundles! */
export async function readApiKeysServerOnly(): Promise<ApiKeysStore> {
  let fileKeys: ApiKeysStore = {};
  try {
    if (fs.existsSync(/*turbopackIgnore: true*/ SECRETS_PATH)) {
      const raw = await fsp.readFile(/*turbopackIgnore: true*/ SECRETS_PATH, "utf-8");
      fileKeys = JSON.parse(raw) as ApiKeysStore;
    }
  } catch {
    fileKeys = {};
  }

  return {
    gemini: fileKeys.gemini || process.env[ENV_KEY_MAP.gemini] || "",
    groq: fileKeys.groq || process.env[ENV_KEY_MAP.groq] || "",
    openai: fileKeys.openai || process.env[ENV_KEY_MAP.openai] || "",
    anthropic: fileKeys.anthropic || process.env[ENV_KEY_MAP.anthropic] || "",
    elevenlabs: fileKeys.elevenlabs || process.env[ENV_KEY_MAP.elevenlabs] || "",
    pexels: fileKeys.pexels || process.env[ENV_KEY_MAP.pexels] || "",
  };
}

export async function saveApiKeyServerOnly(
  provider: ApiKeyProvider,
  value: string
): Promise<void> {
  await fsp.mkdir(/*turbopackIgnore: true*/ CONFIG_DIR, { recursive: true });
  let fileKeys: ApiKeysStore = {};
  try {
    if (fs.existsSync(/*turbopackIgnore: true*/ SECRETS_PATH)) {
      fileKeys = JSON.parse(
        await fsp.readFile(/*turbopackIgnore: true*/ SECRETS_PATH, "utf-8")
      ) as ApiKeysStore;
    }
  } catch {
    fileKeys = {};
  }

  const trimmed = value.trim();
  if (!trimmed) {
    delete fileKeys[provider];
  } else {
    fileKeys[provider] = trimmed;
  }

  await fsp.writeFile(
    /*turbopackIgnore: true*/ SECRETS_PATH,
    JSON.stringify(fileKeys, null, 2),
    "utf-8"
  );
}

export function maskApiKey(raw: string | undefined): {
  configured: boolean;
  masked: string;
} {
  if (!raw || !raw.trim()) return { configured: false, masked: "" };
  const s = raw.trim();
  if (s.length <= 8) return { configured: true, masked: "••••" + s.slice(-2) };
  return { configured: true, masked: `${s.slice(0, 4)}••••${s.slice(-4)}` };
}

export async function getMaskedApiKeys(): Promise<
  Record<ApiKeyProvider, { configured: boolean; masked: string }>
> {
  const keys = await readApiKeysServerOnly();
  return {
    gemini: maskApiKey(keys.gemini),
    groq: maskApiKey(keys.groq),
    openai: maskApiKey(keys.openai),
    anthropic: maskApiKey(keys.anthropic),
    elevenlabs: maskApiKey(keys.elevenlabs),
    pexels: maskApiKey(keys.pexels),
  };
}
