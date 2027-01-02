import crypto from "node:crypto";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { z } from "zod";

export const QUALITY_CRF: Record<"compact" | "balanced" | "high", { crf: number; estMbps: number; label: string }> = {
  compact: { crf: 28, estMbps: 2.8, label: "Compact (~2.8 Mbps · smaller MP4)" },
  balanced: { crf: 22, estMbps: 5.0, label: "Balanced (~5.0 Mbps · social ready)" },
  high: { crf: 18, estMbps: 8.5, label: "High (~8.5 Mbps · crisp HD)" },
};

const RESERVED_KEYS = new Set(["__proto__", "constructor", "prototype"]);

export const CustomProviderConfigSchema = z.object({
  id: z
    .string()
    .regex(/^[a-z0-9_-]{2,40}$/, "Provider ID must be 2-40 lowercase letters, numbers, - or _")
    .refine((v) => !RESERVED_KEYS.has(v), "Reserved identifier"),
  label: z.string().min(1).max(60),
  role: z.enum(["llm", "image", "video", "tts", "other"]).default("llm"),
  baseUrl: z.string().min(1).max(240),
  model: z.string().max(120).default(""),
  authStyle: z.enum(["bearer", "x-api-key"]).default("bearer"),
});

export type CustomProviderConfig = z.infer<typeof CustomProviderConfigSchema>;

export const CustomVaultKeyMetaSchema = z.object({
  slug: z
    .string()
    .regex(/^[A-Z0-9_]{2,50}$/, "Key name must be 2-50 uppercase letters, numbers, or _")
    .refine((v) => !RESERVED_KEYS.has(v.toLowerCase()), "Reserved key name"),
  label: z.string().min(1).max(60),
  notes: z.string().max(180).default(""),
});

export type CustomVaultKeyMeta = z.infer<typeof CustomVaultKeyMetaSchema>;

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
  preferredLlmProvider: z.string().min(1).default("gemini"),
  geminiModel: z.string().min(1).default("gemini-3.5-flash-lite"),
  preferredTtsProvider: z
    .enum(["free_edge_tts", "elevenlabs", "upload_only"])
    .default("free_edge_tts"),
  preferredVisualProvider: z
    .enum(["upload_only", "upload_image_motion", "pexels_stock"])
    .default("upload_only"),
  maxCostPerProjectUSD: z.number().min(0).max(100).default(2),
  maxRetriesPerScene: z.number().int().min(0).max(5).default(2),
  maxConcurrentApiCalls: z.number().int().min(1).max(5).default(2),

  // Custom OpenAI-compatible providers & custom key vault metadata (no raw secrets!)
  customProviders: z.array(CustomProviderConfigSchema).default([]),
  customVaultKeys: z.array(CustomVaultKeyMetaSchema).default([]),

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
  customProviderKeys?: Record<string, string>;
  customVaultValues?: Record<string, string>;
}

const CONFIG_DIR = path.resolve(process.cwd(), "config");
const SETTINGS_PATH = path.join(CONFIG_DIR, "app-settings.json");
const SECRETS_PATH = path.join(CONFIG_DIR, ".secrets.json");
const MASTER_KEY_PATH = path.join(CONFIG_DIR, ".master.key");

interface EncryptedEnvelope {
  __enc: "aes-256-gcm";
  iv: string;
  tag: string;
  data: string;
}

async function getOrCreateEncryptionKey(): Promise<Buffer> {
  const envSecret = process.env.STITCHSTORIES_MASTER_KEY;
  if (envSecret && envSecret.trim().length > 0) {
    return crypto.createHash("sha256").update(envSecret.trim()).digest();
  }
  await fsp.mkdir(/*turbopackIgnore: true*/ CONFIG_DIR, { recursive: true });
  if (fs.existsSync(/*turbopackIgnore: true*/ MASTER_KEY_PATH)) {
    const hex = (await fsp.readFile(/*turbopackIgnore: true*/ MASTER_KEY_PATH, "utf-8")).trim();
    const buf = Buffer.from(hex, "hex");
    if (buf.length === 32) return buf;
  }
  const fresh = crypto.randomBytes(32);
  await fsp.writeFile(/*turbopackIgnore: true*/ MASTER_KEY_PATH, fresh.toString("hex"), {
    encoding: "utf-8",
    mode: 0o600,
  });
  return fresh;
}

async function encryptSecrets(store: ApiKeysStore): Promise<EncryptedEnvelope> {
  const key = await getOrCreateEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const plaintext = JSON.stringify(store);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf-8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    __enc: "aes-256-gcm",
    iv: iv.toString("base64"),
    tag: tag.toString("base64"),
    data: encrypted.toString("base64"),
  };
}

