import { execFile } from "node:child_process";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { NextResponse } from "next/server";
import {
  readApiKeysServerOnly,
  readAppSettings,
  readCustomProviderSecretServerOnly,
  validateCustomBaseUrl,
} from "@/lib/appSettings";
import { resolveProjectFolder } from "@/lib/project";
import { readProjectConfig, updatePipelineSceneState } from "@/lib/projectConfig";
import { writeProjectLog } from "@/lib/projectLogs";
import { ALLOWED_EXTENSIONS, removeFileQuietly } from "@/lib/validators";

const execFileAsync = promisify(execFile);

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_PROMPT_CHARS = 1200;
const VISUAL_EXTS: readonly string[] = [
  ...ALLOWED_EXTENSIONS.video,
  ...ALLOWED_EXTENSIONS.image,
];
const IMAGE_EXTS: readonly string[] = ALLOWED_EXTENSIONS.image;

const ALLOWED_IMAGE_MODELS = [
  "gemini-3.1-flash-lite-image",
  "gemini-nano-banana-2.1",
  "gemini-nano-banana-3",
] as const;

const AGNES_IMAGE_MODELS = [
  "agnes-image-2.5-flash",
  "agnes-image-2.1-flash",
] as const;

const AGNES_VIDEO_MODEL = "agnes-video-2.5";

interface InteractionMediaItem {
  type?: string;
  mime_type?: string;
  data?: string;
  uri?: string;
}

interface InteractionMediaResponse {
  output_image?: InteractionMediaItem | null;
  output_video?: InteractionMediaItem | null;
  steps?: Array<{
    type?: string;
    content?: InteractionMediaItem[];
  }>;
  error?: { message?: string };
}

function findBundledFfmpeg(): string {
  const candidates = [
    path.join(process.cwd(), "node_modules", "@remotion", "compositor-win32-x64-msvc", "ffmpeg.exe"),
    path.join(process.cwd(), "node_modules", "@remotion", "compositor-darwin-arm64", "ffmpeg"),
    path.join(process.cwd(), "node_modules", "@remotion", "compositor-darwin-x64", "ffmpeg"),
    path.join(process.cwd(), "node_modules", "@remotion", "compositor-linux-x64-gnu", "ffmpeg"),
    path.join(process.cwd(), "node_modules", "@remotion", "compositor-linux-x64-musl", "ffmpeg"),
  ];
  for (const c of candidates) {
    if (fs.existsSync(/*turbopackIgnore: true*/ c)) return c;
  }
  return "ffmpeg";
}

function mimeFromExt(ext: string): string {
  switch (ext.toLowerCase()) {
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".webp":
      return "image/webp";
    case ".png":
      return "image/png";
    case ".mov":
      return "video/quicktime";
    case ".webm":
      return "video/webm";
    case ".mkv":
      return "video/x-matroska";
    default:
      return "video/mp4";
  }
}

function compactPrompt(
  raw: string,
  fallback: string,
  mode: "image" | "video",
  hasRef: boolean,
  characterLockNote: string
): string {
  const cleaned = (raw.trim() || fallback.trim())
    .replace(/\s+/g, " ")
    .slice(0, MAX_PROMPT_CHARS);
  if (!cleaned) return "";

  const parts: string[] = [];
  if (hasRef) {
    parts.push(
      "Maintain exact character identity, face, body proportions, clothing, lighting style, and art continuity from the provided reference."
    );
  }
  if (characterLockNote.trim()) {
    parts.push(`Character lock: ${characterLockNote.trim().slice(0, 180)}.`);
  }
  parts.push(cleaned);
  if (!cleaned.includes("9:16")) {
    parts.push(
      mode === "image"
        ? "9:16 vertical framing, crisp cinematic photo, no text overlays."
        : "9:16 vertical video, smooth natural motion, cinematic, no text overlays."
    );
  }
  return parts.join(" ");
}

function buildStockQuery(title: string, prompt: string): string {
  const base = (title.trim() || prompt.trim())
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
  return base.split(" ").slice(0, 5).join(" ") || "city street cinematic";
}

function findStemFile(dir: string, stem: string): string | null {
  if (!fs.existsSync(/*turbopackIgnore: true*/ dir)) return null;
  const lower = stem.toLowerCase();
  const entries = fs.readdirSync(/*turbopackIgnore: true*/ dir);
  for (const entry of entries) {
    const ext = path.extname(entry).toLowerCase();
    const base = path.basename(entry, path.extname(entry)).toLowerCase();
    if (base === lower && VISUAL_EXTS.includes(ext)) return entry;
  }
  return null;
}

