"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  KeyRound,
  Loader2,
  Palette,
  RefreshCw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
} from "lucide-react";
import Link from "next/link";
import { AppHeader } from "@/components/AppHeader";
import { DesignMdUploader } from "@/components/DesignMdUploader";
import type { ApiKeyProvider, AppSettings } from "@/lib/appSettings";
import type { StyleLibraryState, StylePack } from "@/lib/styleLibrary";

const KEY_PROVIDERS: Array<{ id: ApiKeyProvider; label: string; hint: string }> = [
  { id: "gemini", label: "Google Gemini", hint: "LLM storyboard (AIza...)" },
  { id: "groq", label: "Groq (Llama 3.3)", hint: "Fast free-tier LLM (gsk_...)" },
  { id: "openai", label: "OpenAI", hint: "GPT-4o mini (sk-...)" },
  { id: "anthropic", label: "Anthropic Claude", hint: "Claude API (sk-ant-...)" },
  { id: "elevenlabs", label: "ElevenLabs", hint: "Optional paid voice cloning" },
  { id: "pexels", label: "Pexels", hint: "Optional free stock B-roll" },
];

export default function SettingsPage() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [keys, setKeys] = useState<
    Record<ApiKeyProvider, { configured: boolean; masked: string }> | null
  >(null);
  const [keyDrafts, setKeyDrafts] = useState<Partial<Record<ApiKeyProvider, string>>>({});
  const [testResults, setTestResults] = useState<
    Partial<Record<ApiKeyProvider, { ok: boolean; message: string }>>
  >({});

  const [styleLib, setStyleLib] = useState<{
    state: StyleLibraryState;
    activePack: StylePack;
    refreshedNow?: boolean;
  } | null>(null);

  const [saving, setSaving] = useState(false);
  const [refreshingPack, setRefreshingPack] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [bannedDraft, setBannedDraft] = useState("");
  const [ownerDraft, setOwnerDraft] = useState("");

  const loadAll = useCallback(async () => {
    const [sRes, lRes] = await Promise.all([
      fetch("/api/settings", { cache: "no-store" }),
      fetch("/api/style-library", { cache: "no-store" }),
    ]);
    if (sRes.ok) {
      const data = await sRes.json();
      setSettings(data.settings);
      setKeys(data.keys);
      setBannedDraft((data.settings.bannedWords ?? []).join(", "));
      setOwnerDraft((data.settings.ownerUnlimitedEmails ?? []).join(", "));
    }
    if (lRes.ok) {
      setStyleLib(await lRes.json());
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSaveSettings = async () => {
    if (!settings) return;
    setSaving(true);
    setNotice(null);
    try {
      const payload: AppSettings = {
        ...settings,
        bannedWords: bannedDraft
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
        ownerUnlimitedEmails: ownerDraft
          .split(",")
          .map((s) => s.trim())
          .filter(Boolean),
      };
      const res = await fetch("/api/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to save settings");
      setSettings(data.settings);
      setNotice("Settings saved cleanly.");
      await loadAll();
    } catch (err) {
      setNotice(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const handleSaveKey = async (provider: ApiKeyProvider, value: string) => {
    const res = await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider, value }),
    });
    if (res.ok) {
      const data = await res.json();
      setKeys(data.keys);
      setKeyDrafts((prev) => ({ ...prev, [provider]: "" }));
      setNotice(value ? `Saved ${provider} key locally (.secrets.json).` : `Cleared ${provider} key.`);
    }
  };

  const handleTestKey = async (provider: ApiKeyProvider) => {
    setTestResults((prev) => ({
      ...prev,
      [provider]: { ok: false, message: "Testing…" },
    }));
    const res = await fetch("/api/settings/test-key", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider }),
    });
    const data = await res.json();
    setTestResults((prev) => ({
      ...prev,
      [provider]: { ok: Boolean(data.ok), message: data.message || "Done" },
    }));
  };

  const handleRefreshStylePack = async (packId?: string) => {
    setRefreshingPack(true);
    try {
      const res = await fetch("/api/style-library", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ packId }),
      });
      if (res.ok) {
        const data = await res.json();
        setStyleLib(data);
        setNotice(`Activated style pack: ${data.activePack.name}`);
      }
    } finally {
      setRefreshingPack(false);
    }
  };

  const estMbps =
    settings?.qualityPreset === "compact"
      ? 2.8
      : settings?.qualityPreset === "high"
      ? 8.5
      : 5.0;
  const estPerSceneMB = settings
    ? ((estMbps + 0.2) * settings.avgSceneDurationSec) / 8
    : 6.5;
  const computedMaxScenes = settings
    ? Math.max(1, Math.min(settings.hardMaxScenes, Math.floor(settings.maxOutputSizeMB / estPerSceneMB)))
    : 8;

  return (
    <div className="min-h-screen bg-[#090d16] text-slate-100">
      <AppHeader sectionLabel="Step 1 · Guardrails, Style Refresh, design.md & BYOK Keys" />

      <main className="mx-auto max-w-6xl space-y-6 px-6 py-6">
        {notice ? (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-700/60 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {notice}
          </div>
        ) : null}

        {!settings ? (
          <div className="flex items-center gap-2 py-12 text-slate-400">
            <Loader2 className="h-5 w-5 animate-spin" />
            Loading settings…
          </div>
        ) : (
          <>
            {/* File Size & Dynamic Scene Limit */}
            <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                  <SlidersHorizontal className="h-4 w-4 text-amber-300" />
                  File-Size Caps &amp; Dynamic Scene-Count Limit
                </h2>
                <span className="rounded-full bg-amber-950/70 px-3 py-1 text-xs font-medium text-amber-200">
                  Max allowed: <strong>{computedMaxScenes} scenes</strong> (~
                  {estPerSceneMB.toFixed(1)} MB/scene)
                </span>
              </div>

              <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
                <label className="text-xs text-slate-400">
                  Max Clip Video (MB)
                  <input
                    type="number"
                    min="0.5"
                    step="0.5"
                    value={settings.maxClipSizeMB}
                    onChange={(e) =>
                      setSettings({ ...settings, maxClipSizeMB: Number(e.target.value) })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </label>
                <label className="text-xs text-slate-400">
                  Max Voice Audio (MB)
                  <input
                    type="number"
                    min="0.2"
                    step="0.2"
                    value={settings.maxVoiceSizeMB}
                    onChange={(e) =>
                      setSettings({ ...settings, maxVoiceSizeMB: Number(e.target.value) })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </label>
                <label className="text-xs text-slate-400">
                  Max Music (MB)
                  <input
                    type="number"
                    min="0.5"
                    step="0.5"
                    value={settings.maxMusicSizeMB}
                    onChange={(e) =>
                      setSettings({ ...settings, maxMusicSizeMB: Number(e.target.value) })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </label>
                <label className="text-xs text-slate-400">
                  Max Ref Image (MB)
                  <input
                    type="number"
                    min="0.2"
                    step="0.5"
                    value={settings.maxImageSizeMB}
                    onChange={(e) =>
                      setSettings({ ...settings, maxImageSizeMB: Number(e.target.value) })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </label>
                <label className="text-xs text-slate-400">
                  Max Output MP4 (MB)
                  <input
                    type="number"
                    min="5"
                    step="5"
                    value={settings.maxOutputSizeMB}
                    onChange={(e) =>
                      setSettings({ ...settings, maxOutputSizeMB: Number(e.target.value) })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </label>
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <label className="text-xs text-slate-400">
                  Quality Preset (CRF)
                  <select
                    value={settings.qualityPreset}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        qualityPreset: e.target.value as AppSettings["qualityPreset"],
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  >
                    <option value="compact">Compact (CRF 28 · ~2.8 Mbps)</option>
                    <option value="balanced">Balanced (CRF 22 · ~5.0 Mbps)</option>
                    <option value="high">High (CRF 18 · ~8.5 Mbps)</option>
                  </select>
                </label>

                <label className="text-xs text-slate-400">
                  Hard Max Scenes
                  <input
                    type="number"
                    min="1"
                    max="50"
                    value={settings.hardMaxScenes}
                    onChange={(e) =>
                      setSettings({ ...settings, hardMaxScenes: Number(e.target.value) })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </label>

                <label className="text-xs text-slate-400">
                  Audience Safety Mode
                  <select
                    value={settings.audienceSafetyMode}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        audienceSafetyMode: e.target
                          .value as AppSettings["audienceSafetyMode"],
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  >
                    <option value="kids_safe">Kids Safe (e.g. Travel Tots)</option>
                    <option value="general">General</option>
                    <option value="brand_safe_strict">Strict Brand Safe</option>
                  </select>
                </label>

                <label className="text-xs text-slate-400">
                  Style Refresh Interval (15–30 days)
                  <input
                    type="number"
                    min="15"
                    max="30"
                    value={settings.styleRefreshIntervalDays}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        styleRefreshIntervalDays: Math.min(
                          30,
                          Math.max(15, Number(e.target.value))
                        ),
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </label>
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-2">
                <label className="text-xs text-slate-400">
                  Banned Words Blocklist (comma-separated)
                  <input
                    type="text"
                    value={bannedDraft}
                    onChange={(e) => setBannedDraft(e.target.value)}
                    placeholder="e.g. word1, word2"
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </label>

                <label className="text-xs text-slate-400">
                  Owner Unlimited Emails (Phase 3 server-verified)
                  <input
                    type="text"
                    value={ownerDraft}
                    onChange={(e) => setOwnerDraft(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </label>
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-3">
                <label className="text-xs text-slate-400">
                  Weekly Free Limit (Phase 3)
                  <input
                    type="number"
                    min="1"
                    max="10"
                    value={settings.weeklyFreeLimit}
                    onChange={(e) =>
                      setSettings({ ...settings, weeklyFreeLimit: Number(e.target.value) })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  />
                </label>
                <label className="text-xs text-slate-400">
                  Default Output Destination
                  <select
                    value={settings.outputDestination}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        outputDestination: e.target
                          .value as AppSettings["outputDestination"],
                      })
                    }
                    className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
                  >
                    <option value="local">Local MP4 (out/)</option>
                    <option value="google_drive">User Google Drive (Phase 3 OAuth)</option>
                    <option value="both_dev">Both (dev)</option>
                  </select>
                </label>
                <div className="flex items-end">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSaveSettings()}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-rose-700 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-600 disabled:opacity-50"
                  >
                    {saving ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Save className="h-4 w-4" />
                    )}
                    Save Settings
                  </button>
                </div>
              </div>
            </section>

            {/* 15–30 Day Canva-Inspired Style Refresh Library */}
            {styleLib ? (
              <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                      <Palette className="h-4 w-4 text-teal-300" />
                      15–30 Day Canva-Inspired Style Refresh Library
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-400">
                      Active: <strong className="text-amber-300">{styleLib.activePack.name}</strong> ·
                      Next auto-refresh:{" "}
                      <span className="font-mono">
                        {new Date(styleLib.state.nextRefreshAt).toLocaleDateString()}
                      </span>{" "}
                      (free Google Fonts + WCAG-safe palettes · no scraping)
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={refreshingPack}
                    onClick={() => void handleRefreshStylePack()}
                    className="inline-flex items-center gap-2 rounded-lg border border-teal-500/50 bg-teal-950/40 px-3 py-2 text-xs font-semibold text-teal-200 hover:bg-teal-900/50"
                  >
                    <RefreshCw
                      className={`h-3.5 w-3.5 ${refreshingPack ? "animate-spin" : ""}`}
                    />
                    Refresh Style Pack Now
                  </button>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {styleLib.state.packs.map((pack) => {
                    const active = pack.id === styleLib.activePack.id;
                    return (
                      <button
                        key={pack.id}
                        type="button"
                        onClick={() => void handleRefreshStylePack(pack.id)}
                        className={`rounded-xl border p-3.5 text-left transition ${
                          active
                            ? "border-teal-400 bg-slate-800/80 ring-1 ring-teal-400/50"
                            : "border-slate-800 bg-slate-950/60 hover:border-slate-600"
                        }`}
                      >
                        <div className="mb-2 flex items-center gap-1.5">
                          {[
                            pack.palette.primary,
                            pack.palette.secondary,
                            pack.palette.tertiary,
                            pack.palette.cream,
                          ].map((hex) => (
                            <span
                              key={hex}
                              className="h-4 w-4 rounded-full border border-white/20"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                          {active ? (
                            <span className="ml-auto rounded-full bg-teal-500/20 px-2 py-0.5 text-[10px] font-semibold text-teal-300">
                              ACTIVE
                            </span>
                          ) : null}
                        </div>
                        <div className="text-xs font-semibold text-white">{pack.name}</div>
                        <div className="mt-0.5 text-[11px] text-slate-400">{pack.mood}</div>
                      </button>
                    );
                  })}
                </div>
              </section>
            ) : null}

            {/* Global design.md Brand System */}
            <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
              <DesignMdUploader scope="global" />
            </section>

            {/* BYOK API Keys */}
            <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
              <div className="mb-4 flex items-center justify-between gap-2">
                <div>
                  <h2 className="flex items-center gap-2 text-sm font-semibold text-white">
                    <KeyRound className="h-4 w-4 text-rose-400" />
                    BYOK API Keys (Stored Locally, Server-Side Only)
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-400">
                    Saved in gitignored <code>config/.secrets.json</code> (or reads{" "}
                    <code>.env.local</code>). Never exposed to the browser bundle.
                  </p>
                </div>
                <ShieldCheck className="h-5 w-5 text-emerald-400" />
              </div>

              <div className="space-y-3">
                {KEY_PROVIDERS.map(({ id, label, hint }) => {
                  const status = keys?.[id];
                  const test = testResults[id];
                  return (
                    <div
                      key={id}
                      className="flex flex-wrap items-center gap-3 rounded-xl border border-slate-800 bg-slate-950/60 p-3"
                    >
                      <div className="min-w-[180px]">
                        <div className="text-xs font-semibold text-white">{label}</div>
                        <div className="text-[11px] text-slate-400">{hint}</div>
                      </div>
                      <input
                        type="password"
                        value={keyDrafts[id] ?? ""}
                        onChange={(e) =>
                          setKeyDrafts((prev) => ({ ...prev, [id]: e.target.value }))
                        }
                        placeholder={
                          status?.configured ? `Configured (${status.masked})` : "Paste API key…"
                        }
                        className="min-w-[220px] flex-1 rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveKey(id, keyDrafts[id] ?? "")}
                        className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-white"
                      >
                        {keyDrafts[id] ? "Save" : status?.configured ? "Clear" : "Save"}
                      </button>
                      <button
                        type="button"
                        disabled={!status?.configured}
                        onClick={() => void handleTestKey(id)}
                        className="rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800 disabled:opacity-40"
                      >
                        Test
                      </button>
                      {test ? (
                        <span
                          className={`text-[11px] ${
                            test.ok ? "text-emerald-300" : "text-amber-300"
                          }`}
                        >
                          {test.message}
                        </span>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* Guided Workflow Footer */}
            <div className="flex items-center justify-end border-t border-slate-800 pt-4">
              <Link
                href="/create"
                className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-rose-700 to-amber-600 px-5 py-2.5 text-sm font-semibold text-white hover:from-rose-600 hover:to-amber-500"
              >
                Next: Step 2 · Script &amp; Assets
                <ArrowRight className="h-4 w-4" />
              </Link>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
