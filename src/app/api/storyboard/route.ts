import { execFile } from "node:child_process";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  readApiKeysServerOnly,
  readAppSettings,
  readCustomProviderSecretServerOnly,
  validateCustomBaseUrl,
  type AppSettings,
} from "@/lib/appSettings";
import { readDesignMd } from "@/lib/designMd";
import { computeApiCapabilities } from "@/lib/orchestrator";
import { resolveProjectFolder } from "@/lib/project";
import {
  readMasterPlan,
  readPipelineState,
  readProjectConfig,
  readProjectMetadata,
  readStoryboardScenes,
  saveMasterPlan,
  saveProjectConfig,
  saveProjectMetadata,
  saveStoryboardScenes,
} from "@/lib/projectConfig";
import { writeProjectLog } from "@/lib/projectLogs";
import { DEFAULT_FOLDER } from "@/lib/themes";
import type {
  AudioSourceMode,
  MasterPlanData,
  ProjectMetadata,
  StoryboardScene,
  VisualSourceMode,
} from "@/lib/types";
import {
  ALLOWED_EXTENSIONS,
  calculateSceneBudget,
  removeFileQuietly,
  scanBannedWords,
} from "@/lib/validators";

const execFileAsync = promisify(execFile);

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const IMAGE_EXTS: readonly string[] = ALLOWED_EXTENSIONS.image;

const LlmStoryboardSchema = z.object({
  titles: z.array(z.string()).min(1).max(5).default(["Generated Video"]),
  description: z.string().default(""),
  hashtags: z.array(z.string()).default([]),
  pinnedComment: z.string().optional(),
  masterPlan: z
    .object({
      formatAndStyle: z.string().default(""),
      characterLockDetected: z.string().default(""),
      conflictsFound: z.array(z.string()).default([]),
      lightingProgression: z.string().default(""),
      animationCues: z.string().default(""),
      unifiedMasterPrompt: z.string().default(""),
    })
    .optional(),
  scenes: z
    .array(
      z.object({
        scene: z.number().int().positive(),
        title: z.string().min(1),
        timeRange: z.string().optional(),
        cameraShot: z.string().optional(),
        captions: z.string().min(1),
        voice_text_hindi: z.string().default(""),
        speaker: z.string().default("narrator"),
        audio_cue: z.string().optional(),
        imagePrompt: z.string().default(""),
        videoPrompt: z.string().default(""),
        durationSec: z.number().min(2).max(20).default(5),
      })
    )
    .min(1),
});

function formatTimeRange(startSec: number, endSec: number): string {
  const fmt = (s: number) => {
    const safe = Math.max(0, Math.round(s));
    return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
  };
  return `${fmt(startSec)} – ${fmt(endSec)}`;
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
    default:
      return "image/png";
  }
}

async function loadRefImageBase64(
  folder: string,
  refFile: string
): Promise<{ mimeType: string; data: string; cleanup?: () => void } | null> {
  try {
    const dir = resolveProjectFolder(folder);
    const fullPath = path.join(dir, refFile);
    if (!fs.existsSync(/*turbopackIgnore: true*/ fullPath)) return null;

    const ext = path.extname(refFile).toLowerCase();
    if (IMAGE_EXTS.includes(ext)) {
      const buf = await fsp.readFile(/*turbopackIgnore: true*/ fullPath);
      return { mimeType: mimeFromExt(ext), data: buf.toString("base64") };
    }

    // Video primary ref -> extract 1 keyframe PNG once for lightweight vision inspection
    const tmpFrame = path.join(dir, `.sb-ref-${Date.now()}.png`);
    await execFileAsync(findBundledFfmpeg(), [
      "-y",
      "-ss",
      "0.5",
      "-i",
      fullPath,
      "-frames:v",
      "1",
      "-q:v",
      "2",
      tmpFrame,
    ]);
    const buf = await fsp.readFile(/*turbopackIgnore: true*/ tmpFrame);
    return {
      mimeType: "image/png",
      data: buf.toString("base64"),
      cleanup: () => removeFileQuietly(tmpFrame),
    };
  } catch {
    return null;
  }
}

