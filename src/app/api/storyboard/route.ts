import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { readApiKeysServerOnly, readAppSettings } from "@/lib/appSettings";
import { readDesignMd } from "@/lib/designMd";
import {
  readPipelineState,
  readProjectConfig,
  readProjectMetadata,
  readStoryboardScenes,
  saveProjectConfig,
  saveProjectMetadata,
  saveStoryboardScenes,
} from "@/lib/projectConfig";
import { DEFAULT_FOLDER } from "@/lib/themes";
import type {
  AudioSourceMode,
  ProjectMetadata,
  StoryboardScene,
  VisualSourceMode,
} from "@/lib/types";
import { calculateSceneBudget, scanBannedWords } from "@/lib/validators";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const LlmStoryboardSchema = z.object({
  titles: z.array(z.string()).min(1).max(5).default(["Generated Video"]),
  description: z.string().default(""),
  hashtags: z.array(z.string()).default([]),
  pinnedComment: z.string().optional(),
  scenes: z
    .array(
      z.object({
        scene: z.number().int().positive(),
        title: z.string().min(1),
        captions: z.string().min(1),
        voice_text_hindi: z.string().default(""),
        speaker: z.string().default("narrator"),
        imagePrompt: z.string().default(""),
        videoPrompt: z.string().default(""),
        durationSec: z.number().min(2).max(20).default(8),
      })
    )
    .min(1),
});

function parsePastedScriptToScenes(
  text: string,
  maxScenes: number,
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
    return {
      scene: idx + 1,
      title,
      captions: body,
      voice_text_hindi: body.replace(/\|/g, " "),
      speaker: "narrator",
      imagePrompt: `Vertical 9:16 stylized cinematic frame depicting: ${title}`,
      videoPrompt: `Smooth gentle camera motion on: ${title}, 9:16 vertical`,
      durationSec: 8,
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

async function callLlmProvider(
  provider: "gemini" | "groq" | "openai" | "anthropic",
  prompt: string,
  keys: Awaited<ReturnType<typeof readApiKeysServerOnly>>
): Promise<string> {
  if (provider === "gemini") {
    if (!keys.gemini) throw new Error("Gemini API key not configured in Settings.");
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(keys.gemini)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [{ parts: [{ text: prompt }] }],
          generationConfig: { responseMimeType: "application/json" },
        }),
      }
    );
    const json = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      error?: { message?: string };
    };
    if (!res.ok) throw new Error(json.error?.message || `Gemini HTTP ${res.status}`);
    return json.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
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
    const res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${keys.openai}`,
      },
      body: JSON.stringify({
        model: "gpt-4o-mini",
        response_format: { type: "json_object" },
        messages: [{ role: "user", content: prompt }],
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
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-api-key": keys.anthropic,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: "claude-3-5-sonnet-latest",
      max_tokens: 2048,
      messages: [{ role: "user", content: prompt }],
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
    const [settings, config, scenes, metadata, pipelineState] = await Promise.all([
      readAppSettings(),
      readProjectConfig(folder),
      readStoryboardScenes(folder),
      readProjectMetadata(folder),
      readPipelineState(folder),
    ]);
    const budget = calculateSceneBudget(settings, scenes.length || 1);
    return NextResponse.json({
      folder,
      config,
      scenes,
      metadata,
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
      provider?: "gemini" | "groq" | "openai" | "anthropic";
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
    const budgetCap = calculateSceneBudget(settings, 1);
    const requestedCount = Math.min(
      budgetCap.maxScenesAllowed,
      Math.max(1, Math.round(body.sceneCount ?? 6))
    );

    let scenes: StoryboardScene[] = [];
    let metadata: ProjectMetadata;

    if (body.mode === "paste_script") {
      if (!body.pastedScript?.trim()) {
        return NextResponse.json({ error: "Please paste a script first." }, { status: 400 });
      }
      scenes = parsePastedScriptToScenes(
        body.pastedScript,
        budgetCap.maxScenesAllowed,
        defaultVisual,
        defaultAudio,
        defaultVoiceId
      );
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
      const designMd = await readDesignMd(folder);
      const designContext = designMd
        ? `\nFollow these design guidelines from design.md (palette: ${designMd.colors.join(", ") || "default"}; fonts: ${designMd.fontMentions.join(", ") || "default"}):\n"""${designMd.content.slice(0, 1800)}"""\n`
        : "";

      const instruction = `You are a viral vertical video (YouTube Shorts / Instagram Reels 9:16) storyboard writer.
Safety mode: ${settings.audienceSafetyMode}.
Niche/style: ${body.nichePreset || "Travel & Story"}.
Language mode: ${body.languageMode || "auto_mix"}.${designContext}
Create EXACTLY ${requestedCount} scenes for this topic/prompt:
"""${promptText}"""

Return ONLY valid JSON matching this schema:
{
  "titles": ["3 catchy title options"],
  "description": "Short SEO description",
  "hashtags": ["#Shorts", "..."],
  "pinnedComment": "Engaging question for viewers",
  "scenes": [
    {
      "scene": 1,
      "title": "Short location/chapter title",
      "captions": "Short punchy display caption line 1|line 2 (pipe separated, Hinglish/English, max ${settings.maxWordsPerCaption} words per chunk)",
      "voice_text_hindi": "Natural Devanagari Hindi spoken script for TTS (or English if language mode is en)",
      "speaker": "narrator",
      "imagePrompt": "Vertical 9:16 visual prompt",
      "videoPrompt": "Camera & motion prompt for 5-10s vertical clip",
      "durationSec": 8
    }
  ]
}`;

      const raw = await callLlmProvider(provider, instruction, keys);
      const parsedJson = JSON.parse(extractJsonObject(raw));
      const validated = LlmStoryboardSchema.parse(parsedJson);

      scenes = validated.scenes.slice(0, budgetCap.maxScenesAllowed).map((s, idx) => ({
        scene: idx + 1,
        title: s.title,
        captions: s.captions,
        voice_text_hindi: s.voice_text_hindi || s.captions.replace(/\|/g, " "),
        speaker: s.speaker,
        imagePrompt: s.imagePrompt,
        videoPrompt: s.videoPrompt,
        durationSec: s.durationSec,
        visualSource: defaultVisual,
        audioSource: defaultAudio,
        voiceId: defaultVoiceId,
      }));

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
    const config = await saveProjectConfig(folder, {
      scriptSource: body.mode,
      nichePreset: body.nichePreset ?? "Indian Travel Tots",
      languageMode: body.languageMode ?? "auto_mix",
      defaultVisualSource: defaultVisual,
      defaultAudioSource: defaultAudio,
      defaultVoiceId,
    });

    const budget = calculateSceneBudget(settings, scenes.length);
    return NextResponse.json({ folder, scenes, metadata, config, budget });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to generate storyboard" },
      { status: 400 }
    );
  }
}

export async function PUT(req: Request) {
  try {
    const settings = await readAppSettings();
    const body = (await req.json()) as {
      folder: string;
      scenes: StoryboardScene[];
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
    const config = body.config
      ? await saveProjectConfig(folder, body.config)
      : await readProjectConfig(folder);

    return NextResponse.json({ folder, scenes: body.scenes, config, budget });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save storyboard" },
      { status: 400 }
    );
  }
}
