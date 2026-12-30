"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Loader2,
  Mic,
  Plus,
  Save,
  ShieldAlert,
  Trash2,
  Wand2,
} from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { DesignMdUploader } from "@/components/DesignMdUploader";
import { FREE_VOICE_OPTIONS } from "@/lib/themes";
import {
  loadActiveFolder,
  loadCreateState,
  saveActiveFolder,
  saveCreateState,
} from "@/lib/uiPersistence";
import type {
  AudioSourceMode,
  ProjectMetadata,
  StoryboardScene,
  VisualSourceMode,
} from "@/lib/types";
import type { SceneBudgetSummary } from "@/lib/validators";

type LlmProviderId = "gemini" | "groq" | "openai" | "anthropic";

const LLM_PROVIDERS: Array<{ id: LlmProviderId; label: string }> = [
  { id: "gemini", label: "Gemini 2.5 Flash" },
  { id: "groq", label: "Groq Llama 3.3 70B" },
  { id: "openai", label: "OpenAI GPT-4o mini" },
  { id: "anthropic", label: "Anthropic Claude 3.5 Sonnet" },
];

export default function CreatePage() {
  const [folder, setFolder] = useState("MyStory");
  const [mode, setMode] = useState<"paste_script" | "ai_prompt">("paste_script");
  const [provider, setProvider] = useState<LlmProviderId>("gemini");
  const [keyStatus, setKeyStatus] = useState<
    Partial<Record<LlmProviderId, { configured: boolean; masked: string }>>
  >({});
  const [nichePreset, setNichePreset] = useState("Indian Travel Tots");
  const [languageMode, setLanguageMode] = useState<"en" | "hi" | "hinglish" | "auto_mix">(
    "auto_mix"
  );
  const [sceneCount, setSceneCount] = useState(5);
  const [prompt, setPrompt] = useState("");
  const [pastedScript, setPastedScript] = useState(
    "Scene 1: Gateway of India\nWow, kitna grand hai yeh!|Yeh Mumbai ka icon hai.\n\nScene 2: Marine Drive\nKitni sukoon wali hawa hai.|Isse Queen's Necklace bolte hain!"
  );
  const [defaultVisual, setDefaultVisual] = useState<VisualSourceMode>("upload_video");
  const [defaultAudio, setDefaultAudio] = useState<AudioSourceMode>("free_tts");
  const [defaultVoiceId, setDefaultVoiceId] = useState<string>(FREE_VOICE_OPTIONS[0].id);

  const [rightsConfirmed, setRightsConfirmed] = useState(false);
  const [ownerLiabilityAccepted, setOwnerLiabilityAccepted] = useState(false);

  const [scenes, setScenes] = useState<StoryboardScene[]>([]);
  const [metadata, setMetadata] = useState<ProjectMetadata | null>(null);
  const [budget, setBudget] = useState<SceneBudgetSummary | null>(null);

  const [hydrated, setHydrated] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [voiceLoading, setVoiceLoading] = useState<Record<number, boolean>>({});
  const [voiceStatus, setVoiceStatus] = useState<Record<number, string>>({});
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Restore persisted form values on mount
  useEffect(() => {
    const saved = loadCreateState();
    const sharedFolder = loadActiveFolder();
    if (saved) {
      if (sharedFolder || saved.folder) setFolder(sharedFolder || saved.folder!);
      if (saved.mode) setMode(saved.mode);
      if (saved.provider) setProvider(saved.provider);
      if (saved.nichePreset !== undefined) setNichePreset(saved.nichePreset);
      if (saved.languageMode) setLanguageMode(saved.languageMode);
      if (typeof saved.sceneCount === "number") setSceneCount(saved.sceneCount);
      if (saved.prompt !== undefined) setPrompt(saved.prompt);
      if (saved.pastedScript !== undefined) setPastedScript(saved.pastedScript);
      if (saved.defaultVisual) setDefaultVisual(saved.defaultVisual);
      if (saved.defaultAudio) setDefaultAudio(saved.defaultAudio);
      if (saved.defaultVoiceId) setDefaultVoiceId(saved.defaultVoiceId);
      if (typeof saved.rightsConfirmed === "boolean") setRightsConfirmed(saved.rightsConfirmed);
      if (typeof saved.ownerLiabilityAccepted === "boolean")
        setOwnerLiabilityAccepted(saved.ownerLiabilityAccepted);
    } else if (sharedFolder) {
      setFolder(sharedFolder);
    }
    setHydrated(true);
  }, []);

  // Load live BYOK key status so LLM provider list accurately reflects configured keys
  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch("/api/settings", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as {
          keys: Record<LlmProviderId, { configured: boolean; masked: string }>;
        };
        if (data.keys) {
          setKeyStatus(data.keys);
          // Auto-switch to first configured provider if current has no key
          setProvider((curr) => {
            if (data.keys[curr]?.configured) return curr;
            const firstReady = LLM_PROVIDERS.find((p) => data.keys[p.id]?.configured);
            return firstReady ? firstReady.id : curr;
          });
        }
      } catch {
        // ignore
      }
    })();
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    saveCreateState({
      folder,
      mode,
      provider,
      nichePreset,
      languageMode,
      sceneCount,
      prompt,
      pastedScript,
      defaultVisual,
      defaultAudio,
      defaultVoiceId,
      rightsConfirmed,
      ownerLiabilityAccepted,
    });
  }, [
    hydrated,
    folder,
    mode,
    provider,
    nichePreset,
    languageMode,
    sceneCount,
    prompt,
    pastedScript,
    defaultVisual,
    defaultAudio,
    defaultVoiceId,
    rightsConfirmed,
    ownerLiabilityAccepted,
  ]);

  useEffect(() => {
    if (!hydrated || !folder.trim()) return;
    void (async () => {
      const res = await fetch(`/api/storyboard?folder=${encodeURIComponent(folder)}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json();
        setBudget(data.budget);
        setScenes(Array.isArray(data.scenes) ? data.scenes : []);
        setMetadata(data.metadata ?? null);
      }
    })();
  }, [hydrated, folder]);

  const logConsent = async (action: "ai_generate" | "render" | "voice_clone") => {
    const res = await fetch("/api/consent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        folder,
        action,
        rightsConfirmed,
        ownerResponsibilityAccepted: ownerLiabilityAccepted,
        musicLicenseConfirmed: true,
        voiceCloneConsent: false,
        aiDisclosureAcknowledged: true,
      }),
    });
    if (!res.ok) {
      const d = await res.json().catch(() => ({}));
      throw new Error(d.error || "Consent confirmation required.");
    }
  };

  const handleGenerateStoryboard = async () => {
    setError(null);
    setNotice(null);
    if (!rightsConfirmed || !ownerLiabilityAccepted) {
      setError("Please check both Ownership & Responsibility boxes before generating.");
      return;
    }

    setGenerating(true);
    try {
      await logConsent("ai_generate");
      const res = await fetch("/api/storyboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          folder,
          mode,
          prompt,
          pastedScript,
          nichePreset,
          languageMode,
          sceneCount,
          provider,
          defaultVisualSource: defaultVisual,
          defaultAudioSource: defaultAudio,
          defaultVoiceId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Generation failed");
      setScenes(data.scenes);
      setMetadata(data.metadata);
      setBudget(data.budget);
      setNotice(
        `Saved ${data.scenes.length} scene(s) to content/${folder}/captions.csv & scenes.json. Review below or click Next: Step 3 →.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate storyboard");
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveScenes = async () => {
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const res = await fetch("/api/storyboard", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ folder, scenes }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Save failed");
      setBudget(data.budget);
      setNotice(`Updated content/${folder}/captions.csv & scenes.json.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save failed");
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateVoice = async (scene: StoryboardScene) => {
    setVoiceLoading((p) => ({ ...p, [scene.scene]: true }));
    setError(null);
    setNotice(null);
    try {
      const text = scene.voice_text_hindi.trim() || scene.captions.trim();
      const res = await fetch("/api/generate-voice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          folder,
          scene: scene.scene,
          text,
          voiceId: scene.voiceId || defaultVoiceId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "TTS failed");
      setVoiceStatus((p) => ({
        ...p,
        [scene.scene]: `${data.voiceFile} (${data.durationSec?.toFixed(1) ?? "?"}s · ${data.sizeMB} MB)`,
      }));
      setNotice(`Generated ${data.voiceFile} for Scene ${String(scene.scene).padStart(2, "0")}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "TTS failed");
    } finally {
      setVoiceLoading((p) => ({ ...p, [scene.scene]: false }));
    }
  };

  const updateScene = (idx: number, patch: Partial<StoryboardScene>) => {
    setScenes((prev) =>
      prev.map((s, i) => (i === idx ? { ...s, ...patch } : s))
    );
  };

  const selectedKeyReady = Boolean(keyStatus[provider]?.configured);
  const inputCls =
    "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/15";

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <AppHeader sectionLabel="Step 2 · Prompt, Paste Script, Project design.md & Free Voiceovers" />

      <main className="mx-auto max-w-[1440px] space-y-4 px-5 py-4">
        {/* TOP Workflow Navigation + Primary CTA Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/settings"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Step 1 · Setup
            </Link>
            {budget ? (
              <span
                className={`rounded-full border px-3 py-1 text-[11px] font-medium ${
                  budget.overBudget
                    ? "border-red-200 bg-red-50 text-red-700"
                    : "border-emerald-200 bg-emerald-50 text-emerald-700"
                }`}
              >
                {budget.message}
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={generating}
              onClick={() => void handleGenerateStoryboard()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-gradient-to-r from-rose-600 to-amber-500 px-4 py-2 text-xs font-semibold text-white shadow-sm hover:from-rose-700 hover:to-amber-600 disabled:opacity-50"
            >
              {generating ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Wand2 className="h-3.5 w-3.5" />
              )}
              {mode === "ai_prompt" ? "Generate Storyboard (AI)" : "Parse Script (₹0)"}
            </button>
            <Link
              href="/"
              onClick={() => saveActiveFolder(folder)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-700"
            >
              Next: Step 3 · Studio &amp; Render
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        {/* TOP Feedback Banners (ALWAYS visible without scrolling!) */}
        {error ? (
          <div className="flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800 shadow-xs">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
            <span>{error}</span>
          </div>
        ) : null}

        {notice ? (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800 shadow-xs">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{notice}</span>
          </div>
        ) : null}

        {/* ABOVE THE FOLD 2-Column Setup Grid */}
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
          {/* Left: Mode, Project Inputs, Script/Prompt, Consent */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => setMode("paste_script")}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    mode === "paste_script"
                      ? "bg-amber-500 text-white shadow-xs"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  Paste Script (₹0 · No Key)
                </button>
                <button
                  type="button"
                  onClick={() => setMode("ai_prompt")}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                    mode === "ai_prompt"
                      ? "bg-rose-600 text-white shadow-xs"
                      : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                  }`}
                >
                  AI Prompt (BYOK)
                </button>
              </div>
              <span className="text-[11px] text-slate-500">
                Active folder: <strong className="text-slate-800">content/{folder}/</strong>
              </span>
            </div>

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <label className="text-[11px] font-medium text-slate-600">
                Project Folder
                <input
                  type="text"
                  value={folder}
                  onChange={(e) => setFolder(e.target.value)}
                  className={inputCls}
                />
              </label>
              <label className="text-[11px] font-medium text-slate-600">
                Niche / Style
                <input
                  type="text"
                  value={nichePreset}
                  onChange={(e) => setNichePreset(e.target.value)}
                  className={inputCls}
                />
              </label>
              <label className="text-[11px] font-medium text-slate-600">
                Language Mode
                <select
                  value={languageMode}
                  onChange={(e) => setLanguageMode(e.target.value as typeof languageMode)}
                  className={inputCls}
                >
                  <option value="auto_mix">Auto Mix (Hinglish + Hindi)</option>
                  <option value="hinglish">Hinglish</option>
                  <option value="hi">Hindi (Devanagari)</option>
                  <option value="en">English</option>
                </select>
              </label>
              <label className="text-[11px] font-medium text-slate-600">
                Scenes (max {budget?.maxScenesAllowed ?? 8})
                <input
                  type="number"
                  min="1"
                  max={budget?.maxScenesAllowed ?? 20}
                  value={sceneCount}
                  onChange={(e) => setSceneCount(Number(e.target.value))}
                  className={inputCls}
                />
              </label>
            </div>

            {mode === "ai_prompt" ? (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="text-xs font-medium text-slate-700">LLM Provider:</label>
                  <select
                    value={provider}
                    onChange={(e) => setProvider(e.target.value as LlmProviderId)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900"
                  >
                    {LLM_PROVIDERS.map((p) => {
                      const ready = Boolean(keyStatus[p.id]?.configured);
                      return (
                        <option key={p.id} value={p.id}>
                          {p.label} — {ready ? "✓ Key Ready" : "No Key"}
                        </option>
                      );
                    })}
                  </select>
                  {selectedKeyReady ? (
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700 border border-emerald-200">
                      ✓ Connected ({keyStatus[provider]?.masked})
                    </span>
                  ) : (
                    <Link
                      href="/settings"
                      className="rounded-full bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800 border border-amber-200 hover:bg-amber-100"
                    >
                      No key saved — Add in Step 1 →
                    </Link>
                  )}
                </div>
                <textarea
                  rows={4}
                  value={prompt}
                  onChange={(e) => setPrompt(e.target.value)}
                  placeholder="e.g. Create a joyful 5-scene vertical travel reel of an Indian family exploring Jaipur's Hawa Mahal, Amber Fort, local bazaar, dal baati, and sunset..."
                  className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-900 outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/15"
                />
              </div>
            ) : (
              <textarea
                rows={5}
                value={pastedScript}
                onChange={(e) => setPastedScript(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-900 outline-none focus:border-amber-500 focus:ring-2 focus:ring-amber-500/15"
              />
            )}

            {/* Compact Ownership & Responsibility Consent Gate */}
            <div className="space-y-1.5 rounded-xl border border-amber-200 bg-amber-50/80 p-3 text-xs text-amber-950">
              <div className="flex items-center gap-1.5 font-semibold text-amber-800">
                <ShieldAlert className="h-3.5 w-3.5" />
                Ownership &amp; Responsibility Consent (required)
              </div>
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={rightsConfirmed}
                  onChange={(e) => setRightsConfirmed(e.target.checked)}
                  className="mt-0.5 accent-amber-600"
                />
                <span>
                  I confirm I own or hold valid rights/consent for all prompts, scripts, media, music, and references.
                </span>
              </label>
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={ownerLiabilityAccepted}
                  onChange={(e) => setOwnerLiabilityAccepted(e.target.checked)}
                  className="mt-0.5 accent-amber-600"
                />
                <span>
                  I accept sole legal responsibility for this content and any violations.
                </span>
              </label>
            </div>
          </section>

          {/* Right: Project design.md + Default Sources (FULLY visible above the fold!) */}
          <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <DesignMdUploader scope="project" folder={folder} compact />

            <div className="space-y-2.5 border-t border-slate-200 pt-3">
              <h3 className="text-xs font-bold text-slate-900">
                Default Sources (override per scene below)
              </h3>
              <label className="block text-[11px] font-medium text-slate-600">
                Default Visual Source
                <select
                  value={defaultVisual}
                  onChange={(e) => setDefaultVisual(e.target.value as VisualSourceMode)}
                  className={inputCls}
                >
                  <option value="upload_video">Upload Own Video</option>
                  <option value="upload_image_motion">Upload Own Image (motion)</option>
                  <option value="ai_image_motion">AI Image + Motion</option>
                  <option value="ai_video_api">AI Video API</option>
                </select>
              </label>
              <label className="block text-[11px] font-medium text-slate-600">
                Default Audio Source
                <select
                  value={defaultAudio}
                  onChange={(e) => setDefaultAudio(e.target.value as AudioSourceMode)}
                  className={inputCls}
                >
                  <option value="free_tts">Free Neural TTS (edge-tts)</option>
                  <option value="upload_audio">Upload Own Audio</option>
                  <option value="keep_clip_audio">Keep Clip Original Audio</option>
                  <option value="silent">Silent</option>
                </select>
              </label>
              <label className="block text-[11px] font-medium text-slate-600">
                Default Free Voice (Hindi / English)
                <select
                  value={defaultVoiceId}
                  onChange={(e) => setDefaultVoiceId(e.target.value)}
                  className={inputCls}
                >
                  {FREE_VOICE_OPTIONS.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.label}
                    </option>
                  ))}
                </select>
              </label>
            </div>
          </section>
        </div>

        {/* Interactive Storyboard Editor */}
        {scenes.length > 0 ? (
          <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-bold text-slate-900">
                Storyboard Editor ({scenes.length} scenes)
              </h2>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() =>
                    setScenes((prev) => [
                      ...prev,
                      {
                        scene: prev.length + 1,
                        title: `Scene ${prev.length + 1}`,
                        captions: "Caption line",
                        voice_text_hindi: "",
                        speaker: "narrator",
                        imagePrompt: "",
                        videoPrompt: "",
                        durationSec: 8,
                        visualSource: defaultVisual,
                        audioSource: defaultAudio,
                        voiceId: defaultVoiceId,
                      },
                    ])
                  }
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Scene
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveScenes()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <Save className="h-3.5 w-3.5" /> Save CSV &amp; Scenes
                </button>
              </div>
            </div>

            {scenes.map((scene, idx) => (
              <div
                key={idx}
                className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded bg-rose-100 px-2 py-0.5 font-mono text-xs font-bold text-rose-700">
                    Scene {String(scene.scene).padStart(2, "0")}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      value={scene.visualSource}
                      onChange={(e) =>
                        updateScene(idx, {
                          visualSource: e.target.value as VisualSourceMode,
                        })
                      }
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-800"
                    >
                      <option value="upload_video">Visual: Upload Video</option>
                      <option value="upload_image_motion">Visual: Upload Image</option>
                      <option value="ai_image_motion">Visual: AI Image</option>
                      <option value="ai_video_api">Visual: AI Video</option>
                    </select>
                    <select
                      value={scene.audioSource}
                      onChange={(e) =>
                        updateScene(idx, {
                          audioSource: e.target.value as AudioSourceMode,
                        })
                      }
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-800"
                    >
                      <option value="free_tts">Audio: Free TTS</option>
                      <option value="upload_audio">Audio: Upload Own</option>
                      <option value="keep_clip_audio">Audio: Clip Original</option>
                      <option value="silent">Audio: Silent</option>
                    </select>
                    <button
                      type="button"
                      disabled={voiceLoading[scene.scene]}
                      onClick={() => void handleGenerateVoice(scene)}
                      className="inline-flex items-center gap-1 rounded bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
                    >
                      {voiceLoading[scene.scene] ? (
                        <Loader2 className="h-3 w-3 animate-spin" />
                      ) : (
                        <Mic className="h-3 w-3" />
                      )}
                      Generate Voice (₹0)
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setScenes((prev) =>
                          prev
                            .filter((_, i) => i !== idx)
                            .map((s, i) => ({ ...s, scene: i + 1 }))
                        )
                      }
                      className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {voiceStatus[scene.scene] ? (
                  <p className="text-[11px] font-medium text-sky-700">
                    ✓ Generated {voiceStatus[scene.scene]}
                  </p>
                ) : null}

                <div className="grid gap-2.5 sm:grid-cols-3">
                  <input
                    value={scene.title}
                    onChange={(e) => updateScene(idx, { title: e.target.value })}
                    placeholder="Scene Title"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
                  />
                  <input
                    value={scene.captions}
                    onChange={(e) => updateScene(idx, { captions: e.target.value })}
                    placeholder="Display captions (use | to split)"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
                  />
                  <input
                    value={scene.voice_text_hindi}
                    onChange={(e) =>
                      updateScene(idx, { voice_text_hindi: e.target.value })
                    }
                    placeholder="Spoken Hindi / English script"
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900"
                  />
                </div>
              </div>
            ))}

            {metadata ? (
              <div className="space-y-1 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700">
                <div className="font-bold text-slate-900">Generated SEO Metadata</div>
                <p><strong>Titles:</strong> {metadata.titles.join(" · ")}</p>
                <p><strong>Hashtags:</strong> {metadata.hashtags.join(" ")}</p>
                <p className="text-slate-500">{metadata.aiDisclosureReminder}</p>
              </div>
            ) : null}
          </section>
        ) : null}
      </main>
    </div>
  );
}
