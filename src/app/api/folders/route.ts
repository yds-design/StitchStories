import fsp from "node:fs/promises";
import { NextResponse } from "next/server";
import { getContentRoot, listContentFolders, resolveProjectFolder } from "@/lib/project";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const folders = await listContentFolders();
    return NextResponse.json({
      contentRoot: getContentRoot(),
      folders,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to list folders" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as { name?: string };
    const name = (body.name ?? "").trim();
    const target = resolveProjectFolder(name);
    await fsp.mkdir(target, { recursive: true });
    const folders = await listContentFolders();
    return NextResponse.json({ created: name, folders });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to create folder" },
      { status: 400 }
    );
  }
}