function parsePastedScriptToScenes(
  text: string,
  maxScenes: number,
  perSceneSec: number,
  defaultVisual: VisualSourceMode,
  defaultAudio: AudioSourceMode,
  defaultVoiceId: string
): StoryboardScene[] {
  const blocks = text
    .split(/\n{2,}|(?=^Scene\s*\d+)/gim)
    .map((b) => b.trim())
    .filter(Boolean)
    .slice(0, maxScenes);

  return blocks.map((block, idx) => {
    const clean = block.replace(/^Scene\s*\d+[:.\-\s]*/i, "").trim();
    const lines = clean
      .split(/\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    const title = lines[0]?.slice(0, 60) || `Scene ${idx + 1}`;
    const body = lines.slice(1).join("|") || title;
    const start = idx * perSceneSec;
    return {
      scene: idx + 1,
      title,
      timeRange: formatTimeRange(start, start + perSceneSec),
      cameraShot: idx === 0 ? "Establishing Shot" : `Shot ${idx + 1}`,
      captions: body,
      voice_text_hindi: body.replace(/\|/g, " "),
      speaker: "narrator",
      imagePrompt: `Vertical 9:16 cinematic frame depicting: ${title}`,
      videoPrompt: `Smooth ${perSceneSec}s camera motion depicting: ${title}, 9:16 vertical`,
      durationSec: perSceneSec,
      visualSource: defaultVisual,
      audioSource: defaultAudio,
      voiceId: defaultVoiceId,
    };
  });
}

function extractJsonObject(raw: string): string {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(raw);
  const candidate = fenced ? fenced[1].trim() : raw.trim();
  const start = candidate.indexOf("{");
  const end = candidate.lastIndexOf("}");
  if (start >= 0 && end > start) {
    return candidate.slice(start, end + 1);
  }
  return candidate;
}

interface InteractionResponse {
  output_text?: string | null;
  steps?: Array<{
    type?: string;
    content?: Array<{ type?: string; text?: string }>;
  }>;
  error?: { message?: string };
}

function extractInteractionText(json: InteractionResponse): string {
  if (typeof json.output_text === "string" && json.output_text.trim()) {
    return json.output_text;
  }
  const steps = json.steps ?? [];
  const chunks: string[] = [];
  for (let i = steps.length - 1; i >= 0; i--) {
    const step = steps[i];
    if (step.type !== "model_output") {
      if (chunks.length > 0) break;
      continue;
    }
    const text = (step.content ?? [])
      .filter((c) => c.type === "text" && typeof c.text === "string")
      .map((c) => c.text ?? "")
      .join("");
    if (text) chunks.unshift(text);
  }
  return chunks.join("\n").trim();
}

async function callLlmProvider(
  provider: string,
  prompt: string,
  keys: Awaited<ReturnType<typeof readApiKeysServerOnly>>,
  settings: AppSettings,
  refImage?: { mimeType: string; data: string } | null
): Promise<string> {
  if (provider.startsWith("custom:")) {
    const id = provider.slice("custom:".length);
    const cfg = (settings.customProviders ?? []).find((p) => p.id === id);
    if (!cfg) throw new Error(`Custom provider "${id}" not found in Settings.`);
    const apiKey = await readCustomProviderSecretServerOnly(id);
    if (!apiKey) throw new Error(`No API key saved for ${cfg.label} in Settings.`);
    if (!cfg.model.trim()) throw new Error(`Model ID is required for ${cfg.label} in Settings.`);

    const base = validateCustomBaseUrl(cfg.baseUrl);
    const authHeaders: Record<string, string> =
      cfg.authStyle === "x-api-key"
        ? { "x-api-key": apiKey }
        : { Authorization: `Bearer ${apiKey}` };

    const res = await fetch(`${base}/chat/completions`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders },
      body: JSON.stringify({
        model: cfg.model.trim(),
        messages: [{ role: "user", content: prompt }],
      }),
    });
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      error?: { message?: string };
    };
    if (!res.ok) {
      throw new Error(json.error?.message || `${cfg.label} HTTP ${res.status}`);
    }
    const content = json.choices?.[0]?.message?.content ?? "";
    if (!content.trim()) {
      throw new Error(`${cfg.label} (${cfg.model}) returned an empty response.`);
    }
    return content;
  }

  if (provider === "gemini") {
    if (!keys.gemini) throw new Error("Gemini API key not configured in Settings.");
    const model = (settings.geminiModel || "gemini-3.5-flash-lite").trim();
    const inputPayload = refImage
      ? [
          { type: "image", mime_type: refImage.mimeType, data: refImage.data },
          { type: "text", text: prompt },
        ]
      : prompt;

    const res = await fetch("https://generativelanguage.googleapis.com/v1/interactions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": keys.gemini,
        "Api-Revision": "2026-05-20",
      },
      body: JSON.stringify({
        model,
        input: inputPayload,
        store: false,
      }),
    });
    const json = (await res.json()) as InteractionResponse;
    if (!res.ok) {
      throw new Error(json.error?.message || `Gemini HTTP ${res.status} (${model})`);
    }
    const text = extractInteractionText(json);
    if (!text) {
      throw new Error(`Gemini (${model}) returned an empty response.`);
    }
    return text;
  }

  if (provider === "groq") {
    if (!keys.groq) throw new Error("Groq API key not configured in Settings.");
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${keys.groq}`,
      },
      body: JSON.stringify({
        model: "llama-3.3-70b-versatile",
        response_format: { type: "json_object" },
        messages: [{ role: "user", content: prompt }],
      }),
    });
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      error?: { message?: string };
    };
    if (!res.ok) throw new Error(json.error?.message || `Groq HTTP ${res.status}`);
    return json.choices?.[0]?.message?.content ?? "";
  }

  if (provider === "openai") {
    if (!keys.openai) throw new Error("OpenAI API key not configured in Settings.");
    const messageContent = refImage
      ? [
          { type: "text", text: prompt },
          {
            type: "image_url",
            image_url: { url: `data:${refImage.mimeType};base64,${refImage.data}` },
          },
        ]
      : prompt;
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${keys.openai}`,
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        response_format: { type: "json_object" },
        messages: [{ role: "user", content: messageContent }],
      }),
    });
    const json = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      error?: { message?: string };
    };
    if (!res.ok) throw new Error(json.error?.message || `OpenAI HTTP ${res.status}`);
    return json.choices?.[0]?.message?.content ?? "";
  }

  if (!keys.anthropic) throw new Error("Anthropic API key not configured in Settings.");
  const anthropicContent = refImage
    ? [
        {
          type: "image",
          source: {
            type: "base64",
            media_type: refImage.mimeType,
            data: refImage.data,
          },
        },
        { type: "text", text: prompt },
      ]
    : prompt;
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": keys.anthropic,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: "claude-3-5-sonnet-latest",
      max_tokens: 4096,
      messages: [{ role: "user", content: anthropicContent }],
    }),
  });
  const json = (await res.json()) as {
    content?: Array<{ text?: string }>;
    error?: { message?: string };
  };
  if (!res.ok) throw new Error(json.error?.message || `Anthropic HTTP ${res.status}`);
  return json.content?.[0]?.text ?? "";
}

