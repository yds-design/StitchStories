import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { NextRequest, NextResponse } from "next/server";
import { getOutRoot, resolveProjectFolder, resolveSafeMediaPath } from "@/lib/project";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MIME_MAP: Record<string, string> = {
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".mkv": "video/x-matroska",
  ".m4a": "audio/mp4",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".aac": "audio/aac",
  ".ogg": "audio/ogg",
  ".flac": "audio/flac",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".csv": "text/csv; charset=utf-8",
};

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const folder = sp.get("folder") ?? "";
    const file = sp.get("file") ?? "";
    const source = sp.get("source") ?? "content";

    let filePath: string;
    if (source === "out") {
      // Validate folder name without escaping out/
      resolveProjectFolder(folder);
      const base = path.basename(file);
      if (base !== file || !base || base.includes("..")) {
        return NextResponse.json({ error: "Invalid filename" }, { status: 400 });
      }
      const outDir = path.resolve(getOutRoot(), folder);
      filePath = path.resolve(outDir, base);
      if (!filePath.startsWith(outDir + path.sep)) {
        return NextResponse.json({ error: "Invalid path" }, { status: 400 });
      }
    } else {
      filePath = resolveSafeMediaPath(folder, file);
    }

    if (!fs.existsSync(/*turbopackIgnore: true*/ filePath)) {
      return NextResponse.json({ error: "File not found" }, { status: 404 });
    }

    const stat = fs.statSync(/*turbopackIgnore: true*/ filePath);
    const ext = path.extname(filePath).toLowerCase();
    const contentType = MIME_MAP[ext] ?? "application/octet-stream";
    const range = req.headers.get("range");

    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!match) {
        return new NextResponse(null, { status: 416 });
      }
      const start = match[1] ? Number.parseInt(match[1], 10) : 0;
      const end = match[2] ? Number.parseInt(match[2], 10) : stat.size - 1;
      const clampedEnd = Math.min(end, stat.size - 1);

      if (start > clampedEnd || start >= stat.size) {
        return new NextResponse(null, {
          status: 416,
          headers: { "Content-Range": `bytes */${stat.size}` },
        });
      }

      const stream = fs.createReadStream(/*turbopackIgnore: true*/ filePath, { start, end: clampedEnd });
      return new NextResponse(Readable.toWeb(stream) as ReadableStream, {
        status: 206,
        headers: {
          "Content-Range": `bytes ${start}-${clampedEnd}/${stat.size}`,
          "Accept-Ranges": "bytes",
          "Content-Length": String(clampedEnd - start + 1),
          "Content-Type": contentType,
          "Cache-Control": "no-store",
        },
      });
    }

    const stream = fs.createReadStream(/*turbopackIgnore: true*/ filePath);
    return new NextResponse(Readable.toWeb(stream) as ReadableStream, {
      status: 200,
      headers: {
        "Content-Length": String(stat.size),
        "Accept-Ranges": "bytes",
        "Content-Type": contentType,
        "Cache-Control": "no-store",
        ...(sp.get("download") === "1"
          ? { "Content-Disposition": `attachment; filename="${path.basename(filePath)}"` }
          : {}),
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to stream media" },
      { status: 400 }
    );
  }
}
