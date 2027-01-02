import { readApiKeysServerOnly, readAppSettings, type ApiKeysStore, type AppSettings } from "./appSettings";
import {
  readMasterPlan,
  readPipelineState,
  readProjectConfig,
  readStoryboardScenes,
} from "./projectConfig";
import type { ExecutionManifest, ExecutionScenePayload, StoryboardScene } from "./types";

export interface ProviderCapability {
  id: string;
  label: string;
  role: "llm" | "image" | "video" | "tts";
  configured: boolean;
  supportsRefImage: boolean;
  supportsVision: boolean;
  maxClipDurationSec: number;
  aspectRatios: Array<"9:16" | "16:9" | "1:1">;
  note: string;
}

export interface ActiveApiCapabilities {
  providers: ProviderCapability[];
  maxClipDurationSec: number;
  supportedAspectRatios: Array<"9:16" | "16:9" | "1:1">;
  refLockedImageAvailable: boolean;
  refLockedVideoAvailable: boolean;
  preferredImageApi: string;
  preferredVideoApi: string;
  preferredTtsApi: string;
}

/**
 * Modular Adapter Registry (FR-1.2 & NFR Modularity):
 * Computes live generation constraints from the user's configured BYOK API keys.
 */
export function computeApiCapabilities(
  settings: AppSettings,
  keys: ApiKeysStore
): ActiveApiCapabilities {
  const custom = settings.customProviders ?? [];
  const customKeys = keys.customProviderKeys ?? {};

  const providers: ProviderCapability[] = [
    {
      id: "gemini",
      label: `Google Gemini (${settings.geminiModel})`,
      role: "llm",
      configured: Boolean(keys.gemini),
      supportsRefImage: true,
      supportsVision: true,
      maxClipDurationSec: 15,
      aspectRatios: ["9:16", "16:9", "1:1"],
      note: "Interactions API (Vision + Master Plan)",
    },
    {
      id: "groq",
      label: "Groq Llama 3.3 70B",
      role: "llm",
      configured: Boolean(keys.groq),
      supportsRefImage: false,
      supportsVision: false,
      maxClipDurationSec: 0,
      aspectRatios: ["9:16", "16:9", "1:1"],
      note: "Fast text-only fallback",
    },
    {
      id: "openai",
      label: "OpenAI GPT-4o mini",
      role: "llm",
      configured: Boolean(keys.openai),
      supportsRefImage: false,
      supportsVision: true,
      maxClipDurationSec: 0,
      aspectRatios: ["9:16", "16:9", "1:1"],
      note: "Vision + JSON storyboard",
    },
    {
      id: "anthropic",
      label: "Anthropic Claude 3.5 Sonnet",
      role: "llm",
      configured: Boolean(keys.anthropic),
      supportsRefImage: false,
      supportsVision: true,
      maxClipDurationSec: 0,
      aspectRatios: ["9:16", "16:9", "1:1"],
      note: "Vision + JSON storyboard",
    },
    {
      id: "gemini-image",
      label: "Gemini Nano Banana / Flash-Lite Image",
      role: "image",
      configured: Boolean(keys.gemini),
      supportsRefImage: true,
      supportsVision: false,
      maxClipDurationSec: 15,
      aspectRatios: ["9:16", "16:9", "1:1"],
      note: "Ref-locked 1K (Paid tier required if Free Tier limit=0)",
    },
    {
      id: "gemini-omni",
      label: "Gemini Omni 1.2 Flash (Video)",
      role: "video",
      configured: Boolean(keys.gemini),
      supportsRefImage: true,
      supportsVision: false,
      maxClipDurationSec: 10,
      aspectRatios: ["9:16", "16:9", "1:1"],
      note: "Ref-locked 3–10s clips",
    },
    {
      id: "free-edge-tts",
      label: "Microsoft Edge Neural TTS (Free)",
      role: "tts",
      configured: true,
      supportsRefImage: false,
      supportsVision: false,
      maxClipDurationSec: 60,
      aspectRatios: ["9:16", "16:9", "1:1"],
      note: "Hindi & English, companion-voice fallback",
    },
    {
      id: "pexels",
      label: "Pexels Stock Photos & Videos",
      role: "image",
      configured: Boolean(keys.pexels),
      supportsRefImage: false,
      supportsVision: false,
      maxClipDurationSec: 15,
      aspectRatios: ["9:16", "16:9", "1:1"],
      note: "Stock B-roll (not character-locked)",
    },
  ];

  for (const cp of custom) {
    const ready = Boolean(customKeys[cp.id]);
    const isAgnes = cp.baseUrl.toLowerCase().includes("agnes-ai.com") || cp.id.includes("agnes");
    const isKie = cp.baseUrl.toLowerCase().includes("api.kie.ai") || cp.id.includes("kie");
    providers.push({
      id: `custom:${cp.id}`,
      label: `${cp.label}${cp.model ? ` (${cp.model})` : ""}`,
      role: cp.role === "other" ? "llm" : cp.role,
      configured: ready,
      supportsRefImage: false,
      supportsVision: false,
      maxClipDurationSec: isKie ? 8 : isAgnes ? 10 : 10,
      aspectRatios: ["9:16", "16:9", "1:1"],
      note: isKie
        ? "Async /jobs/createTask video adapter"
        : isAgnes
        ? "OpenAI-compatible LLM + /images/generations"
        : "Custom OpenAI-compatible adapter",
    });
    if (isAgnes && ready) {
      providers.push({
        id: "agnes-image",
        label: "Agnes AI Image (agnes-image-2.5-flash)",
        role: "image",
        configured: true,
        supportsRefImage: false,
        supportsVision: false,
        maxClipDurationSec: 15,
        aspectRatios: ["9:16", "16:9", "1:1"],
        note: "Text-only image fallback (Consistency Guard enforced)",
      });
    }
  }

  const refLockedImageAvailable = Boolean(keys.gemini);
  const refLockedVideoAvailable = Boolean(keys.gemini);
  const hasKie = providers.some((p) => p.id === "custom:kie-ai" && p.configured);
  const hasAgnesImg = providers.some((p) => p.id === "agnes-image" && p.configured);

  return {
    providers,
    maxClipDurationSec: hasKie && !keys.gemini ? 8 : 10,
    supportedAspectRatios: ["9:16", "16:9", "1:1"],
    refLockedImageAvailable,
    refLockedVideoAvailable,
    preferredImageApi: keys.gemini
      ? "gemini-3.1-flash-lite-image"
      : hasAgnesImg
      ? "agnes-image-2.5-flash"
      : keys.pexels
      ? "pexels-stock-photo"
      : "manual_upload",
    preferredVideoApi: keys.gemini
      ? "gemini-omni-1.2-flash"
      : hasKie
      ? "kie-ai/veo-3-1"
      : keys.pexels
      ? "pexels-stock-video"
      : "manual_upload",
    preferredTtsApi: "free-edge-tts",
  };
}

