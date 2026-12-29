import { NextResponse } from "next/server";
import { readApiKeysServerOnly, type ApiKeyProvider } from "@/lib/appSettings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const { provider } = (await req.json()) as { provider?: ApiKeyProvider };
    const keys = await readApiKeysServerOnly();
    const key = provider ? keys[provider] : "";

    if (!provider || !key) {
      return NextResponse.json(
        { ok: false, message: "No key configured for this provider." },
        { status: 400 }
      );
    }

    let ok = false;
    let status = 0;
    let detail = "";

    if (provider === "gemini") {
      const res = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`
      );
      status = res.status;
      ok = res.ok;
      detail = ok ? "Gemini API key valid" : `HTTP ${status}`;
    } else if (provider === "groq") {
      const res = await fetch("https://api.groq.com/openai/v1/models", {
        headers: { Authorization: `Bearer ${key}` },
      });
      status = res.status;
      ok = res.ok;
      detail = ok ? "Groq API key valid" : `HTTP ${status}`;
    } else if (provider === "openai") {
      const res = await fetch("https://api.openai.com/v1/models", {
        headers: { Authorization: `Bearer ${key}` },
      });
      status = res.status;
      ok = res.ok;
      detail = ok ? "OpenAI API key valid" : `HTTP ${status}`;
    } else if (provider === "anthropic") {
      const res = await fetch("https://api.anthropic.com/v1/models", {
        headers: {
          "x-api-key": key,
          "anthropic-version": "2023-06-01",
        },
      });
      status = res.status;
      ok = res.ok;
      detail = ok ? "Anthropic API key valid" : `HTTP ${status}`;
    } else if (provider === "elevenlabs") {
      const res = await fetch("https://api.elevenlabs.io/v1/user", {
        headers: { "xi-api-key": key },
      });
      status = res.status;
      ok = res.ok;
      detail = ok ? "ElevenLabs API key valid" : `HTTP ${status}`;
    } else if (provider === "pexels") {
      const res = await fetch("https://api.pexels.com/v1/curated?per_page=1", {
        headers: { Authorization: key },
      });
      status = res.status;
      ok = res.ok;
      detail = ok ? "Pexels API key valid" : `HTTP ${status}`;
    }

    return NextResponse.json({ ok, status, message: detail });
  } catch (err) {
    return NextResponse.json(
      { ok: false, message: err instanceof Error ? err.message : "Test failed" },
      { status: 500 }
    );
  }
}
