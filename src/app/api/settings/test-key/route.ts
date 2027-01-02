import { NextResponse } from "next/server";
import {
  readApiKeysServerOnly,
  readAppSettings,
  readCustomProviderSecretServerOnly,
  validateCustomBaseUrl,
  type ApiKeyProvider,
} from "@/lib/appSettings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  try {
    const { provider } = (await req.json()) as { provider?: string };
    if (!provider) {
      return NextResponse.json({ ok: false, message: "Provider is required." }, { status: 400 });
    }

    // Custom OpenAI-compatible provider test (e.g. custom:agnes-ai)
    if (provider.startsWith("custom:")) {
      const id = provider.slice("custom:".length);
      const [settings, apiKey] = await Promise.all([
        readAppSettings(),
        readCustomProviderSecretServerOnly(id),
      ]);
      const cfg = (settings.customProviders ?? []).find((p) => p.id === id);
      if (!cfg) {
        return NextResponse.json(
          { ok: false, message: `Custom provider "${id}" not found.` },
          { status: 404 }
        );
      }
      if (!apiKey) {
        return NextResponse.json(
          { ok: false, message: `No API key saved for ${cfg.label}.` },
          { status: 400 }
        );
      }

      const base = validateCustomBaseUrl(cfg.baseUrl);
      const authHeaders: Record<string, string> =
        cfg.authStyle === "x-api-key"
          ? { "x-api-key": apiKey }
          : { Authorization: `Bearer ${apiKey}` };

      // Try /models first (zero token cost)
      const modelsRes = await fetch(`${base}/models`, { headers: authHeaders });
      if (modelsRes.ok) {
        return NextResponse.json({
          ok: true,
          status: modelsRes.status,
          message: `${cfg.label} connected (/models OK${cfg.model ? ` · ${cfg.model}` : ""})`,
        });
      }

      // Kie.ai async video endpoints don't expose /models
      if (base.toLowerCase().includes("api.kie.ai") && (modelsRes.status === 404 || modelsRes.status === 405)) {
        return NextResponse.json({
          ok: true,
          status: 200,
          message: `${cfg.label} key saved (async /jobs/createTask · verified on first render to avoid credit spend)`,
        });
      }

      // If it's an LLM and /models isn't exposed (404/405), fall back to a tiny 5-token ping
      if (cfg.role === "llm" && cfg.model && (modelsRes.status === 404 || modelsRes.status === 405)) {
        const pingRes = await fetch(`${base}/chat/completions`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...authHeaders },
          body: JSON.stringify({
            model: cfg.model,
            max_tokens: 5,
            messages: [{ role: "user", content: "Reply with OK" }],
          }),
        });
        return NextResponse.json({
          ok: pingRes.ok,
          status: pingRes.status,
          message: pingRes.ok
            ? `${cfg.label} key valid (${cfg.model})`
            : `${cfg.label} HTTP ${pingRes.status}`,
        });
      }

      return NextResponse.json({
        ok: false,
        status: modelsRes.status,
        message: `${cfg.label} HTTP ${modelsRes.status}`,
      });
    }

    const keys = await readApiKeysServerOnly();
    const key = keys[provider as ApiKeyProvider];

    if (!key || typeof key !== "string") {
      return NextResponse.json(
        { ok: false, message: "No key configured for this provider." },
        { status: 400 }
      );
    }

    let ok = false;
    let status = 0;
    let detail = "";

    if (provider === "gemini") {
      const settings = await readAppSettings();
      const model = settings.geminiModel || "gemini-3.5-flash-lite";
      const res = await fetch("https://generativelanguage.googleapis.com/v1beta/models", {
        headers: { "x-goog-api-key": key },
      });
      status = res.status;
      ok = res.ok;
      detail = ok
        ? `Gemini API key valid (Interactions · ${model})`
        : `HTTP ${status}`;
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