function removeOtherVisuals(dir: string, pad: string, keepFileName: string) {
  if (!fs.existsSync(/*turbopackIgnore: true*/ dir)) return;
  const stem = `clip${pad}`.toLowerCase();
  const entries = fs.readdirSync(/*turbopackIgnore: true*/ dir);
  for (const entry of entries) {
    if (entry === keepFileName) continue;
    const ext = path.extname(entry).toLowerCase();
    const base = path.basename(entry, path.extname(entry)).toLowerCase();
    if (base === stem && VISUAL_EXTS.includes(ext)) {
      removeFileQuietly(path.join(dir, entry));
    }
  }
}

function extractMediaItem(
  json: InteractionMediaResponse,
  expectedType: "image" | "video"
): InteractionMediaItem | null {
  const direct = expectedType === "image" ? json.output_image : json.output_video;
  if (direct && (direct.data || direct.uri)) return direct;

  const steps = json.steps ?? [];
  for (let i = steps.length - 1; i >= 0; i--) {
    const step = steps[i];
    if (step.type !== "model_output") continue;
    const items = step.content ?? [];
    for (let j = items.length - 1; j >= 0; j--) {
      const item = items[j];
      if (item.type === expectedType && (item.data || item.uri)) return item;
      if (
        typeof item.mime_type === "string" &&
        item.mime_type.startsWith(`${expectedType}/`) &&
        (item.data || item.uri)
      ) {
        return item;
      }
    }
  }
  return null;
}

function extFromMime(mime: string | undefined, fallbackType: "image" | "video"): string {
  const m = (mime ?? "").toLowerCase();
  if (m.includes("jpeg") || m.includes("jpg")) return ".jpg";
  if (m.includes("webp")) return ".webp";
  if (m.includes("png")) return ".png";
  if (m.includes("webm")) return ".webm";
  if (m.includes("quicktime")) return ".mov";
  if (m.includes("mp4")) return ".mp4";
  return fallbackType === "image" ? ".png" : ".mp4";
}

async function loadReferencePart(
  filePath: string,
  targetMode: "image" | "video",
  tmpDir: string
): Promise<{
  part: { type: "image" | "video"; mime_type: string; data: string };
  cleanup?: () => void;
}> {
  const ext = path.extname(filePath).toLowerCase();
  const isImage = IMAGE_EXTS.includes(ext);

  if (isImage) {
    const buf = await fsp.readFile(/*turbopackIgnore: true*/ filePath);
    return {
      part: {
        type: "image",
        mime_type: mimeFromExt(ext),
        data: buf.toString("base64"),
      },
    };
  }

  if (targetMode === "image") {
    const tmpFrame = path.join(tmpDir, `.ref-frame-${Date.now()}.png`);
    await execFileAsync(findBundledFfmpeg(), [
      "-y",
      "-ss",
      "0.5",
      "-i",
      filePath,
      "-frames:v",
      "1",
      "-q:v",
      "2",
      tmpFrame,
    ]);
    const buf = await fsp.readFile(/*turbopackIgnore: true*/ tmpFrame);
    return {
      part: {
        type: "image",
        mime_type: "image/png",
        data: buf.toString("base64"),
      },
      cleanup: () => removeFileQuietly(tmpFrame),
    };
  }

  const buf = await fsp.readFile(/*turbopackIgnore: true*/ filePath);
  return {
    part: {
      type: "video",
      mime_type: mimeFromExt(ext),
      data: buf.toString("base64"),
    },
  };
}

function isRateLimitOrUnavailable(status: number, message: string): boolean {
  if (status === 429 || status === 503 || status === 404 || status === 403) return true;
  const lower = message.toLowerCase();
  return (
    lower.includes("rate limit") ||
    lower.includes("quota") ||
    lower.includes("limit: 0") ||
    lower.includes("resource_exhausted") ||
    lower.includes("paid tier") ||
    lower.includes("not available") ||
    lower.includes("overloaded") ||
    lower.includes("free tier") ||
    lower.includes("insufficient")
  );
}

