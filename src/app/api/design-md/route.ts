import { NextRequest, NextResponse } from "next/server";
import { deleteDesignMd, readDesignMd, saveDesignMd } from "@/lib/designMd";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const folder = req.nextUrl.searchParams.get("folder") || undefined;
    const design = await readDesignMd(folder);
    return NextResponse.json({ design });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to read design.md" },
      { status: 400 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const contentType = req.headers.get("content-type") ?? "";
    let content = "";
    let scope: "project" | "global" = "global";
    let folder: string | undefined;

    if (contentType.includes("multipart/form-data")) {
      const fd = await req.formData();
      scope = fd.get("scope") === "project" ? "project" : "global";
      folder = String(fd.get("folder") ?? "").trim() || undefined;
      const file = fd.get("file");
      if (!(file instanceof File)) {
        return NextResponse.json({ error: "No design.md file uploaded." }, { status: 400 });
      }
      if (!file.name.toLowerCase().endsWith(".md")) {
        return NextResponse.json({ error: "Only .md files are allowed." }, { status: 400 });
      }
      content = await file.text();
    } else {
      const body = (await req.json()) as {
        content?: string;
        scope?: "project" | "global";
        folder?: string;
      };
      content = body.content ?? "";
      scope = body.scope === "project" ? "project" : "global";
      folder = body.folder?.trim() || undefined;
    }

    const design = await saveDesignMd(content, scope, folder);
    return NextResponse.json({ design });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save design.md" },
      { status: 400 }
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const scope =
      req.nextUrl.searchParams.get("scope") === "project" ? "project" : "global";
    const folder = req.nextUrl.searchParams.get("folder") || undefined;
    await deleteDesignMd(scope, folder);
    return NextResponse.json({ deleted: true, scope });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to delete design.md" },
      { status: 400 }
    );
  }
}
