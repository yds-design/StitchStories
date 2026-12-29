import fsp from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { readAppSettings } from "@/lib/appSettings";
import { resolveProjectFolder } from "@/lib/project";
import { removeFileQuietly, validateUploadedFile } from "@/lib/validators";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const settings = await readAppSettings();
    const formData = await req.formData();
    const folder = String(formData.get("folder") ?? "").trim();
    const dir = resolveProjectFolder(folder);
    await fsp.mkdir(/*turbopackIgnore: true*/ dir, { recursive: true });

    const saved: string[] = [];
    const rejected: Array<{ file: string; reason: string }> = [];
    const warnings: string[] = [];
    const files = formData.getAll("files");

    for (const entry of files) {
      if (!(entry instanceof File)) continue;
      const safeName = path.basename(entry.name);
      if (!safeName || safeName === "." || safeName === "..") continue;

      const targetPath = path.join(dir, safeName);
      const tmpPath = `${targetPath}.upload-${Date.now()}.tmp`;
      const arrayBuf = await entry.arrayBuffer();
      await fsp.writeFile(/*turbopackIgnore: true*/ tmpPath, Buffer.from(arrayBuf));

      const check = await validateUploadedFile(tmpPath, safeName, settings);
      if (!check.ok) {
        removeFileQuietly(tmpPath);
        rejected.push({ file: safeName, reason: check.error ?? "Invalid file" });
        continue;
      }

      if (check.warnings.length > 0) {
        warnings.push(...check.warnings);
      }
      await fsp.rename(/*turbopackIgnore: true*/ tmpPath, targetPath);
      saved.push(safeName);
    }

    if (saved.length === 0 && rejected.length > 0) {
      return NextResponse.json(
        {
          error: rejected.map((r) => r.reason).join(" | "),
          rejected,
        },
        { status: 400 }
      );
    }

    if (saved.length === 0) {
      return NextResponse.json({ error: "No valid files uploaded." }, { status: 400 });
    }

    return NextResponse.json({ folder, saved, rejected, warnings });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Upload failed" },
      { status: 400 }
    );
  }
}
