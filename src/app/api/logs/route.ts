import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { getProjectLogsDir, listProjectLogs } from "@/lib/projectLogs";
import { DEFAULT_FOLDER } from "@/lib/themes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const folder = (sp.get("folder") || DEFAULT_FOLDER).trim();
    const file = (sp.get("file") || "").trim();

    if (!file) {
      const logs = await listProjectLogs(folder);
      return NextResponse.json({ folder, logs });
    }

    const base = path.basename(file);
    if (base !== file || !base || base.includes("..")) {
      return NextResponse.json({ error: "Invalid log filename." }, { status: 400 });
    }

    const logsDir = getProjectLogsDir(folder);
    const fullPath = path.resolve(logsDir, base);
    if (!fullPath.startsWith(logsDir + path.sep)) {
      return NextResponse.json({ error: "Invalid log path." }, { status: 400 });
    }
    if (!fs.existsSync(/*turbopackIgnore: true*/ fullPath)) {
      return NextResponse.json({ error: "Log file not found." }, { status: 404 });
    }

    const text = await fsp.readFile(/*turbopackIgnore: true*/ fullPath, "utf-8");
    const download = sp.get("download") === "1";

    return new NextResponse(text, {
      status: 200,
      headers: {
        "Content-Type": "text/plain; charset=utf-8",
        "Cache-Control": "no-store",
        ...(download ? { "Content-Disposition": `attachment; filename="${base}"` } : {}),
      },
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load logs" },
      { status: 400 }
    );
  }
}