interface ResolvedVisualResult {
  buffer: Buffer;
  ext: string;
  mode: "image" | "video";
  model: string;
  provider: "gemini" | "kie-ai" | "agnes-ai" | "pexels";
  promptUsed: string;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Tries Kie.ai async video API (POST /api/v1/jobs/createTask -> poll recordInfo). */
async function tryKieAiVideo(
  baseUrl: string,
  apiKey: string,
  model: string,
  prompt: string,
  skipSet: Set<string>,
  rateLimitedModels: string[],
  refDataUrl?: string | null
): Promise<{ result?: ResolvedVisualResult; error?: string }> {
  const effectiveModel = model.trim() || "veo-3-1";
  if (skipSet.has(effectiveModel)) {
    return { error: `Skipped ${effectiveModel} (already unavailable this run).` };
  }

  const safeBase = validateCustomBaseUrl(baseUrl);
  const authHeaders = {
    Authorization: `Bearer ${apiKey}`,
    "Content-Type": "application/json",
  };

  try {
    const inputObj: Record<string, unknown> = {
      prompt,
      aspect_ratio: "9:16",
    };
    if (refDataUrl) {
      inputObj.generationType = "REFERENCE_2_VIDEO";
      inputObj.imageUrls = [refDataUrl];
    }

    const createRes = await fetch(`${safeBase}/jobs/createTask`, {
      method: "POST",
      headers: authHeaders,
      body: JSON.stringify({
        model: effectiveModel,
        input: inputObj,
      }),
    });

    const createJson = (await createRes.json().catch(() => ({}))) as {
      code?: number;
      msg?: string;
      message?: string;
      data?: { taskId?: string };
    };

    const taskId = createJson.data?.taskId;
    if (!createRes.ok || (createJson.code && createJson.code !== 200) || !taskId) {
      const errMsg =
        createJson.msg ||
        createJson.message ||
        `Kie.ai HTTP ${createRes.status} (${effectiveModel})`;
      rateLimitedModels.push(effectiveModel);
      return { error: errMsg };
    }

    // Poll recordInfo up to ~96s (every 3s initially, then 5s)
    const maxPolls = 22;
    for (let i = 0; i < maxPolls; i++) {
      await sleep(i < 6 ? 3000 : 5000);
      const pollRes = await fetch(
        `${safeBase}/jobs/recordInfo?taskId=${encodeURIComponent(taskId)}`,
        { headers: { Authorization: `Bearer ${apiKey}` } }
      );
      if (!pollRes.ok) continue;

      const pollJson = (await pollRes.json().catch(() => ({}))) as {
        data?: {
          state?: string;
          failMsg?: string;
          resultJson?: string | { resultUrls?: string[] };
        };
      };
      const state = (pollJson.data?.state ?? "").toLowerCase();

      if (state === "fail" || state === "failed" || state === "error") {
        const failMsg = pollJson.data?.failMsg || `Kie.ai task ${taskId} failed.`;
        rateLimitedModels.push(effectiveModel);
        return { error: failMsg };
      }

      if (state === "success" || state === "completed") {
        let resultUrls: string[] = [];
        const rawResult = pollJson.data?.resultJson;
        if (typeof rawResult === "string") {
          try {
            const parsed = JSON.parse(rawResult) as { resultUrls?: string[] };
            if (Array.isArray(parsed.resultUrls)) resultUrls = parsed.resultUrls;
          } catch {
            // ignore parse error
          }
        } else if (rawResult && Array.isArray(rawResult.resultUrls)) {
          resultUrls = rawResult.resultUrls;
        }

        const videoUrl = resultUrls[0];
        if (!videoUrl) {
          rateLimitedModels.push(effectiveModel);
          return { error: `Kie.ai completed without a video URL.` };
        }

        const dl = await fetch(videoUrl);
        if (!dl.ok) {
          return { error: `Failed to download Kie.ai video (HTTP ${dl.status}).` };
        }
        const ct = dl.headers.get("content-type") ?? "video/mp4";
        return {
          result: {
            buffer: Buffer.from(await dl.arrayBuffer()),
            ext: extFromMime(ct, "video"),
            mode: "video",
            model: effectiveModel,
            provider: "kie-ai",
            promptUsed: prompt,
          },
        };
      }
    }

    return { error: `Kie.ai task ${taskId} timed out while generating.` };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    rateLimitedModels.push(effectiveModel);
    return { error: msg };
  }
}

/** Tries Agnes AI async Image-to-Video API (POST /v1/videos -> poll /agnesapi). */
async function tryAgnesAiVideo(
  baseUrl: string,
  apiKey: string,
  prompt: string,
  durationSec: number,
  skipSet: Set<string>,
  rateLimitedModels: string[],
  refDataUrl?: string | null
): Promise<{ result?: ResolvedVisualResult; error?: string }> {
  if (skipSet.has(AGNES_VIDEO_MODEL)) {
    return { error: `Skipped ${AGNES_VIDEO_MODEL} (already unavailable this run).` };
  }
  const safeBase = validateCustomBaseUrl(baseUrl);
  try {
    const bodyObj: Record<string, unknown> = {
      model: AGNES_VIDEO_MODEL,
      prompt,
      seconds: String(Math.min(10, Math.max(4, Math.round(durationSec)))),
      size: "720P",
      aspect_ratio: "9:16",
      mode: refDataUrl ? "reference" : "text",
    };
    if (refDataUrl) {
      // Agnes Video 2.5 expects images as an array of string URLs / data URIs
      bodyObj.images = [refDataUrl];
    }

    const createRes = await fetch(`${safeBase}/videos`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify(bodyObj),
    });

    const createJson = (await createRes.json().catch(() => ({}))) as {
      video_id?: string;
      id?: string;
      task_id?: string;
      data?: { video_id?: string; id?: string; url?: string };
      error?: { message?: string };
      message?: string;
    };

    const videoId =
      createJson.video_id ||
      createJson.id ||
      createJson.task_id ||
      createJson.data?.video_id ||
      createJson.data?.id;

    if (!createRes.ok || (!videoId && !createJson.data?.url)) {
      const msg =
        createJson.error?.message ||
        createJson.message ||
        `Agnes Video HTTP ${createRes.status}`;
      rateLimitedModels.push(AGNES_VIDEO_MODEL);
      return { error: msg };
    }

    if (createJson.data?.url) {
      const dl = await fetch(createJson.data.url);
      if (dl.ok) {
        return {
          result: {
            buffer: Buffer.from(await dl.arrayBuffer()),
            ext: ".mp4",
            mode: "video",
            model: AGNES_VIDEO_MODEL,
            provider: "agnes-ai",
            promptUsed: prompt,
          },
        };
      }
    }

    for (let i = 0; i < 24; i++) {
      await sleep(i < 6 ? 3500 : 5000);
      const pollRes = await fetch(
        `${safeBase}/agnesapi?video_id=${encodeURIComponent(videoId!)}&model_name=${AGNES_VIDEO_MODEL}`,
        { headers: { Authorization: `Bearer ${apiKey}` } }
      );
      if (!pollRes.ok) continue;
      const pollJson = (await pollRes.json().catch(() => ({}))) as {
        status?: string;
        state?: string;
        url?: string;
        video_url?: string;
        error?: string;
        data?: { status?: string; state?: string; url?: string; video_url?: string };
      };
      const st = (
        pollJson.status ||
        pollJson.state ||
        pollJson.data?.status ||
        pollJson.data?.state ||
        ""
      ).toLowerCase();
      if (st === "fail" || st === "failed" || st === "error") {
        rateLimitedModels.push(AGNES_VIDEO_MODEL);
        return { error: pollJson.error || `Agnes video task ${videoId} failed.` };
      }
      const url =
        pollJson.url ||
        pollJson.video_url ||
        pollJson.data?.url ||
        pollJson.data?.video_url;
      if (url && (st === "completed" || st === "success" || st === "succeeded" || st === "done" || !st)) {
        const dl = await fetch(url);
        if (!dl.ok) return { error: `Agnes video download HTTP ${dl.status}` };
        return {
          result: {
            buffer: Buffer.from(await dl.arrayBuffer()),
            ext: ".mp4",
            mode: "video",
            model: AGNES_VIDEO_MODEL,
            provider: "agnes-ai",
            promptUsed: prompt,
          },
        };
      }
    }
    return { error: `Agnes video task ${videoId} timed out.` };
  } catch (err) {
    rateLimitedModels.push(AGNES_VIDEO_MODEL);
    return { error: err instanceof Error ? err.message : String(err) };
  }
}

