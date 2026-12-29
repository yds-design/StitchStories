import { NextResponse } from "next/server";
import {
  getMaskedApiKeys,
  readAppSettings,
  saveApiKeyServerOnly,
  writeAppSettings,
  type ApiKeyProvider,
  type AppSettings,
} from "@/lib/appSettings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ALLOWED_PROVIDERS: ApiKeyProvider[] = [
  "gemini",
  "groq",
  "openai",
  "anthropic",
  "elevenlabs",
  "pexels",
];

export async function GET() {
  try {
    const settings = await readAppSettings();
    const keys = await getMaskedApiKeys();
    return NextResponse.json({ settings, keys });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load settings" },
      { status: 500 }
    );
  }
}

export async function PUT(req: Request) {
  try {
    const body = (await req.json()) as Partial<AppSettings>;
    const settings = await writeAppSettings(body);
    const keys = await getMaskedApiKeys();
    return NextResponse.json({ settings, keys });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Invalid settings payload" },
      { status: 400 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      provider?: ApiKeyProvider;
      value?: string;
    };
    if (!body.provider || !ALLOWED_PROVIDERS.includes(body.provider)) {
      return NextResponse.json({ error: "Unsupported API provider" }, { status: 400 });
    }
    await saveApiKeyServerOnly(body.provider, body.value ?? "");
    const keys = await getMaskedApiKeys();
    return NextResponse.json({ keys, saved: body.provider });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save key" },
      { status: 400 }
    );
  }
}
