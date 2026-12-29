import { NextRequest, NextResponse } from "next/server";
import { appendConsentRecord, readConsentLog } from "@/lib/consent";
import { DEFAULT_FOLDER } from "@/lib/themes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const folder = req.nextUrl.searchParams.get("folder") || DEFAULT_FOLDER;
    const log = await readConsentLog(folder);
    return NextResponse.json({ folder, log, latest: log[log.length - 1] ?? null });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to read consent log" },
      { status: 400 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      folder?: string;
      action?: "ai_generate" | "render" | "voice_clone";
      rightsConfirmed?: boolean;
      ownerResponsibilityAccepted?: boolean;
      musicLicenseConfirmed?: boolean;
      voiceCloneConsent?: boolean;
      aiDisclosureAcknowledged?: boolean;
      note?: string;
    };

    if (!body.folder?.trim()) {
      return NextResponse.json({ error: "folder is required" }, { status: 400 });
    }
    if (!body.rightsConfirmed || !body.ownerResponsibilityAccepted) {
      return NextResponse.json(
        {
          error:
            "You must confirm content rights and accept owner responsibility before proceeding.",
        },
        { status: 400 }
      );
    }

    const saved = await appendConsentRecord({
      folder: body.folder.trim(),
      action: body.action ?? "render",
      rightsConfirmed: Boolean(body.rightsConfirmed),
      ownerResponsibilityAccepted: Boolean(body.ownerResponsibilityAccepted),
      musicLicenseConfirmed: Boolean(body.musicLicenseConfirmed),
      voiceCloneConsent: Boolean(body.voiceCloneConsent),
      aiDisclosureAcknowledged: Boolean(body.aiDisclosureAcknowledged),
      note: body.note,
    });

    return NextResponse.json({ saved });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save consent" },
      { status: 400 }
    );
  }
}
