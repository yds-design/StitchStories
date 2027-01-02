import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { readAppSettings } from "@/lib/appSettings";
import { resolveProjectFolder } from "@/lib/project";
import {
  readProjectConfig,
  saveProjectConfig,
  updatePipelineSceneState,
} from "@/lib/projectConfig";
import { DEFAULT_FOLDER } from "@/lib/themes";
import {
  ALLOWED_EXTENSIONS,
  removeFileQuietly,
  validateUploadedFile,
} from "@/lib/validators";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const REF_EXTS: readonly string[] = [
  ...ALLOWED_EXTENSIONS.image,
  ...ALLOWED_EXTENSIONS.video,
];

function kindFromFileName(fileName: string): "image" | "video" {
  const ext = path.extname(fileName).toLowerCase();
  return (ALLOWED_EXTENSIONS.image as readonly string[]).includes(ext)
    ? "image"
    : "video";
}

function findStemFile(dir: string, stem: string): string | null {
  if (!fs.existsSync(/*turbopackIgnore: true*/ dir)) return null;
  const lowerStem = stem.toLowerCase();
  const entries = fs.readdirSync(/*turbopackIgnore: true*/ dir);
  for (const entry of entries) {
    const ext = path.extname(entry).toLowerCase();
    const base = path.basename(entry, path.extname(entry)).toLowerCase();
    if (base === lowerStem && REF_EXTS.includes(ext)) return entry;
  }
  return null;
}

function removeStemFiles(dir: string, stem: string, keepFileName?: string): string[] {
  const removed: string[] = [];
  if (!fs.existsSync(/*turbopackIgnore: true*/ dir)) return removed;
  const lowerStem = stem.toLowerCase();
  const entries = fs.readdirSync(/*turbopackIgnore: true*/ dir);
  for (const entry of entries) {
    if (keepFileName && entry === keepFileName) continue;
    const ext = path.extname(entry).toLowerCase();
    const base = path.basename(entry, path.extname(entry)).toLowerCase();
    if (base === lowerStem && REF_EXTS.includes(ext)) {
      removeFileQuietly(path.join(dir, entry));
      removed.push(entry);
    }
  }
  return removed;
}