export async function GET(req: NextRequest) {
  try {
    const folder = req.nextUrl.searchParams.get("folder") || DEFAULT_FOLDER;
    const [settings, config, scenes, metadata, masterPlan, pipelineState] =
      await Promise.all([
        readAppSettings(),
        readProjectConfig(folder),
        readStoryboardScenes(folder),
        readProjectMetadata(folder),
        readMasterPlan(folder),
        readPipelineState(folder),
      ]);
    const budget = calculateSceneBudget(settings, scenes.length || 1);
    return NextResponse.json({
      folder,
      config,
      scenes,
      metadata,
      masterPlan,
      pipelineState,
      budget,
      settings,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load storyboard" },
      { status: 400 }
    );
  }
}

export async function POST(req: Request) {
  let refCleanup: (() => void) | undefined;
  try {
    const settings = await readAppSettings();
    const body = (await req.json()) as {
      folder: string;
      mode: "ai_prompt" | "paste_script";
      prompt?: string;
      pastedScript?: string;
      nichePreset?: string;
      languageMode?: "en" | "hi" | "hinglish" | "auto_mix";
      sceneCount?: number;
      targetTotalDurationSec?: number;
      aspectRatio?: "9:16" | "16:9" | "1:1";
      provider?: string;
      defaultVisualSource?: VisualSourceMode;
      defaultAudioSource?: AudioSourceMode;
      defaultVoiceId?: string;
    };

    const folder = (body.folder || "").trim();
    if (!folder) {
      return NextResponse.json({ error: "Project folder name is required." }, { status: 400 });
    }

    const defaultVisual = body.defaultVisualSource ?? "upload_video";
    const defaultAudio = body.defaultAudioSource ?? "free_tts";
    const defaultVoiceId = body.defaultVoiceId ?? "hi-IN-MadhurNeural";
    const aspectRatio: "9:16" | "16:9" | "1:1" =
      body.aspectRatio === "16:9" || body.aspectRatio === "1:1" ? body.aspectRatio : "9:16";
    const budgetCap = calculateSceneBudget(settings, 1);
    const requestedCount = Math.min(
      budgetCap.maxScenesAllowed,
      Math.max(1, Math.round(body.sceneCount ?? 4))
    );
    const targetTotalSec =
      typeof body.targetTotalDurationSec === "number" &&
      Number.isFinite(body.targetTotalDurationSec) &&
      body.targetTotalDurationSec >= 3
        ? Math.min(300, body.targetTotalDurationSec)
        : requestedCount * 5;
    const perSceneSec = Math.max(2, Math.min(20, Math.round(targetTotalSec / requestedCount)));

    let scenes: StoryboardScene[] = [];
    let metadata: ProjectMetadata;
    let masterPlan: MasterPlanData | null = null;
    let llmProviderUsed: string | undefined;
    let llmFallbackFrom: string | undefined;
    let refAnalyzed = false;

    const existingConfig = await readProjectConfig(folder);

    if (body.mode === "paste_script") {
      if (!body.pastedScript?.trim()) {
        return NextResponse.json({ error: "Please paste a script first." }, { status: 400 });
      }
      scenes = parsePastedScriptToScenes(
        body.pastedScript,
        budgetCap.maxScenesAllowed,
        perSceneSec,
        defaultVisual,
        defaultAudio,
        defaultVoiceId
      );
      masterPlan = {
        formatAndStyle: `${scenes.length * perSceneSec}s vertical 9:16 video`,
        characterLockDetected: existingConfig.characterLockNote ?? "",
        conflictsFound: [],
        conflictResolution: "reference",
        lightingProgression: "Natural scene progression",
        animationCues: "Smooth framing and consistent character continuity across all shots.",
        unifiedMasterPrompt: body.pastedScript.trim(),
        totalDurationSec: scenes.length * perSceneSec,
        sceneCount: scenes.length,
        analyzedRefFile: existingConfig.primaryRefFile,
        generatedAt: new Date().toISOString(),
      };
      metadata = {
        titles: [folder],
        description: body.pastedScript.slice(0, 200),
        hashtags: ["#Shorts", "#Reels", `#${folder.replace(/\s+/g, "")}`],
        aiDisclosureReminder:
          "Reminder: Mark 'Altered or synthetic content' on YouTube/Instagram if AI visuals or voices were used.",
        kidsSafetyNote:
          settings.audienceSafetyMode === "kids_safe"
            ? "Check YouTube 'Made for Kids' setting before publishing."
            : undefined,
        generatedAt: new Date().toISOString(),
      };
    } else {
      const promptText = (body.prompt || "").trim();
      if (!promptText) {
        return NextResponse.json({ error: "Please enter a story prompt." }, { status: 400 });
      }

      const provider =
        body.provider ??
        (settings.preferredLlmProvider === "paste_only"
          ? "gemini"
          : settings.preferredLlmProvider);
      const keys = await readApiKeysServerOnly();
      const caps = computeApiCapabilities(settings, keys);
      const designMd = await readDesignMd(folder);

      // Load actual Primary Character Reference bytes so vision-capable LLMs SEE the character!
      const refImage = existingConfig.primaryRefFile
        ? await loadRefImageBase64(folder, existingConfig.primaryRefFile)
        : null;
      if (refImage) {
        refCleanup = refImage.cleanup;
        refAnalyzed = true;
      }

      const designContext = designMd
        ? `\nFollow these design guidelines from design.md (palette: ${designMd.colors.join(", ") || "default"}; fonts: ${designMd.fontMentions.join(", ") || "default"}):\n"""${designMd.content.slice(0, 1200)}"""\n`
        : "";

      const refInstruction = refImage
        ? `\nCRITICAL — ATTACHED PRIMARY CHARACTER REFERENCE IMAGE:
1. Carefully inspect the ATTACHED reference image FIRST (hair, face, clothing colors, pants, boots/shoes, toy/prop colors, art style, shading, proportions).
2. If the user's story text describes ANY clothing/boot/prop/color/style detail that CONFLICTS with the attached reference image, the ATTACHED REFERENCE WINS! Explicitly list every discrepancy inside masterPlan.conflictsFound (e.g. "Text says yellow raincoat & red cart; reference shows red hooded raincoat & blue toy car — locked to reference.").
3. Copy the EXACT visual traits from the attached reference into masterPlan.characterLockDetected AND stamp them identically into EVERY scene's imagePrompt and videoPrompt so zero drift occurs across shots.${
            existingConfig.characterLockNote?.trim()
              ? `\nUser's existing note (supplemental): "${existingConfig.characterLockNote.trim()}"`
              : ""
          }\n`
        : existingConfig.characterLockNote?.trim()
        ? `\nCharacter Lock Note (stamp into EVERY scene prompt): "${existingConfig.characterLockNote.trim()}"\n`
        : "";

      const instruction = `You are an expert AI video generation director and vertical Shorts/Reels storyboard architect.
Safety mode: ${settings.audienceSafetyMode}.
Niche/style: ${body.nichePreset || "Cinematic Storytelling"}.
Language mode: ${body.languageMode || "auto_mix"}.${designContext}${refInstruction}
Expand the user's story idea into ONE cohesive **Master Video Plan** totaling ${targetTotalSec} seconds split into EXACTLY ${requestedCount} sequential scenes (~${perSceneSec}s each, vertical 9:16).

User's story/prompt:
"""${promptText}"""

Return ONLY valid JSON matching this EXACT schema (no markdown outside JSON):
{
  "titles": ["3 catchy title options"],
  "description": "Short SEO description",
  "hashtags": ["#Shorts", "..."],
  "pinnedComment": "Engaging question for viewers",
  "masterPlan": {
    "formatAndStyle": "Concise global art style, format, fps, textures, color grading",
    "characterLockDetected": "Exact locked character appearance, clothes, colors, props, proportions (FROM ATTACHED REFERENCE if provided!)",
    "conflictsFound": ["List each mismatch between user text and attached reference, or empty array if none"],
    "lightingProgression": "How lighting/mood transitions across the ${targetTotalSec}s sequence",
    "animationCues": "Secondary motion, consistency rules, zero morphing cues",
    "unifiedMasterPrompt": "Complete, ready-to-paste unified ${targetTotalSec}s master prompt covering format, character lock, lighting arc, shot-by-shot breakdown, and quality cues"
  },
  "scenes": [
    {
      "scene": 1,
      "title": "Short chapter/shot title",
      "timeRange": "0:00 – 0:0${perSceneSec}",
      "cameraShot": "e.g. Low-Angle Rear Tracking Shot",
      "captions": "Short punchy display caption line 1|line 2 (pipe separated, max ${settings.maxWordsPerCaption} words per beat)",
      "voice_text_hindi": "Natural spoken script matching language mode (keep TTS-friendly, no emojis)",
      "speaker": "narrator",
      "audio_cue": "Mood/music/SFX cue for this scene (e.g. soft rainy piano, gentle puddle splash)",
      "imagePrompt": "Self-contained ${aspectRatio} image prompt stamping Global Style + exact Character Lock traits + this shot's angle + this shot's lighting stage",
      "videoPrompt": "Self-contained ${perSceneSec}s ${aspectRatio} video prompt stamping Global Style + exact Character Lock traits + camera movement + action + lighting stage",
      "durationSec": ${perSceneSec}
    }
  ]
}`;

      // Prefer vision-capable providers first when an image reference is attached!
      const llmCandidates: string[] = [];
      const addIfReady = (id: string, ready: boolean) => {
        if (ready && !llmCandidates.includes(id)) llmCandidates.push(id);
      };
      if (refImage) {
        if (provider === "gemini" && keys.gemini) addIfReady("gemini", true);
        if (provider === "openai" && keys.openai) addIfReady("openai", true);
        if (provider === "anthropic" && keys.anthropic) addIfReady("anthropic", true);
        addIfReady("gemini", Boolean(keys.gemini));
        addIfReady("openai", Boolean(keys.openai));
        addIfReady("anthropic", Boolean(keys.anthropic));
      }
      addIfReady(provider, true);
      addIfReady("gemini", Boolean(keys.gemini));
      addIfReady("groq", Boolean(keys.groq));
      addIfReady("openai", Boolean(keys.openai));
      addIfReady("anthropic", Boolean(keys.anthropic));
      for (const cp of settings.customProviders ?? []) {
        if (cp.role !== "llm") continue;
        if (keys.customProviderKeys?.[cp.id]) addIfReady(`custom:${cp.id}`, true);
      }

      const isRateLimitErr = (err: unknown): boolean => {
        const msg = (err instanceof Error ? err.message : String(err)).toLowerCase();
        return (
          msg.includes("429") ||
          msg.includes("503") ||
          msg.includes("rate limit") ||
          msg.includes("quota") ||
          msg.includes("limit: 0") ||
          msg.includes("resource_exhausted") ||
          msg.includes("overloaded") ||
          msg.includes("too many requests") ||
          msg.includes("not configured") ||
          msg.includes("no api key")
        );
      };

      const isVisionCapable = (id: string) =>
        id === "gemini" || id === "openai" || id === "anthropic";

      let raw = "";
      let providerUsed = provider;
      let lastLlmErr: Error | null = null;
      for (const cand of llmCandidates) {
        try {
          raw = await callLlmProvider(
            cand,
            instruction,
            keys,
            settings,
            isVisionCapable(cand) ? refImage : null
          );
          providerUsed = cand;
          refAnalyzed = Boolean(refImage && isVisionCapable(cand));
          lastLlmErr = null;
          break;
        } catch (err) {
          lastLlmErr = err instanceof Error ? err : new Error(String(err));
          if (!isRateLimitErr(lastLlmErr)) {
            throw lastLlmErr;
          }
        }
      }
      if (lastLlmErr || !raw) {
        throw lastLlmErr ?? new Error("All configured LLM providers are currently rate-limited.");
      }
      llmProviderUsed = providerUsed;
      if (providerUsed !== provider) {
        llmFallbackFrom = provider;
      }

      const parsedJson = JSON.parse(extractJsonObject(raw));
      const validated = LlmStoryboardSchema.parse(parsedJson);

      scenes = validated.scenes.slice(0, budgetCap.maxScenesAllowed).map((s, idx) => {
        const start = idx * perSceneSec;
        const clampedDur = Math.min(caps.maxClipDurationSec || 10, perSceneSec);
        return {
          scene: idx + 1,
          title: s.title,
          timeRange: s.timeRange || formatTimeRange(start, start + clampedDur),
          cameraShot: s.cameraShot || `Shot ${idx + 1}`,
          aspectRatio,
          captions: s.captions,
          voice_text_hindi: s.voice_text_hindi || s.captions.replace(/\|/g, " "),
          speaker: s.speaker,
          audioCue: s.audio_cue || "",
          imagePrompt: s.imagePrompt,
          videoPrompt: s.videoPrompt,
          durationSec: clampedDur,
          visualSource: defaultVisual,
          audioSource: defaultAudio,
          voiceId: defaultVoiceId,
          titleEnabled: true,
          captionEnabled: true,
          narrationEnabled: defaultAudio !== "silent",
          audioEnabled: defaultAudio !== "silent",
          targetApi:
            defaultVisual === "ai_video_api"
              ? caps.preferredVideoApi
              : defaultVisual === "ai_image_motion"
              ? caps.preferredImageApi
              : "manual_upload",
          characterRefApplied: Boolean(refAnalyzed || existingConfig.primaryRefFile),
        };
      });

      const mp = validated.masterPlan;
      masterPlan = {
        formatAndStyle: mp?.formatAndStyle || "",
        characterLockDetected: mp?.characterLockDetected || existingConfig.characterLockNote || "",
        conflictsFound: mp?.conflictsFound ?? [],
        conflictResolution: "reference",
        lightingProgression: mp?.lightingProgression || "",
        animationCues: mp?.animationCues || "",
        unifiedMasterPrompt: mp?.unifiedMasterPrompt || promptText,
        totalDurationSec: scenes.length * perSceneSec,
        sceneCount: scenes.length,
        analyzedRefFile: refAnalyzed ? existingConfig.primaryRefFile : undefined,
        generatedAt: new Date().toISOString(),
      };

      metadata = {
        titles: validated.titles,
        description: validated.description,
        hashtags: validated.hashtags,
        pinnedComment: validated.pinnedComment,
        aiDisclosureReminder:
          "Reminder: Mark 'Altered or synthetic content' on YouTube/Instagram if AI visuals or voices were used.",
        kidsSafetyNote:
          settings.audienceSafetyMode === "kids_safe"
            ? "Check YouTube 'Made for Kids' setting before publishing."
            : undefined,
        generatedAt: new Date().toISOString(),
      };
    }

    const scan = scanBannedWords(
      scenes.flatMap((s) => [s.title, s.captions, s.voice_text_hindi]),
      settings
    );
    if (!scan.clean) {
      return NextResponse.json(
        {
          error: `Blocked by banned-word filter: ${scan.hits.join(", ")}. Adjust prompt or Settings.`,
        },
        { status: 400 }
      );
    }

    await saveStoryboardScenes(folder, scenes);
    await saveProjectMetadata(folder, metadata);
    if (masterPlan) {
      await saveMasterPlan(folder, masterPlan);
    }

    // Cache detected Character Lock into project-config.json once so we never re-pay vision analysis!
    const configPatch: Record<string, unknown> = {
      scriptSource: body.mode,
      nichePreset: body.nichePreset ?? "Cinematic Storytelling",
      languageMode: body.languageMode ?? "auto_mix",
      defaultVisualSource: defaultVisual,
      defaultAudioSource: defaultAudio,
      defaultVoiceId,
      aspectRatio,
    };
    if (masterPlan?.characterLockDetected?.trim()) {
      configPatch.characterLockNote = masterPlan.characterLockDetected
        .trim()
        .slice(0, 180);
    }
    const config = await saveProjectConfig(folder, configPatch);

    const budget = calculateSceneBudget(settings, scenes.length);
    return NextResponse.json({
      folder,
      scenes,
      metadata,
      masterPlan,
      config,
      budget,
      refAnalyzed,
      ...(llmFallbackFrom
        ? { providerUsed: llmProviderUsed, fallbackFrom: llmFallbackFrom }
        : {}),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to generate master plan";
    const safeFolder = "general";
    const logInfo = await writeProjectLog(safeFolder, "storyboard-error", {
      title: "Storyboard / Master Plan Generation Failed",
      endpoint: "POST /api/storyboard",
      error: message,
    }).catch(() => null);
    return NextResponse.json(
      {
        error: message,
        logFile: logInfo?.fileName ?? null,
        logUrl: logInfo?.downloadUrl ?? null,
      },
      { status: 400 }
    );
  } finally {
    refCleanup?.();
  }
}

export async function PUT(req: Request) {
  try {
    const settings = await readAppSettings();
    const body = (await req.json()) as {
      folder: string;
      scenes: StoryboardScene[];
      masterPlan?: MasterPlanData | null;
      config?: Record<string, unknown>;
    };
    const folder = (body.folder || "").trim();
    if (!folder || !Array.isArray(body.scenes)) {
      return NextResponse.json({ error: "folder and scenes are required." }, { status: 400 });
    }

    const budget = calculateSceneBudget(settings, body.scenes.length);
    if (budget.overBudget) {
      return NextResponse.json({ error: budget.message, budget }, { status: 400 });
    }

    const scan = scanBannedWords(
      body.scenes.flatMap((s) => [s.title, s.captions, s.voice_text_hindi]),
      settings
    );
    if (!scan.clean) {
      return NextResponse.json(
        { error: `Blocked by banned-word filter: ${scan.hits.join(", ")}` },
        { status: 400 }
      );
    }

    await saveStoryboardScenes(folder, body.scenes);
    if (body.masterPlan) {
      await saveMasterPlan(folder, body.masterPlan);
    }
    const config = body.config
      ? await saveProjectConfig(folder, body.config)
      : await readProjectConfig(folder);

    return NextResponse.json({
      folder,
      scenes: body.scenes,
      masterPlan: body.masterPlan ?? (await readMasterPlan(folder)),
      config,
      budget,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save storyboard" },
      { status: 400 }
    );
  }
}