export async function getActiveApiCapabilities(): Promise<ActiveApiCapabilities> {
  const [settings, keys] = await Promise.all([readAppSettings(), readApiKeysServerOnly()]);
  return computeApiCapabilities(settings, keys);
}

function resolveSceneTargetApi(
  scene: StoryboardScene,
  caps: ActiveApiCapabilities
): string {
  if (scene.targetApi) return scene.targetApi;
  if (scene.visualSource === "upload_video" || scene.visualSource === "upload_image_motion") {
    return "manual_upload";
  }
  return scene.visualSource === "ai_video_api"
    ? caps.preferredVideoApi
    : caps.preferredImageApi;
}

/**
 * FR-5.1 + Section 6 Master System Prompt Spec:
 * Builds the exact structured JSON execution manifest for a project.
 */
export async function buildExecutionManifest(folder: string): Promise<ExecutionManifest> {
  const [settings, keys, config, scenes, masterPlan, pipeline] = await Promise.all([
    readAppSettings(),
    readApiKeysServerOnly(),
    readProjectConfig(folder),
    readStoryboardScenes(folder),
    readMasterPlan(folder),
    readPipelineState(folder),
  ]);

  const caps = computeApiCapabilities(settings, keys);
  const globalAspect = config.aspectRatio ?? "9:16";
  const primaryRef = config.primaryRefFile ?? null;
  let cursor = 0;

  const execScenes: ExecutionScenePayload[] = scenes.map((s) => {
    const pState = pipeline.scenes[s.scene];
    const overrideRef = pState?.overrideRefFile ?? null;
    const activeRef = overrideRef ?? primaryRef;
    const refSource: "override" | "primary" | "none" = overrideRef
      ? "override"
      : primaryRef
      ? "primary"
      : "none";

    const sceneType: "image" | "video" =
      s.visualSource === "ai_video_api" || s.visualSource === "upload_video"
        ? "video"
        : "image";
    const dur = Math.max(2, Math.round(s.durationSec || 5));
    const start = cursor;
    cursor += dur;

    const titleOn = s.titleEnabled !== false;
    const captionOn = s.captionEnabled !== false;
    const narrationOn = s.narrationEnabled !== false;
    const audioOn = s.audioEnabled !== false;

    const visualPrompt =
      sceneType === "video"
        ? s.videoPrompt || s.imagePrompt || s.title
        : s.imagePrompt || s.videoPrompt || s.title;

    return {
      scene_id: s.scene,
      time_range:
        s.timeRange ||
        `${Math.floor(start / 60)}:${String(start % 60).padStart(2, "0")} – ${Math.floor(cursor / 60)}:${String(cursor % 60).padStart(2, "0")}`,
      camera_shot: s.cameraShot || `Shot ${s.scene}`,
      scene_type: sceneType,
      target_api: resolveSceneTargetApi(s, caps),
      aspect_ratio: s.aspectRatio ?? globalAspect,
      duration_sec: dur,
      visual_prompt: visualPrompt,
      character_ref_applied: Boolean(activeRef && (s.characterRefApplied ?? true)),
      reference_file: activeRef,
      reference_source: refSource,
      title: titleOn ? s.title : null,
      caption: captionOn ? s.captions : null,
      narration_script: narrationOn ? s.voice_text_hindi || s.captions : null,
      audio_cue: audioOn ? s.audioCue || config.nichePreset || null : null,
      custom_upload_ref: {
        visual: pState?.clipFile ?? null,
        audio: pState?.voiceFile ?? null,
      },
      layers: {
        title_enabled: titleOn,
        caption_enabled: captionOn,
        narration_enabled: narrationOn,
        audio_enabled: audioOn,
      },
    };
  });

  return {
    version: "1.0",
    folder,
    generated_at: new Date().toISOString(),
    global: {
      aspect_ratio: globalAspect,
      total_duration_sec: cursor,
      scene_count: execScenes.length,
      primary_reference: primaryRef,
      character_lock:
        masterPlan?.characterLockDetected || config.characterLockNote || "",
      format_and_style: masterPlan?.formatAndStyle || "",
      lighting_progression: masterPlan?.lightingProgression || "",
      music_source: config.musicSource,
      active_constraints: {
        max_clip_duration_sec: caps.maxClipDurationSec,
        supported_aspect_ratios: caps.supportedAspectRatios,
        ref_locked_image_available: caps.refLockedImageAvailable,
        ref_locked_video_available: caps.refLockedVideoAvailable,
      },
    },
    scenes: execScenes,
  };
}
