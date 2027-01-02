"use client";

import React, { useState } from "react";
import { KeyRound, Loader2, Plug, Plus, ShieldCheck, Trash2, Zap } from "lucide-react";

export interface MaskedCustomProviderUI {
  id: string;
  label: string;
  role: "llm" | "image" | "video" | "tts" | "other";
  baseUrl: string;
  model: string;
  authStyle: "bearer" | "x-api-key";
  configured: boolean;
  masked: string;
}

export interface MaskedCustomVaultKeyUI {
  slug: string;
  label: string;
  notes: string;
  configured: boolean;
  masked: string;
}

interface CustomProvidersSectionProps {
  customProviders: MaskedCustomProviderUI[];
  customVaultKeys: MaskedCustomVaultKeyUI[];
  onProvidersChanged: (list: MaskedCustomProviderUI[]) => void;
  onVaultChanged: (list: MaskedCustomVaultKeyUI[]) => void;
  onNotice: (n: { type: "ok" | "err"; text: string }) => void;
}

function slugifyId(val: string): string {
  return val
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40);
}

function slugifyVaultKey(val: string): string {
  return val
    .toUpperCase()
    .trim()
    .replace(/[^A-Z0-9_]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 50);
}

export function CustomProvidersSection({
  customProviders,
  customVaultKeys,
  onProvidersChanged,
  onVaultChanged,
  onNotice,
}: CustomProvidersSectionProps) {
  // Layer 1: Custom OpenAI-Compatible Provider form
  const [pLabel, setPLabel] = useState("");
  const [pId, setPId] = useState("");
  const [pRole, setPRole] = useState<MaskedCustomProviderUI["role"]>("llm");
  const [pBaseUrl, setPBaseUrl] = useState("");
  const [pModel, setPModel] = useState("");
  const [pAuthStyle, setPAuthStyle] = useState<"bearer" | "x-api-key">("bearer");
  const [pApiKey, setPApiKey] = useState("");
  const [savingProvider, setSavingProvider] = useState(false);
  const [testingId, setTestingId] = useState<string | null>(null);
  const [testMap, setTestMap] = useState<Record<string, { ok: boolean; message: string }>>({});

  // Layer 2: Custom Key Vault form
  const [vSlug, setVSlug] = useState("");
  const [vLabel, setVLabel] = useState("");
  const [vNotes, setVNotes] = useState("");
  const [vSecret, setVSecret] = useState("");
  const [savingVault, setSavingVault] = useState(false);

  const inputCls =
    "mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-indigo-500";

  const prefillAgnes = () => {
    setPLabel("Agnes AI");
    setPId("agnes-ai");
    setPRole("llm");
    setPBaseUrl("https://apihub.agnes-ai.com/v1");
    setPModel("agnes-3.0-flash");
    setPAuthStyle("bearer");
    onNotice({
      type: "ok",
      text: "Prefilled Agnes AI details — paste your API key from platform.agnes-ai.com/settings/apiKeys and click Save Provider.",
    });
  };

  const prefillKie = () => {
    setPLabel("Kie.ai (Veo 3.1)");
    setPId("kie-ai");
    setPRole("video");
    setPBaseUrl("https://api.kie.ai/api/v1");
    setPModel("veo-3-1");
    setPAuthStyle("bearer");
    onNotice({
      type: "ok",
      text: "Prefilled Kie.ai (veo-3-1) details — paste your Kie.ai API key and click Save Provider. Auto-used for Video scenes & Gemini Free Tier fallback.",
    });
  };

  const handleSaveProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    const id = slugifyId(pId || pLabel);
    if (!id || !pLabel.trim() || !pBaseUrl.trim()) {
      onNotice({ type: "err", text: "Provider Name, ID, and Base URL are required." });
      return;
    }
    setSavingProvider(true);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "custom_provider",
          customProvider: {
            id,
            label: pLabel.trim(),
            role: pRole,
            baseUrl: pBaseUrl.trim(),
            model: pModel.trim(),
            authStyle: pAuthStyle,
          },
          apiKey: pApiKey,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save custom provider");
      onProvidersChanged(data.customProviders ?? []);
      setPLabel("");
      setPId("");
      setPBaseUrl("");
      setPModel("");
      setPApiKey("");
      onNotice({
        type: "ok",
        text: `Saved custom provider "${id}" server-side. ${
          pRole === "llm" ? "It now appears in Step 2's LLM Provider dropdown!" : ""
        }`,
      });
    } catch (err) {
      onNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to save provider",
      });
    } finally {
      setSavingProvider(false);
    }
  };

  const handleTestProvider = async (id: string) => {
    setTestingId(id);
    setTestMap((prev) => ({ ...prev, [id]: { ok: false, message: "Testing…" } }));
    try {
      const res = await fetch("/api/settings/test-key", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ provider: `custom:${id}` }),
      });
      const data = await res.json();
      setTestMap((prev) => ({
        ...prev,
        [id]: { ok: Boolean(data.ok), message: data.message || "Done" },
      }));
    } catch (err) {
      setTestMap((prev) => ({
        ...prev,
        [id]: { ok: false, message: err instanceof Error ? err.message : "Test failed" },
      }));
    } finally {
      setTestingId(null);
    }
  };

  const handleDeleteProvider = async (id: string) => {
    const res = await fetch(
      `/api/settings?type=custom_provider&id=${encodeURIComponent(id)}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      const data = await res.json();
      onProvidersChanged(data.customProviders ?? []);
      onNotice({ type: "ok", text: `Removed custom provider "${id}".` });
    }
  };

  const handleEditProvider = (p: MaskedCustomProviderUI) => {
    setPLabel(p.label);
    setPId(p.id);
    setPRole(p.role);
    setPBaseUrl(p.baseUrl);
    setPModel(p.model);
    setPAuthStyle(p.authStyle);
    setPApiKey("");
    onNotice({
      type: "ok",
      text: `Editing "${p.label}" — leave API Key blank to keep existing (${p.masked || "none"}), or paste a new key.`,
    });
  };

  const handleSaveVaultKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const slug = slugifyVaultKey(vSlug || vLabel);
    if (!slug || !vLabel.trim()) {
      onNotice({ type: "err", text: "Key Name and Label are required." });
      return;
    }
    setSavingVault(true);
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "custom_vault_key",
          vaultKey: {
            slug,
            label: vLabel.trim(),
            notes: vNotes.trim(),
          },
          secretValue: vSecret,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save vault key");
      onVaultChanged(data.customVaultKeys ?? []);
      setVSlug("");
      setVLabel("");
      setVNotes("");
      setVSecret("");
      onNotice({ type: "ok", text: `Saved secret "${slug}" to server-side vault.` });
    } catch (err) {
      onNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to save vault key",
      });
    } finally {
      setSavingVault(false);
    }
  };

  const handleDeleteVaultKey = async (slug: string) => {
    const res = await fetch(
      `/api/settings?type=custom_vault_key&id=${encodeURIComponent(slug)}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      const data = await res.json();
      onVaultChanged(data.customVaultKeys ?? []);
      onNotice({ type: "ok", text: `Removed vault key "${slug}".` });
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
      {/* Layer 1: Custom OpenAI-Compatible Providers */}
      <section className="rounded-2xl border border-indigo-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <Plug className="h-4 w-4 text-indigo-600" />
              Custom OpenAI-Compatible Providers (Agnes AI, OpenRouter, DeepSeek, Ollama…)
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Any provider using <code>POST &#123;baseUrl&#125;/chat/completions</code> works instantly in Step 2&apos;s LLM dropdown. Secrets stay in <code>config/.secrets.json</code>.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={prefillAgnes}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-100"
            >
              <Zap className="h-3 w-3" />
              Fill Agnes AI
            </button>
            <button
              type="button"
              onClick={prefillKie}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-[11px] font-semibold text-rose-800 hover:bg-rose-100"
            >
              <Zap className="h-3 w-3" />
              Fill Kie.ai (Veo 3.1)
            </button>
          </div>
        </div>

        {/* Saved custom providers list */}
        {customProviders.length > 0 ? (
          <div className="space-y-2">
            {customProviders.map((p) => {
              const t = testMap[p.id];
              return (
                <div
                  key={p.id}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5"
                >
                  <div className="min-w-[180px] flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-slate-900">
                      <span>{p.label}</span>
                      <span className="rounded bg-indigo-100 px-1.5 py-0.5 text-[9px] font-bold uppercase text-indigo-800">
                        {p.role}
                      </span>
                      <span
                        className={`rounded px-1.5 py-0.5 text-[9px] font-semibold ${
                          p.configured
                            ? "bg-emerald-100 text-emerald-800"
                            : "bg-amber-100 text-amber-800"
                        }`}
                      >
                        {p.configured ? `✓ ${p.masked}` : "No key"}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[10px] text-slate-500">
                      {p.baseUrl} {p.model ? `· ${p.model}` : ""}
                    </div>
                    {t ? (
                      <div
                        className={`mt-0.5 text-[10px] font-medium ${
                          t.ok ? "text-emerald-700" : "text-amber-700"
                        }`}
                      >
                        {t.message}
                      </div>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={!p.configured || testingId === p.id}
                      onClick={() => void handleTestProvider(p.id)}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                    >
                      {testingId === p.id ? "…" : "Test"}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleEditProvider(p)}
                      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleDeleteProvider(p.id)}
                      className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                      title="Delete custom provider"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        ) : null}

        {/* Add / Update Custom Provider Form */}
        <form
          onSubmit={handleSaveProvider}
          className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 sm:grid-cols-2 lg:grid-cols-3"
        >
          <label className="text-[11px] font-medium text-slate-600">
            Display Name
            <input
              type="text"
              value={pLabel}
              onChange={(e) => {
                setPLabel(e.target.value);
                if (!pId) setPId(slugifyId(e.target.value));
              }}
              placeholder="e.g. Agnes AI"
              className={inputCls}
            />
          </label>
          <label className="text-[11px] font-medium text-slate-600">
            Provider ID (slug)
            <input
              type="text"
              value={pId}
              onChange={(e) => setPId(slugifyId(e.target.value))}
              placeholder="agnes-ai"
              className={inputCls}
            />
          </label>
          <label className="text-[11px] font-medium text-slate-600">
            Role
            <select
              value={pRole}
              onChange={(e) => setPRole(e.target.value as MaskedCustomProviderUI["role"])}
              className={inputCls}
            >
              <option value="llm">LLM Storyboard (Active)</option>
              <option value="image">Image API (Saved)</option>
              <option value="video">Video API (Saved)</option>
              <option value="tts">TTS Voice (Saved)</option>
              <option value="other">Other</option>
            </select>
          </label>
          <label className="text-[11px] font-medium text-slate-600 sm:col-span-2">
            Base URL (https:// or localhost)
            <input
              type="url"
              value={pBaseUrl}
              onChange={(e) => setPBaseUrl(e.target.value)}
              placeholder="https://apihub.agnes-ai.com/v1"
              className={inputCls}
            />
          </label>
          <label className="text-[11px] font-medium text-slate-600">
            Model ID
            <input
              type="text"
              value={pModel}
              onChange={(e) => setPModel(e.target.value)}
              placeholder="agnes-3.0-flash"
              className={inputCls}
            />
          </label>
          <label className="text-[11px] font-medium text-slate-600">
            Auth Header Style
            <select
              value={pAuthStyle}
              onChange={(e) => setPAuthStyle(e.target.value as "bearer" | "x-api-key")}
              className={inputCls}
            >
              <option value="bearer">Authorization: Bearer</option>
              <option value="x-api-key">x-api-key</option>
            </select>
          </label>
          <label className="text-[11px] font-medium text-slate-600 sm:col-span-2">
            API Key (stored masked, server-side only)
            <div className="mt-1 flex gap-2">
              <input
                type="password"
                value={pApiKey}
                onChange={(e) => setPApiKey(e.target.value)}
                placeholder="Paste API key (blank keeps existing when editing)"
                className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-indigo-500"
              />
              <button
                type="submit"
                disabled={savingProvider}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {savingProvider ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                Save Provider
              </button>
            </div>
          </label>
        </form>
      </section>

      {/* Layer 2: Custom API Key Vault */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
              <KeyRound className="h-4 w-4 text-emerald-600" />
              Custom API Key Vault (Any Vendor)
            </h2>
            <p className="mt-0.5 text-[11px] text-slate-500">
              Securely store keys for non-OpenAI APIs (Runway, Kling, Fal.ai, Sarvam, Cartesia) for future adapters.
            </p>
          </div>
          <ShieldCheck className="h-4 w-4 shrink-0 text-emerald-600" />
        </div>

        {customVaultKeys.length > 0 ? (
          <div className="space-y-2">
            {customVaultKeys.map((k) => (
              <div
                key={k.slug}
                className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-1.5 text-xs font-semibold text-slate-900">
                    <code className="text-[11px] text-indigo-700">{k.slug}</code>
                    <span className="text-slate-600">· {k.label}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-2 text-[10px] text-slate-500">
                    <span className={k.configured ? "font-semibold text-emerald-700" : "text-amber-700"}>
                      {k.configured ? `✓ ${k.masked}` : "Empty"}
                    </span>
                    {k.notes ? <span className="truncate">{k.notes}</span> : null}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void handleDeleteVaultKey(k.slug)}
                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                  title="Delete vault key"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        ) : null}

        <form
          onSubmit={handleSaveVaultKey}
          className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5"
        >
          <div className="grid gap-2.5 sm:grid-cols-2">
            <label className="text-[11px] font-medium text-slate-600">
              Key Name (ENV style)
              <input
                type="text"
                value={vSlug}
                onChange={(e) => setVSlug(slugifyVaultKey(e.target.value))}
                placeholder="AGNES_MEDIA_KEY"
                className={inputCls}
              />
            </label>
            <label className="text-[11px] font-medium text-slate-600">
              Friendly Label
              <input
                type="text"
                value={vLabel}
                onChange={(e) => {
                  setVLabel(e.target.value);
                  if (!vSlug) setVSlug(slugifyVaultKey(e.target.value));
                }}
                placeholder="Agnes / Runway / Fal"
                className={inputCls}
              />
            </label>
          </div>
          <label className="block text-[11px] font-medium text-slate-600">
            Notes / Docs URL (optional)
            <input
              type="text"
              value={vNotes}
              onChange={(e) => setVNotes(e.target.value)}
              placeholder="https://platform.agnes-ai.com/settings/apiKeys"
              className={inputCls}
            />
          </label>
          <label className="block text-[11px] font-medium text-slate-600">
            Secret Key Value
            <div className="mt-1 flex gap-2">
              <input
                type="password"
                value={vSecret}
                onChange={(e) => setVSecret(e.target.value)}
                placeholder="Paste secret key…"
                className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-emerald-500"
              />
              <button
                type="submit"
                disabled={savingVault}
                className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-50"
              >
                {savingVault ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                Save Key
              </button>
            </div>
          </label>
        </form>
      </section>
    </div>
  );
}