async function decryptSecrets(rawJson: unknown): Promise<ApiKeysStore> {
  if (!rawJson || typeof rawJson !== "object") return {};
  const maybeEnv = rawJson as Partial<EncryptedEnvelope>;
  if (maybeEnv.__enc === "aes-256-gcm" && maybeEnv.iv && maybeEnv.tag && maybeEnv.data) {
    const key = await getOrCreateEncryptionKey();
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      key,
      Buffer.from(maybeEnv.iv, "base64")
    );
    decipher.setAuthTag(Buffer.from(maybeEnv.tag, "base64"));
    const dec = Buffer.concat([
      decipher.update(Buffer.from(maybeEnv.data, "base64")),
      decipher.final(),
    ]).toString("utf-8");
    return JSON.parse(dec) as ApiKeysStore;
  }
  // Backward-compatible read of pre-existing plaintext .secrets.json (auto-upgrades on next save)
  return rawJson as ApiKeysStore;
}

export function getSecretsEncryptionStatus(): {
  algorithm: "aes-256-gcm";
  keySource: "env" | "local_keyfile" | "pending";
  encryptedOnDisk: boolean;
} {
  let encryptedOnDisk = false;
  try {
    if (fs.existsSync(/*turbopackIgnore: true*/ SECRETS_PATH)) {
      const parsed = JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ SECRETS_PATH, "utf-8"));
      encryptedOnDisk = parsed?.__enc === "aes-256-gcm";
    }
  } catch {
    encryptedOnDisk = false;
  }
  const keySource = process.env.STITCHSTORIES_MASTER_KEY?.trim()
    ? "env"
    : fs.existsSync(/*turbopackIgnore: true*/ MASTER_KEY_PATH)
    ? "local_keyfile"
    : "pending";
  return { algorithm: "aes-256-gcm", keySource, encryptedOnDisk };
}

export function validateCustomBaseUrl(rawUrl: string): string {
  const trimmed = rawUrl.trim().replace(/\/+$/, "");
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Base URL must be a valid URL (e.g. https://apihub.agnes-ai.com/v1).");
  }

  const host = parsed.hostname.toLowerCase();
  const isLocalHost = host === "localhost" || host === "127.0.0.1";
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && isLocalHost)) {
    throw new Error("Base URL must use https:// (http:// allowed only for localhost).");
  }
  if (host.startsWith("169.254.")) {
    throw new Error("Link-local metadata addresses are not allowed.");
  }
  return trimmed;
}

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

async function readRawSecretsFile(): Promise<ApiKeysStore> {
  try {
    if (!fs.existsSync(/*turbopackIgnore: true*/ SECRETS_PATH)) return {};
    const raw = await fsp.readFile(/*turbopackIgnore: true*/ SECRETS_PATH, "utf-8");
    return await decryptSecrets(JSON.parse(raw));
  } catch {
    return {};
  }
}

async function writeRawSecretsFile(store: ApiKeysStore): Promise<void> {
  await fsp.mkdir(/*turbopackIgnore: true*/ CONFIG_DIR, { recursive: true });
  const envelope = await encryptSecrets(store);
  await fsp.writeFile(
    /*turbopackIgnore: true*/ SECRETS_PATH,
    JSON.stringify(envelope, null, 2),
    { encoding: "utf-8", mode: 0o600 }
  );
}

/** Server-side only — never send raw keys to client bundles! */
export async function readApiKeysServerOnly(): Promise<ApiKeysStore> {
  const fileKeys = await readRawSecretsFile();
  return {
    gemini: fileKeys.gemini || process.env[ENV_KEY_MAP.gemini] || "",
    groq: fileKeys.groq || process.env[ENV_KEY_MAP.groq] || "",
    openai: fileKeys.openai || process.env[ENV_KEY_MAP.openai] || "",
    anthropic: fileKeys.anthropic || process.env[ENV_KEY_MAP.anthropic] || "",
    elevenlabs: fileKeys.elevenlabs || process.env[ENV_KEY_MAP.elevenlabs] || "",
    pexels: fileKeys.pexels || process.env[ENV_KEY_MAP.pexels] || "",
    customProviderKeys: fileKeys.customProviderKeys ?? {},
    customVaultValues: fileKeys.customVaultValues ?? {},
  };
}

export async function saveApiKeyServerOnly(
  provider: ApiKeyProvider,
  value: string
): Promise<void> {
  const fileKeys = await readRawSecretsFile();
  const trimmed = value.trim();
  if (!trimmed) {
    delete fileKeys[provider];
  } else {
    fileKeys[provider] = trimmed;
  }
  await writeRawSecretsFile(fileKeys);
}

