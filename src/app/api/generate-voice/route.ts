import fsp from "node:fs/promises";
import path from "node:path";
import { MsEdgeTTS, OUTPUT_FORMAT } from "msedge-tts";
import { NextResponse } from "next/server";
import { readAppSettings } from "@/lib/appSettings";
import { resolveProjectFolder } from "@/lib/project";
import { updatePipelineSceneState } from "@/lib/projectConfig";
import { probeDurationSeconds } from "@/lib/project";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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
    const text = (body.text || "").replace(/\|/g, ". ").trim();
    const voiceId = (body.voiceId || "hi-IN-MadhurNeural").trim();

    if (!folder || !Number.isFinite(sceneNum) || !text) {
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

    const tts = new MsEdgeTTS();
    await tts.setMetadata(voiceId, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3);
    const { audioStream } = tts.toStream(text);

    const chunks: Buffer[] = [];
    await new Promise<void>((resolve, reject) => {
      audioStream.on("data", (chunk: Buffer | Uint8Array) => {
        chunks.push(Buffer.from(chunk));
      });
      audioStream.on("end", () => resolve());
      audioStream.on("close", () => resolve());
      audioStream.on("error", (err: Error) => reject(err));
    });

    const audioBuffer = Buffer.concat(chunks);
    if (audioBuffer.length === 0) {
      throw new Error("TTS returned empty audio stream.");
    }

    const sizeMB = Number((audioBuffer.length / (1024 * 1024)).toFixed(2));
    if (sizeMB > settings.maxVoiceSizeMB) {
      throw new Error(
        `Generated audio (${sizeMB} MB) exceeds maxVoiceSizeMB (${settings.maxVoiceSizeMB} MB).`
      );
    }

    await fsp.writeFile(/*turbopackIgnore: true*/ filePath, audioBuffer);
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
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Voice generation failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
