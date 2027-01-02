import { NextRequest, NextResponse } from "next/server";
import {
  buildExecutionManifest,
  getActiveApiCapabilities,
} from "@/lib/orchestrator";
import { DEFAULT_FOLDER } from "@/lib/themes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams;
    const folder = (sp.get("folder") || DEFAULT_FOLDER).trim();
    const download = sp.get("download") === "1";

    const [manifest, capabilities] = await Promise.all([
      buildExecutionManifest(folder),
      getActiveApiCapabilities(),
    ]);

    if (download) {
      return new NextResponse(JSON.stringify(manifest, null, 2), {
        status: 200,
        headers: {
          "Content-Type": "application/json; charset=utf-8",
          "Content-Disposition": `attachment; filename="${folder}-execution-manifest.json"`,
          "Cache-Control": "no-store",
        },
      });
    }

    return NextResponse.json({ manifest, capabilities });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to build execution manifest" },
      { status: 400 }
    );
  }
}
