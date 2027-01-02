import fsp from "node:fs/promises";
import path from "node:path";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import { NextResponse } from "next/server";
import { readAppSettings } from "@/lib/appSettings";
import { probeDurationSeconds, resolveProjectFolder } from "@/lib/project";
import { updatePipelineSceneState } from "@/lib/projectConfig";
import { removeFileQuietly } from "@/lib/validators";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const CONNECTION_TIMEOUT_MS = 25000;
const SYNTHESIS_TIMEOUT_MS = 90000;
const OUTER_GUARD_TIMEOUT_MS = 95000;
const RETRY_DELAY_MS = 800;

/**
 * Certain Microsoft Edge TTS voices (notably hi-IN-MadhurNeural and en-IN-PrabhatNeural)
 * occasionally close the WebSocket with 0 bytes / no turn.end on specific Hinglish phrasing,
 * while companion voices in the same locale (e.g. hi-IN-SwaraNeural / en-IN-NeerjaNeural)
 * synthesize the exact same sentence cleanly.
 */
const VOICE_FALLBACK_CHAIN: Record<string, string[]> = {
  "hi-IN-MadhurNeural": ["hi-IN-SwaraNeural", "en-IN-NeerjaNeural"],
  "hi-IN-SwaraNeural": ["en-IN-NeerjaNeural", "hi-IN-MadhurNeural"],
  "en-IN-PrabhatNeural": ["en-IN-NeerjaNeural", "hi-IN-SwaraNeural"],
  "en-IN-NeerjaNeural": ["hi-IN-SwaraNeural", "en-US-AriaNeural"],
  "en-US-GuyNeural": ["en-US-AriaNeural", "en-IN-NeerjaNeural"],
  "en-US-AriaNeural": ["en-IN-NeerjaNeural", "en-US-GuyNeural"],
};

function extractVoiceLocale(voiceId: string): string {
  const m = /^([a-z]{2}-[A-Z]{2})/.exec(voiceId);
  return m ? m[1] : "hi-IN";
}

function sanitizeAndEscapeForSsml(raw: string): string {
  const cleaned = raw
    .replace(/\|/g, ". ")
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, " ")
    .replace(/\p{Extended_Pictographic}/gu, " ")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\s+/g, " ")
    .trim();

  return cleaned
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function synthesizeOnce(ssmlSafeText: string, voiceId: string): Promise<Buffer> {
  const tts = new MsEdgeTTS({
    connectionTimeoutMs: CONNECTION_TIMEOUT_MS,
    synthesisTimeoutMs: SYNTHESIS_TIMEOUT_MS,
  });
  const voiceLocale = extractVoiceLocale(voiceId);

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await tts.setMetadata(
      voiceId,
      OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3,
      { voiceLocale }
    );

    const { audioStream } = tts.toStream(ssmlSafeText);
    const chunks: Buffer[] = [];

    const audioBuffer = await new Promise<Buffer>((resolve, reject) => {
      let settled = false;
      const finish = (err?: Error) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        if (err) {
          reject(err);
        } else {
          resolve(Buffer.concat(chunks));
        }
      };

      timer = setTimeout(() => {
        finish(new Error(`Edge TTS synthesis timed out after ${OUTER_GUARD_TIMEOUT_MS / 1000}s.`));
      }, OUTER_GUARD_TIMEOUT_MS);

      audioStream.on("data", (chunk: Buffer | Uint8Array) => {
        chunks.push(Buffer.from(chunk));
      });
      audioStream.once("end", () => finish());
      audioStream.once("error", (err: Error) => finish(err));
    });

    if (audioBuffer.length === 0) {
      throw new Error("TTS returned empty audio stream.");
    }
    return audioBuffer;
  } finally {
    if (timer) clearTimeout(timer);
    try {
      tts.close();
    } catch {
      // ignore close errors
    }
  }
}

async function synthesizeWithFallback(
  rawText: string,
  requestedVoiceId: string
): Promise<{ buffer: Buffer; voiceUsed: string; fallbackFrom?: string }> {
  const safeText = sanitizeAndEscapeForSsml(rawText);
  if (!safeText) {
    throw new Error("Narration text is empty after removing unsupported characters.");
  }

  const fallbacks = VOICE_FALLBACK_CHAIN[requestedVoiceId] ?? [
    "hi-IN-SwaraNeural",
    "en-IN-NeerjaNeural",
  ];
  const candidates = [requestedVoiceId, ...fallbacks.filter((v) => v !== requestedVoiceId)];

  let lastErr: Error | null = null;
  for (let i = 0; i < candidates.length; i++) {
    const voiceId = candidates[i];
    // Give the requested primary voice 2 tries; give each fallback voice 1 try
    const maxTries = i === 0 ? 2 : 1;
    for (let attempt = 1; attempt <= maxTries; attempt++) {
      try {
        const buffer = await synthesizeOnce(safeText, voiceId);
        return {
          buffer,
          voiceUsed: voiceId,
          ...(voiceId !== requestedVoiceId ? { fallbackFrom: requestedVoiceId } : {}),
        };
      } catch (err) {
        lastErr = err instanceof Error ? err : new Error(String(err));
        if (attempt < maxTries || i < candidates.length - 1) {
          await sleep(RETRY_DELAY_MS);
        }
      }
    }
  }

  throw lastErr ?? new Error("Voice synthesis failed across primary and fallback voices.");
}

export async function POST(req: Request) {
  try {
    const settings = await readAppSettings();
    const body = (await req.json()) as {
      folder: string;
      scene: number;
      text: string;
      voiceId?: string;
    };

    const folder = (body.folder || "").trim();
    const sceneNum = Number(body.scene);
    const rawText = (body.text || "").trim();
    const voiceId = (body.voiceId || "hi-IN-MadhurNeural").trim();

    if (!folder || !Number.isFinite(sceneNum) || !rawText) {
      return NextResponse.json(
        { error: "folder, scene, and text are required." },
        { status: 400 }
      );
    }

    const dir = resolveProjectFolder(folder);
    await fsp.mkdir(/*turbopackIgnore: true*/ dir, { recursive: true });

    const pad = String(sceneNum).padStart(2, "0");
    const fileName = `voice${pad}.mp3`;
    const filePath = path.join(dir, fileName);
    const tmpPath = `${filePath}.tmp-${Date.now()}`;

    const { buffer: audioBuffer, voiceUsed, fallbackFrom } =
      await synthesizeWithFallback(rawText, voiceId);

    const sizeMB = Number((audioBuffer.length / (1024 * 1024)).toFixed(2));
    if (sizeMB > settings.maxVoiceSizeMB) {
      throw new Error(
        `Generated audio (${sizeMB} MB) exceeds maxVoiceSizeMB (${settings.maxVoiceSizeMB} MB).`
      );
    }

    try {
      await fsp.writeFile(/*turbopackIgnore: true*/ tmpPath, audioBuffer);
      await fsp.rename(/*turbopackIgnore: true*/ tmpPath, filePath);
    } catch (ioErr) {
      removeFileQuietly(tmpPath);
      throw ioErr;
    }

    const durationSec = await probeDurationSeconds(filePath).catch(() => null);

    await updatePipelineSceneState(folder, sceneNum, {
      voiceStatus: "done",
      voiceFile: fileName,
      voiceError: undefined,
    });

    return NextResponse.json({
      folder,
      scene: sceneNum,
      voiceFile: fileName,
      sizeMB,
      durationSec,
      voiceId: voiceUsed,
      ...(fallbackFrom ? { fallbackFrom } : {}),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Voice generation failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
