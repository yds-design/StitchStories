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
import {
  CustomProvidersSection,
  type MaskedCustomProviderUI,
  type MaskedCustomVaultKeyUI,
} from "@/components/CustomProvidersSection";
import { DesignMdUploader } from "@/components/DesignMdUploader";
import type { ApiKeyProvider, AppSettings } from "@/lib/appSettings";
import type { StyleLibraryState, StylePack } from "@/lib/styleLibrary";

const GEMINI_MODEL_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "gemini-3.5-flash-lite", label: "gemini-3.5-flash-lite (recommended · fast)" },
  { value: "gemini-helium", label: "gemini-helium (default general-purpose)" },
  { value: "gemini-4-hydrogen", label: "gemini-4-hydrogen (fast general)" },
  { value: "gemini-4-neon", label: "gemini-4-neon (paid · high intelligence)" },
  { value: "gemini-4-carbon", label: "gemini-4-carbon (paid · deepest reasoning)" },
];

const KEY_PROVIDERS: Array<{
  id: ApiKeyProvider;
  label: string;
  hint: string;
  phase: "active" | "phase2";
}> = [
  {
    id: "gemini",
    label: "Google Gemini",
    hint: "Interactions API · x-goog-api-key (free tier)",
    phase: "active",
  },
  { id: "groq", label: "Groq (Llama 3.3)", hint: "llama-3.3-70b (fast free tier)", phase: "active" },
  { id: "openai", label: "OpenAI", hint: "gpt-4o-mini (sk-...)", phase: "active" },
  { id: "anthropic", label: "Anthropic Claude", hint: "claude-3-5-sonnet (sk-ant-...)", phase: "active" },
  { id: "elevenlabs", label: "ElevenLabs", hint: "Phase 2 optional voice clone", phase: "phase2" },
  { id: "pexels", label: "Pexels", hint: "Phase 2 optional stock B-roll", phase: "phase2" },
];