/** Tries Agnes AI OpenAI-compatible Image API (POST /v1/images/generations). */
async function tryAgnesAiImage(
  baseUrl: string,
  apiKey: string,
  prompt: string,
  skipSet: Set<string>,
  rateLimitedModels: string[]
): Promise<{ result?: ResolvedVisualResult; error?: string }> {
  const safeBase = validateCustomBaseUrl(baseUrl);
  let lastError = "";

  for (const model of AGNES_IMAGE_MODELS) {
    if (skipSet.has(model)) continue;
    try {
      const res = await fetch(`${safeBase}/images/generations`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          prompt,
          size: "1K",
          ratio: "9:16",
          extra_body: {
            response_format: "b64_json",
          },
        }),
      });

      const json = (await res.json().catch(() => ({}))) as {
        data?: Array<{ b64_json?: string; url?: string }>;
        error?: { message?: string };
        message?: string;
      };

      if (!res.ok) {
        lastError =
          json.error?.message ||
          json.message ||
          `Agnes AI HTTP ${res.status} (${model})`;
        if (isRateLimitOrUnavailable(res.status, lastError)) {
          rateLimitedModels.push(model);
          continue;
        }
        rateLimitedModels.push(model);
        continue;
      }

      const first = json.data?.[0];
      if (first?.b64_json) {
        return {
          result: {
            buffer: Buffer.from(first.b64_json, "base64"),
            ext: ".png",
            mode: "image",
            model,
            provider: "agnes-ai",
            promptUsed: prompt,
          },
        };
      }
      if (first?.url) {
        const dl = await fetch(first.url);
        if (dl.ok) {
          const ct = dl.headers.get("content-type") ?? "image/png";
          return {
            result: {
              buffer: Buffer.from(await dl.arrayBuffer()),
              ext: extFromMime(ct, "image"),
              mode: "image",
              model,
              provider: "agnes-ai",
              promptUsed: prompt,
            },
          };
        }
        lastError = `Agnes AI image URL download failed (HTTP ${dl.status})`;
      } else {
        lastError = `Agnes AI (${model}) returned empty image payload.`;
      }
      rateLimitedModels.push(model);
    } catch (err) {
      lastError = err instanceof Error ? err.message : String(err);
      rateLimitedModels.push(model);
    }
  }

  return { error: lastError };
}