export async function readCustomProviderSecretServerOnly(id: string): Promise<string> {
  const secrets = await readRawSecretsFile();
  return secrets.customProviderKeys?.[id] ?? "";
}

export async function upsertCustomProviderServerOnly(
  configInput: CustomProviderConfig,
  apiKey?: string
): Promise<void> {
  const safeBaseUrl = validateCustomBaseUrl(configInput.baseUrl);
  const validated = CustomProviderConfigSchema.parse({
    ...configInput,
    baseUrl: safeBaseUrl,
    model: configInput.model.trim(),
    label: configInput.label.trim(),
  });

  const current = await readAppSettings();
  const list = [...(current.customProviders ?? [])];
  const idx = list.findIndex((p) => p.id === validated.id);
  if (idx >= 0) {
    list[idx] = validated;
  } else {
    list.push(validated);
  }
  await writeAppSettings({ customProviders: list });

  if (typeof apiKey === "string") {
    const secrets = await readRawSecretsFile();
    const map = { ...(secrets.customProviderKeys ?? {}) };
    const trimmedKey = apiKey.trim();
    if (trimmedKey) {
      map[validated.id] = trimmedKey;
    } else if (!map[validated.id]) {
      delete map[validated.id];
    }
    secrets.customProviderKeys = map;
    await writeRawSecretsFile(secrets);
  }
}

export async function deleteCustomProviderServerOnly(id: string): Promise<void> {
  const current = await readAppSettings();
  await writeAppSettings({
    customProviders: (current.customProviders ?? []).filter((p) => p.id !== id),
  });
  const secrets = await readRawSecretsFile();
  if (secrets.customProviderKeys && id in secrets.customProviderKeys) {
    const map = { ...secrets.customProviderKeys };
    delete map[id];
    secrets.customProviderKeys = map;
    await writeRawSecretsFile(secrets);
  }
}

export async function upsertCustomVaultKeyServerOnly(
  metaInput: CustomVaultKeyMeta,
  secretValue?: string
): Promise<void> {
  const validated = CustomVaultKeyMetaSchema.parse({
    ...metaInput,
    slug: metaInput.slug.trim().toUpperCase(),
    label: metaInput.label.trim(),
    notes: metaInput.notes.trim(),
  });

  const current = await readAppSettings();
  const list = [...(current.customVaultKeys ?? [])];
  const idx = list.findIndex((k) => k.slug === validated.slug);
  if (idx >= 0) {
    list[idx] = validated;
  } else {
    list.push(validated);
  }
  await writeAppSettings({ customVaultKeys: list });

  if (typeof secretValue === "string") {
    const secrets = await readRawSecretsFile();
    const map = { ...(secrets.customVaultValues ?? {}) };
    const trimmed = secretValue.trim();
    if (trimmed) {
      map[validated.slug] = trimmed;
    }
    secrets.customVaultValues = map;
    await writeRawSecretsFile(secrets);
  }
}

export async function deleteCustomVaultKeyServerOnly(slug: string): Promise<void> {
  const normalized = slug.trim().toUpperCase();
  const current = await readAppSettings();
  await writeAppSettings({
    customVaultKeys: (current.customVaultKeys ?? []).filter((k) => k.slug !== normalized),
  });
  const secrets = await readRawSecretsFile();
  if (secrets.customVaultValues && normalized in secrets.customVaultValues) {
    const map = { ...secrets.customVaultValues };
    delete map[normalized];
    secrets.customVaultValues = map;
    await writeRawSecretsFile(secrets);
  }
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

export interface MaskedCustomProvider extends CustomProviderConfig {
  configured: boolean;
  masked: string;
}

export async function getMaskedCustomProviders(): Promise<MaskedCustomProvider[]> {
  const [settings, secrets] = await Promise.all([readAppSettings(), readRawSecretsFile()]);
  return (settings.customProviders ?? []).map((p) => {
    const m = maskApiKey(secrets.customProviderKeys?.[p.id]);
    return { ...p, configured: m.configured, masked: m.masked };
  });
}

export interface MaskedCustomVaultKey extends CustomVaultKeyMeta {
  configured: boolean;
  masked: string;
}

export async function getMaskedCustomVaultKeys(): Promise<MaskedCustomVaultKey[]> {
  const [settings, secrets] = await Promise.all([readAppSettings(), readRawSecretsFile()]);
  return (settings.customVaultKeys ?? []).map((k) => {
    const m = maskApiKey(secrets.customVaultValues?.[k.slug]);
    return { ...k, configured: m.configured, masked: m.masked };
  });
}