export default function SettingsPage() {
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [keys, setKeys] = useState<
    Record<ApiKeyProvider, { configured: boolean; masked: string }> | null
  >(null);
  const [customProviders, setCustomProviders] = useState<MaskedCustomProviderUI[]>([]);
  const [customVaultKeys, setCustomVaultKeys] = useState<MaskedCustomVaultKeyUI[]>([]);
  const [encryptionStatus, setEncryptionStatus] = useState<{
    algorithm: string;
    keySource: string;
    encryptedOnDisk: boolean;
  } | null>(null);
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
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string } | null>(null);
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
      setCustomProviders(data.customProviders ?? []);
      setCustomVaultKeys(data.customVaultKeys ?? []);
      setEncryptionStatus(data.encryptionStatus ?? null);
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
      setNotice({ type: "ok", text: "Settings saved cleanly." });
      await loadAll();
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Save failed",
      });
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
      setNotice({
        type: "ok",
        text: value
          ? `Saved ${provider} key locally (config/.secrets.json).`
          : `Cleared ${provider} key.`,
      });
    } else {
      setNotice({ type: "err", text: `Failed to save ${provider} key.` });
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
        setNotice({ type: "ok", text: `Activated style pack: ${data.activePack.name}` });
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
    ? Math.max(
        1,
        Math.min(settings.hardMaxScenes, Math.floor(settings.maxOutputSizeMB / estPerSceneMB))
      )
    : 8;

  const inputCls =
    "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/15";

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <AppHeader sectionLabel="Step 1 · BYOK Keys, Global design.md, Limits & Style Refresh Library" />

      <main className="mx-auto max-w-[1440px] space-y-5 px-5 py-4">
        {/* TOP Workflow Action Bar (visible immediately without scrolling) */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-700">
              Step 1 of 3
            </span>
            <span className="text-xs text-slate-600">
              Add at least 1 LLM key (optional if pasting scripts) &amp; review limits.
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={saving || !settings}
              onClick={() => void handleSaveSettings()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-50"
            >
              {saving ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
              Save Settings
            </button>
            <Link
              href="/create"
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-rose-600 to-amber-500 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:from-rose-700 hover:to-amber-600"
            >
              Next: Step 2 · Script &amp; Assets
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {/* TOP Feedback Banner (always visible above the fold) */}
        {notice ? (
          <div
            className={`flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-medium ${
              notice.type === "err"
                ? "border-red-200 bg-red-50 text-red-800"
                : "border-emerald-200 bg-emerald-50 text-emerald-800"
            }`}
          >
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {notice.text}
          </div>
        ) : null}

        {!settings ? (
          <div className="flex items-center gap-2 py-12 text-slate-500">
            <Loader2 className="h-5 w-5 animate-spin" />
            Loading settings…
          </div>
        ) : (
          <>
            {/* ABOVE THE FOLD: BYOK API Keys + Global design.md side-by-side */}
            <div className="grid gap-5 lg:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="mb-3 flex items-center justify-between gap-2">
                  <div>
                    <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                      <KeyRound className="h-4 w-4 text-rose-600" />
                      BYOK API Keys (Stored Locally, Server-Side Only)
                    </h2>
                    <p className="mt-0.5 text-[11px] text-slate-500">
                      Encrypted at rest with{" "}
                      <strong className="text-emerald-700">
                        {encryptionStatus?.algorithm?.toUpperCase() || "AES-256-GCM"}
                      </strong>{" "}
                      in gitignored <code>config/.secrets.json</code>. Never sent to browser JS.
                    </p>
                  </div>
                  <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    {encryptionStatus?.encryptedOnDisk ? "Encrypted" : "AES-256 Ready"}
                  </span>
                </div>

                <div className="space-y-2">
                  {KEY_PROVIDERS.map(({ id, label, hint, phase }) => {
                    const status = keys?.[id];
                    const test = testResults[id];
                    return (
                      <div
                        key={id}
                        className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 p-2.5"
                      >
                        <div className="min-w-[165px]">
                          <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                            {label}
                            <span
                              className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                                phase === "active"
                                  ? "bg-emerald-100 text-emerald-700"
                                  : "bg-slate-200 text-slate-600"
                              }`}
                            >
                              {phase === "active" ? "Active" : "Phase 2"}
                            </span>
                          </div>
                          <div className="text-[10px] text-slate-500">{hint}</div>
                        </div>
                        <input
                          type="password"
                          value={keyDrafts[id] ?? ""}
                          onChange={(e) =>
                            setKeyDrafts((prev) => ({ ...prev, [id]: e.target.value }))
                          }
                          placeholder={
                            status?.configured
                              ? `Configured (${status.masked})`
                              : "Paste API key…"
                          }
                          className="min-w-[160px] flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs text-slate-900 outline-none focus:border-rose-500"
                        />
                        <button
                          type="button"
                          onClick={() => void handleSaveKey(id, keyDrafts[id] ?? "")}
                          className="rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-700"
                        >
                          {keyDrafts[id] ? "Save" : status?.configured ? "Clear" : "Save"}
                        </button>
                        <button
                          type="button"
                          disabled={!status?.configured}
                          onClick={() => void handleTestKey(id)}
                          className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                        >
                          Test
                        </button>
                        {test ? (
                          <span
                            className={`text-[11px] font-medium ${
                              test.ok ? "text-emerald-700" : "text-amber-700"
                            }`}
                          >
                            {test.message}
                          </span>
                        ) : null}
                        {id === "gemini" ? (
                          <div className="flex w-full flex-wrap items-center gap-2 border-t border-slate-200 pt-2">
                            <span className="text-[11px] font-medium text-slate-600">
                              Gemini Model (Interactions API):
                            </span>
                            <select
                              value={settings.geminiModel}
                              onChange={(e) => {
                                const nextModel = e.target.value;
                                setSettings({ ...settings, geminiModel: nextModel });
                                void fetch("/api/settings", {
                                  method: "PUT",
                                  headers: { "Content-Type": "application/json" },
                                  body: JSON.stringify({ geminiModel: nextModel }),
                                }).then((res) => {
                                  if (res.ok) {
                                    setNotice({
                                      type: "ok",
                                      text: `Switched Gemini model to ${nextModel} (Interactions API).`,
                                    });
                                  }
                                });
                              }}
                              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-900 outline-none focus:border-rose-500"
                            >
                              {GEMINI_MODEL_OPTIONS.map((m) => (
                                <option key={m.value} value={m.value}>
                                  {m.label}
                                </option>
                              ))}
                              {!GEMINI_MODEL_OPTIONS.some(
                                (m) => m.value === settings.geminiModel
                              ) ? (
                                <option value={settings.geminiModel}>
                                  {settings.geminiModel} (custom)
                                </option>
                              ) : null}
                            </select>
                          </div>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              </section>

              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs space-y-4">
                <DesignMdUploader scope="global" />
                <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-xs text-slate-600 space-y-1.5">
                  <div className="font-semibold text-slate-900">Quick Reference</div>
                  <p>• Need <strong>0 keys</strong> if you paste scripts &amp; upload clips.</p>
                  <p>• Pick just <strong>1 Active LLM key</strong> (Gemini or Groq free tier) for AI storyboards.</p>
                  <p>• Voiceovers use free built-in <code>edge-tts</code> (Hindi &amp; English).</p>
                </div>
              </section>
            </div>

            {/* Custom OpenAI-Compatible Providers + Custom API Key Vault */}
            <CustomProvidersSection
              customProviders={customProviders}
              customVaultKeys={customVaultKeys}
              onProvidersChanged={setCustomProviders}
              onVaultChanged={setCustomVaultKeys}
              onNotice={setNotice}
            />

            {/* File Size & Dynamic Scene Limit */}
            <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <SlidersHorizontal className="h-4 w-4 text-amber-600" />
                  File-Size Caps, Safety Filters &amp; Dynamic Scene-Count Limit
                </h2>
                <span className="rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-medium text-amber-800">
                  Max allowed: <strong>{computedMaxScenes} scenes</strong> (~
                  {estPerSceneMB.toFixed(1)} MB/scene)
                </span>
              </div>

              <div className="grid gap-4 sm:grid-cols-3 lg:grid-cols-5">
                <label className="text-xs font-medium text-slate-600">
                  Max Clip Video (MB)
                  <input
                    type="number"
                    min="0.5"
                    step="0.5"
                    value={settings.maxClipSizeMB}
                    onChange={(e) =>
                      setSettings({ ...settings, maxClipSizeMB: Number(e.target.value) })
                    }
                    className={inputCls}
                  />
                </label>
                <label className="text-xs font-medium text-slate-600">
                  Max Voice Audio (MB)
                  <input
                    type="number"
                    min="0.2"
                    step="0.2"
                    value={settings.maxVoiceSizeMB}
                    onChange={(e) =>
                      setSettings({ ...settings, maxVoiceSizeMB: Number(e.target.value) })
                    }
                    className={inputCls}
                  />
                </label>
                <label className="text-xs font-medium text-slate-600">
                  Max Music (MB)
                  <input
                    type="number"
                    min="0.5"
                    step="0.5"
                    value={settings.maxMusicSizeMB}
                    onChange={(e) =>
                      setSettings({ ...settings, maxMusicSizeMB: Number(e.target.value) })
                    }
                    className={inputCls}
                  />
                </label>
                <label className="text-xs font-medium text-slate-600">
                  Max Ref Image (MB)
                  <input
                    type="number"
                    min="0.2"
                    step="0.5"
                    value={settings.maxImageSizeMB}
                    onChange={(e) =>
                      setSettings({ ...settings, maxImageSizeMB: Number(e.target.value) })
                    }
                    className={inputCls}
                  />
                </label>
                <label className="text-xs font-medium text-slate-600">
                  Max Output MP4 (MB)
                  <input
                    type="number"
                    min="5"
                    step="5"
                    value={settings.maxOutputSizeMB}
                    onChange={(e) =>
                      setSettings({ ...settings, maxOutputSizeMB: Number(e.target.value) })
                    }
                    className={inputCls}
                  />
                </label>
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <label className="text-xs font-medium text-slate-600">
                  Quality Preset (CRF)
                  <select
                    value={settings.qualityPreset}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        qualityPreset: e.target.value as AppSettings["qualityPreset"],
                      })
                    }
                    className={inputCls}
                  >
                    <option value="compact">Compact (CRF 28 · ~2.8 Mbps)</option>
                    <option value="balanced">Balanced (CRF 22 · ~5.0 Mbps)</option>
                    <option value="high">High (CRF 18 · ~8.5 Mbps)</option>
                  </select>
                </label>

                <label className="text-xs font-medium text-slate-600">
                  Hard Max Scenes
                  <input
                    type="number"
                    min="1"
                    max="50"
                    value={settings.hardMaxScenes}
                    onChange={(e) =>
                      setSettings({ ...settings, hardMaxScenes: Number(e.target.value) })
                    }
                    className={inputCls}
                  />
                </label>

                <label className="text-xs font-medium text-slate-600">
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
                    className={inputCls}
                  >
                    <option value="kids_safe">Kids Safe (e.g. Travel Tots)</option>
                    <option value="general">General</option>
                    <option value="brand_safe_strict">Strict Brand Safe</option>
                  </select>
                </label>

                <label className="text-xs font-medium text-slate-600">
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
                    className={inputCls}
                  />
                </label>
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <label className="text-xs font-medium text-slate-600 lg:col-span-2">
                  Banned Words Blocklist (comma-separated)
                  <input
                    type="text"
                    value={bannedDraft}
                    onChange={(e) => setBannedDraft(e.target.value)}
                    placeholder="e.g. word1, word2"
                    className={inputCls}
                  />
                </label>

                <label className="text-xs font-medium text-slate-600">
                  Owner Unlimited Emails (Phase 3)
                  <input
                    type="text"
                    value={ownerDraft}
                    onChange={(e) => setOwnerDraft(e.target.value)}
                    className={inputCls}
                  />
                </label>

                <label className="text-xs font-medium text-slate-600">
                  Weekly Free Limit (Phase 3)
                  <input
                    type="number"
                    min="1"
                    max="10"
                    value={settings.weeklyFreeLimit}
                    onChange={(e) =>
                      setSettings({ ...settings, weeklyFreeLimit: Number(e.target.value) })
                    }
                    className={inputCls}
                  />
                </label>
              </div>
            </section>

            {/* 15–30 Day Canva-Inspired Style Refresh Library */}
            {styleLib ? (
              <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="flex items-center gap-2 text-sm font-bold text-slate-900">
                      <Palette className="h-4 w-4 text-teal-600" />
                      15–30 Day Canva-Inspired Style Refresh Library
                    </h2>
                    <p className="mt-0.5 text-xs text-slate-500">
                      Active: <strong className="text-slate-900">{styleLib.activePack.name}</strong> ·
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
                    className="inline-flex items-center gap-2 rounded-lg border border-teal-300 bg-teal-50 px-3 py-2 text-xs font-semibold text-teal-800 hover:bg-teal-100"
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
                            ? "border-teal-500 bg-teal-50/70 ring-1 ring-teal-500/40"
                            : "border-slate-200 bg-slate-50 hover:border-slate-400"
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
                              className="h-4 w-4 rounded-full border border-slate-300"
                              style={{ backgroundColor: hex }}
                            />
                          ))}
                          {active ? (
                            <span className="ml-auto rounded-full bg-teal-600 px-2 py-0.5 text-[10px] font-bold text-white">
                              ACTIVE
                            </span>
                          ) : null}
                        </div>
                        <div className="text-xs font-semibold text-slate-900">{pack.name}</div>
                        <div className="mt-0.5 text-[11px] text-slate-500">{pack.mood}</div>
                      </button>
                    );
                  })}
                </div>
              </section>
            ) : null}
          </>
        )}
      </main>
    </div>
  );
}