/** Tries Pexels free portrait stock Video/Photo fallback when Pexels key is configured. */
async function tryPexelsStock(
  apiKey: string,
  query: string,
  preferVideo: boolean,
  maxClipMB: number
): Promise<{ result?: ResolvedVisualResult; error?: string }> {
  const headers = { Authorization: apiKey };

  if (preferVideo) {
    try {
      const vRes = await fetch(
        `https://api.pexels.com/videos/search?query=${encodeURIComponent(query)}&orientation=portrait&per_page=3`,
        { headers }
      );
      if (vRes.ok) {
        const vJson = (await vRes.json()) as {
          videos?: Array<{
            video_files?: Array<{
              link?: string;
              file_type?: string;
              width?: number;
              height?: number;
              size?: number;
            }>;
          }>;
        };
        for (const vid of vJson.videos ?? []) {
          const mp4s = (vid.video_files ?? [])
            .filter((f) => f.link && (f.file_type ?? "").includes("mp4"))
            .sort((a, b) => (a.height ?? 9999) - (b.height ?? 9999));
          // Pick smallest vertical HD/SD clip under size cap
          const chosen =
            mp4s.find((f) => (f.height ?? 0) >= 720 && (f.height ?? 0) <= 1920) ??
            mp4s[0];
          if (!chosen?.link) continue;
          const dl = await fetch(chosen.link);
          if (!dl.ok) continue;
          const buf = Buffer.from(await dl.arrayBuffer());
          const sizeMB = buf.byteLength / (1024 * 1024);
          if (sizeMB > maxClipMB * 2) continue;
          return {
            result: {
              buffer: buf,
              ext: ".mp4",
              mode: "video",
              model: "pexels-stock-video",
              provider: "pexels",
              promptUsed: query,
            },
          };
        }
      }
    } catch {
      // fall through to photo search
    }
  }

  try {
    const pRes = await fetch(
      `https://api.pexels.com/v1/search?query=${encodeURIComponent(query)}&orientation=portrait&per_page=3`,
      { headers }
    );
    if (!pRes.ok) {
      return { error: `Pexels HTTP ${pRes.status}` };
    }
    const pJson = (await pRes.json()) as {
      photos?: Array<{ src?: { large2x?: string; portrait?: string; large?: string } }>;
    };
    const imgUrl =
      pJson.photos?.[0]?.src?.portrait ||
      pJson.photos?.[0]?.src?.large2x ||
      pJson.photos?.[0]?.src?.large;
    if (!imgUrl) return { error: `No Pexels stock matches for "${query}".` };
    const dl = await fetch(imgUrl);
    if (!dl.ok) return { error: `Pexels download HTTP ${dl.status}` };
    const ct = dl.headers.get("content-type") ?? "image/jpeg";
    return {
      result: {
        buffer: Buffer.from(await dl.arrayBuffer()),
        ext: extFromMime(ct, "image"),
        mode: "image",
        model: "pexels-stock-photo",
        provider: "pexels",
        promptUsed: query,
      },
    };
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  }
}

