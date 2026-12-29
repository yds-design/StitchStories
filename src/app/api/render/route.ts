import { spawn } from "node:child_process";
import path from "node:path";
import { readAppSettings } from "@/lib/appSettings";
import { clampFontScale, resolveProjectFolder } from "@/lib/project";
import { getRenderStatus, writeRenderStatus } from "@/lib/renderStatus";
import {
  DEFAULT_CAPTION_FONT_SCALE,
  DEFAULT_CAPTION_STYLE,
  DEFAULT_MOTION_STYLE,
  DEFAULT_MUSIC_VOLUME,
  DEFAULT_SLOW_MO,
  DEFAULT_STYLE_SEED,
  DEFAULT_TITLE_FONT_SCALE,
  DEFAULT_TITLE_STYLE,
} from "@/lib/themes";
import type {
  CaptionSourceColumn,
  CaptionStylePreset,
  ClipAudioMode,
  MotionStylePreset,
  QualityPreset,
  TitleStylePreset,
} from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  let body: {
    folder?: string;
    slowMo?: number;
    musicVolume?: number;
    captionColumn?: CaptionSourceColumn;
    captionStyle?: CaptionStylePreset;
    titleStyle?: TitleStylePreset;
    motionStyle?: MotionStylePreset;
    titleFontScale?: number;
    captionFontScale?: number;
    styleSeed?: number;
    clipAudioMode?: ClipAudioMode;
    qualityPreset?: QualityPreset;
    stylePackId?: string;
    includeScenes?: number[];
    concurrency?: number;
  };

  try {
    body = await req.json();
  } catch {
    return new Response(JSON.stringify({ error: "Invalid JSON body" }), {
      status: 400,
      headers: { "Content-Type": "application/json" },
    });
  }

  const folder = (body.folder ?? "").trim();
  try {
    resolveProjectFolder(folder);
  } catch (err) {
    return new Response(
      JSON.stringify({ error: err instanceof Error ? err.message : "Invalid folder" }),
      { status: 400, headers: { "Content-Type": "application/json" } }
    );
  }

  // Prevent starting a duplicate render if one is already running for this folder
  const existing = await getRenderStatus(folder);
  if (
    existing.status === "queued" ||
    existing.status === "bundling" ||
    existing.status === "rendering"
  ) {
    return new Response(
      JSON.stringify({
        error: `A render for "${folder}" is already in progress (${existing.progress}%).`,
        status: existing,
      }),
      { status: 409, headers: { "Content-Type": "application/json" } }
    );
  }

  const slowMo =
    typeof body.slowMo === "number" && Number.isFinite(body.slowMo) && body.slowMo > 0
      ? body.slowMo
      : DEFAULT_SLOW_MO;
  const musicVolume =
    typeof body.musicVolume === "number" && Number.isFinite(body.musicVolume) && body.musicVolume >= 0
      ? Math.min(1, body.musicVolume)
      : DEFAULT_MUSIC_VOLUME;
  const captionColumn: CaptionSourceColumn =
    body.captionColumn === "auto" ||
    body.captionColumn === "voice_text_hindi" ||
    body.captionColumn === "title"
      ? body.captionColumn
      : "captions";
  const captionStyle: CaptionStylePreset =
    body.captionStyle === "editorial" ||
    body.captionStyle === "neon_pop" ||
    body.captionStyle === "handwritten" ||
    body.captionStyle === "glass"
      ? body.captionStyle
      : DEFAULT_CAPTION_STYLE;
  const titleStyle: TitleStylePreset =
    body.titleStyle === "editorial_stamp" ||
    body.titleStyle === "postcard_ribbon" ||
    body.titleStyle === "poster_stack" ||
    body.titleStyle === "glass_capsule"
      ? body.titleStyle
      : DEFAULT_TITLE_STYLE;
  const settings = await readAppSettings();
  const motionStyle: MotionStylePreset =
    body.motionStyle === "fade_in_out" ||
    body.motionStyle === "slice_in_out" ||
    body.motionStyle === "rise_fade" ||
    body.motionStyle === "pop_bounce" ||
    body.motionStyle === "slide_sweep" ||
    body.motionStyle === "stamp_drop" ||
    body.motionStyle === "wipe_reveal" ||
    body.motionStyle === "split_curtain"
      ? body.motionStyle
      : DEFAULT_MOTION_STYLE;
  const clipAudioMode: ClipAudioMode =
    body.clipAudioMode === "duck" || body.clipAudioMode === "keep"
      ? body.clipAudioMode
      : "mute";
  const qualityPreset: QualityPreset =
    body.qualityPreset === "compact" ||
    body.qualityPreset === "balanced" ||
    body.qualityPreset === "high"
      ? body.qualityPreset
      : settings.qualityPreset;
  const titleFontScale = clampFontScale(body.titleFontScale, DEFAULT_TITLE_FONT_SCALE);
  const captionFontScale = clampFontScale(body.captionFontScale, DEFAULT_CAPTION_FONT_SCALE);
  const styleSeed =
    typeof body.styleSeed === "number" && Number.isFinite(body.styleSeed)
      ? Math.floor(body.styleSeed)
      : DEFAULT_STYLE_SEED;
  const concurrency =
    typeof body.concurrency === "number" && body.concurrency >= 1
      ? Math.min(8, Math.floor(body.concurrency))
      : 3;

  await writeRenderStatus(folder, {
    status: "queued",
    progress: 0,
    stage: "Starting render job…",
    currentFrame: 0,
    totalFrames: 0,
    startedAt: new Date().toISOString(),
    error: null,
  });

  const tsxCli = path.join(process.cwd(), "node_modules", "tsx", "dist", "cli.mjs");
  const scriptPath = path.join(process.cwd(), "scripts", "render.ts");

  const args = [
    tsxCli,
    scriptPath,
    "--folder",
    folder,
    "--slow-mo",
    String(slowMo),
    "--music-volume",
    String(musicVolume),
    "--caption-column",
    captionColumn,
    "--caption-style",
    captionStyle,
    "--title-style",
    titleStyle,
    "--motion-style",
    motionStyle,
    "--title-font-scale",
    String(titleFontScale),
    "--caption-font-scale",
    String(captionFontScale),
    "--style-seed",
    String(styleSeed),
    "--clip-audio-mode",
    clipAudioMode,
    "--quality-preset",
    qualityPreset,
    ...(body.stylePackId ? ["--style-pack-id", body.stylePackId] : []),
    ...(Array.isArray(body.includeScenes) && body.includeScenes.length > 0
      ? ["--include-scenes", body.includeScenes.join(",")]
      : []),
    "--concurrency",
    String(concurrency),
  ];

  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    start(controller) {
      let closed = false;
      const send = (event: Record<string, unknown>) => {
        if (closed) return;
        try {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
        } catch {
          closed = true;
        }
      };

      const child = spawn(process.execPath, args, {
        cwd: process.cwd(),
        stdio: ["ignore", "pipe", "pipe"],
        env: process.env,
      });

      const handleLine = (line: string, isErr = false) => {
        const trimmed = line.trim();
        if (!trimmed) return;
        if (trimmed.startsWith("PROGRESS:")) {
          const progress = Number.parseInt(trimmed.slice("PROGRESS:".length), 10);
          if (Number.isFinite(progress)) {
            send({ type: "progress", progress });
            return;
          }
        }
        if (trimmed.startsWith("SAVED:")) {
          send({
            type: "saved",
            outputPath: trimmed.slice("SAVED:".length).trim(),
            downloadUrl: `/api/media?source=out&folder=${encodeURIComponent(folder)}&file=final_video.mp4&download=1`,
            previewUrl: `/api/media?source=out&folder=${encodeURIComponent(folder)}&file=final_video.mp4`,
          });
          return;
        }
        send({ type: isErr ? "stderr" : "log", message: trimmed });
      };

      let stdoutBuf = "";
      child.stdout.on("data", (chunk: Buffer) => {
        stdoutBuf += chunk.toString();
        const lines = stdoutBuf.split(/\r?\n/);
        stdoutBuf = lines.pop() ?? "";
        lines.forEach((l) => handleLine(l, false));
      });

      let stderrBuf = "";
      child.stderr.on("data", (chunk: Buffer) => {
        stderrBuf += chunk.toString();
        const lines = stderrBuf.split(/\r?\n/);
        stderrBuf = lines.pop() ?? "";
        lines.forEach((l) => handleLine(l, true));
      });

      child.on("error", (err) => {
        send({ type: "error", message: err.message });
        if (!closed) {
          closed = true;
          controller.close();
        }
      });

      child.on("close", (code) => {
        if (stdoutBuf) handleLine(stdoutBuf, false);
        if (stderrBuf) handleLine(stderrBuf, true);
        send({ type: "done", code: code ?? 1 });
        if (!closed) {
          closed = true;
          controller.close();
        }
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
