import { NextRequest, NextResponse } from "next/server";
import { readSavedStyleConfig, saveStyleConfig } from "@/lib/styleConfig";
import { DEFAULT_FOLDER } from "@/lib/themes";
import type { SavedStyleConfig } from "@/lib/types";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const folder = req.nextUrl.searchParams.get("folder") || DEFAULT_FOLDER;
    const config = await readSavedStyleConfig(folder);
    return NextResponse.json({ folder, config });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to read style config" },
      { status: 400 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      folder?: string;
      config?: Omit<SavedStyleConfig, "savedAt">;
    };
    const folder = (body.folder ?? "").trim();
    if (!folder || !body.config) {
      return NextResponse.json({ error: "folder and config are required" }, { status: 400 });
    }
    const saved = await saveStyleConfig(folder, body.config);
    return NextResponse.json({ folder, config: saved });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save style config" },
      { status: 400 }
    );
  }
}
