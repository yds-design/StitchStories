import { NextRequest, NextResponse } from "next/server";
import { getRenderStatus } from "@/lib/renderStatus";
import { DEFAULT_FOLDER } from "@/lib/themes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const folder = req.nextUrl.searchParams.get("folder") || DEFAULT_FOLDER;
    const status = await getRenderStatus(folder);
    return NextResponse.json(status);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to read render status" },
      { status: 400 }
    );
  }
}