export async function POST(req: Request) {
  let refCleanup: (() => void) | undefined;
  try {
    const body = (await req.json()) as {
      folder?: string;
      scene?: number;
      mode?: "image" | "video";
      prompt?: string;
      title?: string;
      model?: string;
      durationSec?: number;
      skipIfExists?: boolean;
      useReference?: boolean;
      skipModels?: string[];
      allowTextOnlyFallback?: boolean;
    };

    const folder = (body.folder ?? "").trim();
    const sceneNum = Number(body.scene);
    const mode: "image" | "video" = body.mode === "video" ? "video" : "image";

    if (!folder || !Number.isFinite(sceneNum) || sceneNum <= 0) {
      return NextResponse.json(
        { error: "Valid folder and scene number are required." },
        { status: 400 }
      );
    }

    const dir = resolveProjectFolder(folder);
    await fsp.mkdir(/*turbopackIgnore: true*/ dir, { recursive: true });
    const pad = String(sceneNum).padStart(2, "0");

    const existing = findStemFile(dir, `clip${pad}`);
    if (body.skipIfExists && existing) {
      return NextResponse.json({
        folder,
        scene: sceneNum,
        mode,
        skipped: true,
        fileName: existing,
        message: "Already exists — skipped to save AI tokens.",
      });
    }

    const [settings, keys, config] = await Promise.all([
      readAppSettings(),
      readApiKeysServerOnly(),
      readProjectConfig(folder),
    ]);

    const allowTextOnlyFallback = body.allowTextOnlyFallback === true;

    const agnesCfg = (settings.customProviders ?? []).find(
      (p) =>
        p.id.toLowerCase().includes("agnes") ||
        p.baseUrl.toLowerCase().includes("agnes-ai.com")
    );
    const agnesKey = agnesCfg
      ? await readCustomProviderSecretServerOnly(agnesCfg.id)
      : "";

    const kieCfg = (settings.customProviders ?? []).find(
      (p) =>
        p.id.toLowerCase().includes("kie") ||
        p.baseUrl.toLowerCase().includes("api.kie.ai")
    );
    const kieKey = kieCfg
      ? await readCustomProviderSecretServerOnly(kieCfg.id)
      : keys.customVaultValues?.KIE_API_KEY ?? "";

    if (!keys.gemini && !kieKey && !agnesKey && !keys.pexels) {
      return NextResponse.json(
        {
          error:
            "No visual API key configured. Add Gemini, Kie.ai (Veo 3.1), Agnes AI, or Pexels in Step 1 · Setup & Design (/settings).",
        },
        { status: 400 }
      );
    }

    const useRef = body.useReference !== false;
    const overrideFile = useRef ? findStemFile(dir, `scene_ref${pad}`) : null;
    const primaryFile = useRef ? findStemFile(dir, "character_ref") : null;
    const activeRefFile = overrideFile ?? primaryFile;
    const refSource: "override" | "primary" | "none" = overrideFile
      ? "override"
      : primaryFile
      ? "primary"
      : "none";

    const requestedImageModel = ALLOWED_IMAGE_MODELS.includes(
      body.model as (typeof ALLOWED_IMAGE_MODELS)[number]
    )
      ? (body.model as string)
      : "gemini-3.1-flash-lite-image";

    const skipSet = new Set(body.skipModels ?? []);
    const primaryRequested =
      mode === "video" ? "gemini-omni-1.2-flash" : requestedImageModel;

    const geminiCandidates: Array<{ mode: "image" | "video"; model: string }> =
      mode === "video"
        ? [
            { mode: "video", model: "gemini-omni-1.2-flash" },
            { mode: "image", model: requestedImageModel },
            ...ALLOWED_IMAGE_MODELS.filter((m) => m !== requestedImageModel).map(
              (m) => ({ mode: "image" as const, model: m })
            ),
          ]
        : [
            { mode: "image", model: requestedImageModel },
            ...ALLOWED_IMAGE_MODELS.filter((m) => m !== requestedImageModel).map(
              (m) => ({ mode: "image" as const, model: m })
            ),
          ];

    const videoDuration = Math.min(
      10,
      Math.max(3, Math.round(body.durationSec ?? 5))
    );
    const rateLimitedModels: string[] = [];
    let resolved: ResolvedVisualResult | null = null;
    let lastErrorMsg = "";
    let lastStatus = 429;

    // 1. Try Gemini Interactions API models first (if key configured)
    if (keys.gemini) {
      for (const cand of geminiCandidates) {
        if (skipSet.has(cand.model)) continue;

        const promptForCand = compactPrompt(
          body.prompt ?? "",
          body.title ?? "",
          cand.mode,
          Boolean(activeRefFile),
          config.characterLockNote ?? ""
        );
        if (!promptForCand) {
          return NextResponse.json(
            { error: "Please enter a visual prompt or scene title first." },
            { status: 400 }
          );
        }

        if (refCleanup) {
          refCleanup();
          refCleanup = undefined;
        }
        let inputPayload: string | Array<Record<string, unknown>> = promptForCand;
        if (activeRefFile) {
          const refPath = path.join(dir, activeRefFile);
          const loaded = await loadReferencePart(refPath, cand.mode, dir);
          refCleanup = loaded.cleanup;
          inputPayload = [loaded.part, { type: "text", text: promptForCand }];
        }

        const payload =
          cand.mode === "image"
            ? {
                model: cand.model,
                input: inputPayload,
                store: false,
                response_modalities: ["image"],
                response_format: {
                  type: "image",
                  aspect_ratio: "9:16",
                  image_size: "1K",
                },
              }
            : {
                model: cand.model,
                input: inputPayload,
                store: false,
                response_modalities: ["video"],
                response_format: {
                  type: "video",
                  aspect_ratio: "9:16",
                  duration: `${videoDuration}s`,
                },
              };

        const res = await fetch(
          "https://generativelanguage.googleapis.com/v1beta/interactions",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              "x-goog-api-key": keys.gemini,
              "Api-Revision": "2026-05-20",
            },
            body: JSON.stringify(payload),
          }
        );

        const json = (await res.json()) as InteractionMediaResponse;
        if (!res.ok) {
          lastStatus = res.status;
          lastErrorMsg =
            json.error?.message || `Gemini ${cand.mode} HTTP ${res.status} (${cand.model})`;
          if (isRateLimitOrUnavailable(res.status, lastErrorMsg)) {
            rateLimitedModels.push(cand.model);
            continue;
          }
          break;
        }

        const extracted = extractMediaItem(json, cand.mode);
        if (!extracted) {
          lastStatus = 502;
          lastErrorMsg = `Model (${cand.model}) returned no ${cand.mode} data.`;
          rateLimitedModels.push(cand.model);
          continue;
        }

        let buf: Buffer | null = null;
        if (extracted.data) {
          buf = Buffer.from(extracted.data, "base64");
        } else if (extracted.uri) {
          const dl = await fetch(extracted.uri, {
            headers: { "x-goog-api-key": keys.gemini },
          });
          if (dl.ok) buf = Buffer.from(await dl.arrayBuffer());
        }
        if (buf && buf.byteLength > 0) {
          resolved = {
            buffer: buf,
            ext: extFromMime(extracted.mime_type, cand.mode),
            mode: cand.mode,
            model: cand.model,
            provider: "gemini",
            promptUsed: promptForCand,
          };
          break;
        }
      }
    }

    // Build base64 data URL for Image-to-Video / Reference-to-Video providers (Kie.ai & Agnes AI Video)
    let refDataUrl: string | null = null;
    if (activeRefFile && mode === "video") {
      try {
        const loadedForVideo = await loadReferencePart(
          path.join(dir, activeRefFile),
          "image",
          dir
        );
        refDataUrl = `data:${loadedForVideo.part.mime_type};base64,${loadedForVideo.part.data}`;
        loadedForVideo.cleanup?.();
      } catch {
        refDataUrl = null;
      }
    }

    // 1.5 Try reference-capable video APIs (Kie.ai Veo 3.1 & Agnes AI Video 2.5)
    // BEFORE triggering Consistency Guard or falling back to static images!
    const refFailureReasons: string[] = [];
    if (lastErrorMsg) refFailureReasons.push(`Gemini: ${lastErrorMsg}`);

    if (!resolved && mode === "video" && kieKey) {
      const kiePrompt = compactPrompt(
        body.prompt ?? "",
        body.title ?? "",
        "video",
        Boolean(refDataUrl),
        config.characterLockNote ?? ""
      );
      if (kiePrompt) {
        const kieOut = await tryKieAiVideo(
          kieCfg?.baseUrl || "https://api.kie.ai/api/v1",
          kieKey,
          kieCfg?.model || "veo-3-1",
          kiePrompt,
          skipSet,
          rateLimitedModels,
          refDataUrl
        );
        if (kieOut.result) {
          resolved = kieOut.result;
        } else if (kieOut.error) {
          lastErrorMsg = kieOut.error;
          refFailureReasons.push(`Kie.ai: ${kieOut.error}`);
        }
      }
    } else if (!resolved && mode === "video" && kieCfg && !kieKey) {
      refFailureReasons.push(
        "Kie.ai (Veo 3.1): Configured in Settings, but no API key is saved yet — add your Kie.ai key in Step 1 · Setup & Keys."
      );
    }

    if (!resolved && mode === "video" && agnesCfg && agnesKey) {
      const agnesVidPrompt = compactPrompt(
        body.prompt ?? "",
        body.title ?? "",
        "video",
        Boolean(refDataUrl),
        config.characterLockNote ?? ""
      );
      if (agnesVidPrompt) {
        const agnesVidOut = await tryAgnesAiVideo(
          agnesCfg.baseUrl,
          agnesKey,
          agnesVidPrompt,
          videoDuration,
          skipSet,
          rateLimitedModels,
          refDataUrl
        );
        if (agnesVidOut.result) {
          resolved = agnesVidOut.result;
        } else if (agnesVidOut.error) {
          const cleanErr = agnesVidOut.error.replace(/＄/g, "$");
          lastErrorMsg = cleanErr;
          refFailureReasons.push(`Agnes Video: ${cleanErr}`);
        }
      }
    }

    // CONSISTENCY GUARD: When a Primary/Scene Character Reference is attached and
    // ref-capable models (Gemini / Kie.ai / Agnes Video) didn't produce media, DO NOT silently fall back
    // to text-only providers (Agnes AI Image / Pexels) unless explicitly opted in!
    if (!resolved && activeRefFile && !allowTextOnlyFallback) {
      const detail =
        refFailureReasons.length > 0
          ? refFailureReasons.join(" | ")
          : lastErrorMsg || "rate limit / tier cap";
      const msg = `Consistency Guard paused generation: ref-capable visual models could not produce media for "${activeRefFile}" (${detail}). Text-only fallbacks could drift from your character. Copy scene prompts for Veo/Kling/Gemini web, upload clips manually, or allow text-only fallback for this run.`;
      await updatePipelineSceneState(folder, sceneNum, {
        visualStatus: "error",
        visualError: msg,
      });
      const logInfo = await writeProjectLog(folder, `scene${pad}-visual`, {
        title: "Consistency Guard Paused Fallback",
        endpoint: "POST /api/generate-visual",
        scene: sceneNum,
        error: msg,
        context: { activeRefFile, refFailureReasons, rateLimitedModels, mode },
      }).catch(() => null);
      return NextResponse.json(
        {
          error: msg,
          consistencyBlocked: true,
          refFile: activeRefFile,
          rateLimitedModels,
          logFile: logInfo?.fileName ?? null,
          logUrl: logInfo?.downloadUrl ?? null,
        },
        { status: 409 }
      );
    }

    // 2. Fallback to Agnes AI Image API (agnes-image-2.5-flash -> agnes-image-2.1-flash)
    if (!resolved && agnesCfg && agnesKey) {
      const agnesPrompt = compactPrompt(
        body.prompt ?? "",
        body.title ?? "",
        "image",
        false,
        config.characterLockNote ?? ""
      );
      if (agnesPrompt) {
        const agnesOut = await tryAgnesAiImage(
          agnesCfg.baseUrl,
          agnesKey,
          agnesPrompt,
          skipSet,
          rateLimitedModels
        );
        if (agnesOut.result) {
          resolved = agnesOut.result;
        } else if (agnesOut.error) {
          lastErrorMsg = agnesOut.error;
        }
      }
    }

    // 3. Fallback to Pexels Stock Portrait Video/Photo (if Pexels key configured)
    if (!resolved && keys.pexels) {
      const stockQuery = buildStockQuery(body.title ?? "", body.prompt ?? "");
      const pexelsOut = await tryPexelsStock(
        keys.pexels,
        stockQuery,
        mode === "video",
        settings.maxClipSizeMB
      );
      if (pexelsOut.result) {
        resolved = pexelsOut.result;
      } else if (pexelsOut.error) {
        lastErrorMsg = pexelsOut.error;
      }
    }

    if (!resolved) {
      const msg =
        lastErrorMsg ||
        "All configured visual providers (Gemini, Kie.ai, Agnes AI, Pexels) are rate-limited or unavailable.";
      await updatePipelineSceneState(folder, sceneNum, {
        visualStatus: "error",
        visualError: msg,
      });
      const logInfo = await writeProjectLog(folder, `scene${pad}-visual-err`, {
        title: "All Visual Providers Failed",
        endpoint: "POST /api/generate-visual",
        scene: sceneNum,
        error: msg,
        context: { mode, rateLimitedModels, refFailureReasons },
      }).catch(() => null);
      return NextResponse.json(
        {
          error: msg,
          rateLimitedModels,
          logFile: logInfo?.fileName ?? null,
          logUrl: logInfo?.downloadUrl ?? null,
        },
        { status: lastStatus >= 400 ? lastStatus : 429 }
      );
    }

    const fileName = `clip${pad}${resolved.ext}`;
    const targetPath = path.join(dir, fileName);
    await fsp.writeFile(/*turbopackIgnore: true*/ targetPath, resolved.buffer);
    removeOtherVisuals(dir, pad, fileName);

    const sizeMB = Number((resolved.buffer.byteLength / (1024 * 1024)).toFixed(2));
    await updatePipelineSceneState(folder, sceneNum, {
      visualStatus: "done",
      clipFile: fileName,
      visualError: undefined,
    });

    const usedFallback =
      resolved.provider !== "gemini" ||
      resolved.model !== primaryRequested ||
      rateLimitedModels.length > 0;

    return NextResponse.json({
      folder,
      scene: sceneNum,
      mode: resolved.mode,
      model: resolved.model,
      providerUsed: resolved.provider,
      fileName,
      sizeMB,
      durationSec: resolved.mode === "video" ? videoDuration : null,
      promptUsed: resolved.promptUsed,
      refUsed: {
        source:
          resolved.provider === "gemini" ||
          resolved.provider === "kie-ai" ||
          (resolved.provider === "agnes-ai" && resolved.mode === "video")
            ? refSource
            : "none",
        fileName:
          resolved.provider === "gemini" ||
          resolved.provider === "kie-ai" ||
          (resolved.provider === "agnes-ai" && resolved.mode === "video")
            ? activeRefFile
            : null,
      },
      rateLimitedModels,
      ...(usedFallback
        ? {
            fallbackFrom: primaryRequested,
            fallbackNotice: `Switched ${primaryRequested} → ${resolved.provider} (${resolved.model}) automatically.`,
          }
        : {}),
      skipped: false,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "AI visual generation failed" },
      { status: 500 }
    );
  } finally {
    refCleanup?.();
  }
}
