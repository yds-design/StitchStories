import { NextResponse } from "next/server";
import { readAppSettings } from "@/lib/appSettings";
import { forceRefreshStylePack, readOrInitStyleLibrary } from "@/lib/styleLibrary";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const settings = await readAppSettings();
    const result = await readOrInitStyleLibrary(settings.styleRefreshIntervalDays);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load style library" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json().catch(() => ({}))) as { packId?: string };
    const settings = await readAppSettings();
    const result = await forceRefreshStylePack(settings.styleRefreshIntervalDays, body.packId);
    return NextResponse.json({ ...result, refreshedNow: true });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to refresh style pack" },
      { status: 500 }
    );
  }
}
