import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { readAppSettings } from "@/lib/appSettings";
import { resolveProjectFolder } from "@/lib/project";
import { updatePipelineSceneState } from "@/lib/projectConfig";
import {
  ALLOWED_EXTENSIONS,
  removeFileQuietly,
  validateUploadedFile,
} from "@/lib/validators";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type SceneMediaKind = "video" | "voice";

function getExtsForKind(kind: SceneMediaKind): readonly string[] {
  return kind === "video" ? ALLOWED_EXTENSIONS.video : ALLOWED_EXTENSIONS.audio;
}

async function removeExistingStemFiles(
  dir: string,
  stem: string,
  exts: readonly string[],
  keepFileName?: string
): Promise<string[]> {
  const removed: string[] = [];
  if (!fs.existsSync(/*turbopackIgnore: true*/ dir)) return removed;
  const entries = await fsp.readdir(/*turbopackIgnore: true*/ dir);
  const lowerStem = stem.toLowerCase();

  for (const entry of entries) {
    if (keepFileName && entry === keepFileName) continue;
    const ext = path.extname(entry).toLowerCase();
    const base = path.basename(entry, path.extname(entry)).toLowerCase();
    if (base === lowerStem && exts.includes(ext)) {
      removeFileQuietly(path.join(dir, entry));
      removed.push(entry);
    }
  }
  return removed;
}

export async function POST(req: Request) {
  try {
    const settings = await readAppSettings();
    const formData = await req.formData();

    const folder = String(formData.get("folder") ?? "").trim();
    const sceneNum = Number.parseInt(String(formData.get("scene") ?? ""), 10);
    const kindRaw = String(formData.get("kind") ?? "").trim();
    const file = formData.get("file");

    if (!folder || !Number.isFinite(sceneNum) || sceneNum <= 0) {
      return NextResponse.json(
        { error: "Valid folder and scene number are required." },
        { status: 400 }
      );
    }
    if (kindRaw !== "video" && kindRaw !== "voice") {
      return NextResponse.json(
        { error: 'kind must be "video" or "voice".' },
        { status: 400 }
      );
    }
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No file provided." }, { status: 400 });
    }

    const kind: SceneMediaKind = kindRaw;
    const ext = path.extname(file.name).toLowerCase();
    const allowedExts = getExtsForKind(kind);

    if (!allowedExts.includes(ext)) {
      return NextResponse.json(
        {
          error: `Unsupported ${kind} format "${ext || "unknown"}". Allowed: ${allowedExts.join(", ")}`,
        },
        { status: 400 }
      );
    }

    const dir = resolveProjectFolder(folder);
    await fsp.mkdir(/*turbopackIgnore: true*/ dir, { recursive: true });

    const pad = String(sceneNum).padStart(2, "0");
    const stem = kind === "video" ? `clip${pad}` : `voice${pad}`;
    const targetFileName = `${stem}${ext}`;
    const targetPath = path.join(dir, targetFileName);
    const tmpPath = `${targetPath}.upload-${Date.now()}.tmp`;

    const arrayBuf = await file.arrayBuffer();
    await fsp.writeFile(/*turbopackIgnore: true*/ tmpPath, Buffer.from(arrayBuf));

    const check = await validateUploadedFile(tmpPath, targetFileName, settings);
    if (!check.ok) {
      removeFileQuietly(tmpPath);
      return NextResponse.json(
        { error: check.error ?? "Uploaded file failed validation." },
        { status: 400 }
      );
    }

    // Remove older files for the same stem (e.g. replace old voice02.mp3 when uploading voice02.m4a)
    await removeExistingStemFiles(dir, stem, allowedExts, targetFileName);
    await fsp.rename(/*turbopackIgnore: true*/ tmpPath, targetPath);

    await updatePipelineSceneState(
      folder,
      sceneNum,
      kind === "video"
        ? { visualStatus: "done", clipFile: targetFileName, visualError: undefined }
        : { voiceStatus: "done", voiceFile: targetFileName, voiceError: undefined }
    );

    return NextResponse.json({
      folder,
      scene: sceneNum,
      kind,
      fileName: targetFileName,
      sizeMB: check.sizeMB,
      durationSec: check.durationSec ?? null,
      warnings: check.warnings,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Scene media upload failed" },
      { status: 400 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const folder = (sp.get("folder") ?? "").trim();
    const sceneNum = Number.parseInt(sp.get("scene") ?? "", 10);
    const kindRaw = (sp.get("kind") ?? "").trim();

    if (!folder || !Number.isFinite(sceneNum) || sceneNum <= 0) {
      return NextResponse.json(
        { error: "Valid folder and scene number are required." },
        { status: 400 }
      );
    }
    if (kindRaw !== "video" && kindRaw !== "voice") {
      return NextResponse.json(
        { error: 'kind must be "video" or "voice".' },
        { status: 400 }
      );
    }

    const kind: SceneMediaKind = kindRaw;
    const dir = resolveProjectFolder(folder);
    const pad = String(sceneNum).padStart(2, "0");
    const stem = kind === "video" ? `clip${pad}` : `voice${pad}`;
    const removed = await removeExistingStemFiles(dir, stem, getExtsForKind(kind));

    await updatePipelineSceneState(
      folder,
      sceneNum,
      kind === "video"
        ? { visualStatus: "idle", clipFile: undefined }
        : { voiceStatus: "idle", voiceFile: undefined }
    );

    return NextResponse.json({ folder, scene: sceneNum, kind, removed });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to remove scene media" },
      { status: 400 }
    );
  }
}