export async function GET(req: NextRequest) {
  try {
    const folder = (req.nextUrl.searchParams.get("folder") || DEFAULT_FOLDER).trim();
    const dir = resolveProjectFolder(folder);
    const config = await readProjectConfig(folder);

    const primaryRefFile = findStemFile(dir, "character_ref");
    const primaryRefKind = primaryRefFile ? kindFromFileName(primaryRefFile) : null;

    const sceneOverrides: Record<number, { fileName: string; kind: "image" | "video" }> = {};
    if (fs.existsSync(/*turbopackIgnore: true*/ dir)) {
      const entries = fs.readdirSync(/*turbopackIgnore: true*/ dir);
      for (const entry of entries) {
        const m = /^scene_ref(\d+)\.([a-z0-9]+)$/i.exec(entry);
        if (!m) continue;
        const ext = `.${m[2].toLowerCase()}`;
        if (!REF_EXTS.includes(ext)) continue;
        const num = Number.parseInt(m[1], 10);
        if (Number.isFinite(num) && num > 0) {
          sceneOverrides[num] = { fileName: entry, kind: kindFromFileName(entry) };
        }
      }
    }

    return NextResponse.json({
      folder,
      primaryRefFile,
      primaryRefKind,
      characterLockNote: config.characterLockNote ?? "",
      sceneOverrides,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load character references" },
      { status: 400 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const settings = await readAppSettings();
    const formData = await req.formData();

    const folder = String(formData.get("folder") ?? "").trim();
    const scope = String(formData.get("scope") ?? "primary").trim();
    const sceneNum = Number.parseInt(String(formData.get("scene") ?? ""), 10);
    const file = formData.get("file");

    if (!folder) {
      return NextResponse.json({ error: "Project folder is required." }, { status: 400 });
    }
    if (scope !== "primary" && scope !== "scene") {
      return NextResponse.json(
        { error: 'scope must be "primary" or "scene".' },
        { status: 400 }
      );
    }
    if (scope === "scene" && (!Number.isFinite(sceneNum) || sceneNum <= 0)) {
      return NextResponse.json(
        { error: "Valid scene number is required for scene override reference." },
        { status: 400 }
      );
    }
    if (!(file instanceof File)) {
      return NextResponse.json({ error: "No reference file provided." }, { status: 400 });
    }

    const ext = path.extname(file.name).toLowerCase();
    if (!REF_EXTS.includes(ext)) {
      return NextResponse.json(
        {
          error: `Unsupported reference format "${ext || "unknown"}". Allowed: ${REF_EXTS.join(", ")}`,
        },
        { status: 400 }
      );
    }

    const dir = resolveProjectFolder(folder);
    await fsp.mkdir(/*turbopackIgnore: true*/ dir, { recursive: true });

    const pad = String(sceneNum).padStart(2, "0");
    const stem = scope === "primary" ? "character_ref" : `scene_ref${pad}`;
    const targetFileName = `${stem}${ext}`;
    const targetPath = path.join(dir, targetFileName);
    const tmpPath = `${targetPath}.upload-${Date.now()}.tmp`;

    const arrayBuf = await file.arrayBuffer();
    await fsp.writeFile(/*turbopackIgnore: true*/ tmpPath, Buffer.from(arrayBuf));

    const check = await validateUploadedFile(tmpPath, targetFileName, settings);
    if (!check.ok) {
      removeFileQuietly(tmpPath);
      return NextResponse.json(
        { error: check.error ?? "Reference file failed validation." },
        { status: 400 }
      );
    }

    removeStemFiles(dir, stem, targetFileName);
    await fsp.rename(/*turbopackIgnore: true*/ tmpPath, targetPath);

    const refKind = kindFromFileName(targetFileName);
    if (scope === "primary") {
      await saveProjectConfig(folder, {
        primaryRefFile: targetFileName,
        primaryRefKind: refKind,
      });
    } else {
      await updatePipelineSceneState(folder, sceneNum, {
        overrideRefFile: targetFileName,
        overrideRefKind: refKind,
      });
    }

    return NextResponse.json({
      folder,
      scope,
      scene: scope === "scene" ? sceneNum : null,
      fileName: targetFileName,
      kind: refKind,
      sizeMB: check.sizeMB,
      warnings: check.warnings,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to upload reference" },
      { status: 400 }
    );
  }
}

export async function PATCH(req: Request) {
  try {
    const body = (await req.json()) as {
      folder?: string;
      characterLockNote?: string;
    };
    const folder = (body.folder ?? "").trim();
    if (!folder) {
      return NextResponse.json({ error: "Project folder is required." }, { status: 400 });
    }
    const note = String(body.characterLockNote ?? "").replace(/\s+/g, " ").trim().slice(0, 180);
    await saveProjectConfig(folder, { characterLockNote: note });
    return NextResponse.json({ folder, characterLockNote: note });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save character note" },
      { status: 400 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const folder = (sp.get("folder") ?? "").trim();
    const scope = (sp.get("scope") ?? "primary").trim();
    const sceneNum = Number.parseInt(sp.get("scene") ?? "", 10);

    if (!folder) {
      return NextResponse.json({ error: "Project folder is required." }, { status: 400 });
    }
    const dir = resolveProjectFolder(folder);

    if (scope === "scene") {
      if (!Number.isFinite(sceneNum) || sceneNum <= 0) {
        return NextResponse.json({ error: "Valid scene number required." }, { status: 400 });
      }
      const pad = String(sceneNum).padStart(2, "0");
      const removed = removeStemFiles(dir, `scene_ref${pad}`);
      await updatePipelineSceneState(folder, sceneNum, {
        overrideRefFile: undefined,
        overrideRefKind: undefined,
      });
      return NextResponse.json({ folder, scope, scene: sceneNum, removed });
    }

    const removed = removeStemFiles(dir, "character_ref");
    await saveProjectConfig(folder, {
      primaryRefFile: undefined,
      primaryRefKind: undefined,
    });
    return NextResponse.json({ folder, scope: "primary", removed });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to remove reference" },
      { status: 400 }
    );
  }
}
