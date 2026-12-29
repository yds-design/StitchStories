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

export default function CreatePage() {
  const [folder, setFolder] = useState("MyStory");
  const [mode, setMode] = useState<"paste_script" | "ai_prompt">("paste_script");
  const [provider, setProvider] = useState<"gemini" | "groq" | "openai" | "anthropic">("gemini");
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

  // Restore persisted form values on mount so tab switches never wipe selections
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

  // Persist every form change to localStorage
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

  // Reload saved scenes.json + metadata.json + budget for the active folder
  useEffect(() => {
    if (!hydrated || !folder.trim()) return;
    void (async () => {
      const res = await fetch(`/api/storyboard?folder=${encodeURIComponent(folder)}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json();
        setBudget(data.budget);
        if (Array.isArray(data.scenes) && data.scenes.length > 0) {
          setScenes(data.scenes);
        } else {
          setScenes([]);
        }
        if (data.metadata) setMetadata(data.metadata);
        else setMetadata(null);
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
      setError("Please confirm content rights and owner responsibility below first.");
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
        `Saved ${data.scenes.length} scenes to content/${folder}/captions.csv & scenes.json.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to generate");
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveScenes = async () => {
    setSaving(true);
    setError(null);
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

  return (
    <div className="min-h-screen bg-[#090d16] text-slate-100">
      <AppHeader sectionLabel="Step 2 · Prompt, Paste Script, Uploads & Free Voiceovers" />

      <main className="mx-auto max-w-6xl space-y-6 px-6 py-6">
        {/* Input & Source Configuration */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setMode("paste_script")}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  mode === "paste_script"
                    ? "bg-amber-500 text-slate-950"
                    : "bg-slate-800 text-slate-300"
                }`}
              >
                Paste Script (₹0 · No API key)
              </button>
              <button
                type="button"
                onClick={() => setMode("ai_prompt")}
                className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                  mode === "ai_prompt"
                    ? "bg-rose-600 text-white"
                    : "bg-slate-800 text-slate-300"
                }`}
              >
                AI Prompt (BYOK)
              </button>
            </div>
            {budget ? (
              <span
                className={`rounded-full px-3 py-1 text-xs ${
                  budget.overBudget
                    ? "bg-red-950 text-red-200"
                    : "bg-emerald-950 text-emerald-200"
                }`}
              >
                {budget.message}
              </span>
            ) : null}
          </div>

          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <label className="text-xs text-slate-400">
              Project Folder Name
              <input
                type="text"
                value={folder}
                onChange={(e) => setFolder(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </label>
            <label className="text-xs text-slate-400">
              Niche / Style Preset
              <input
                type="text"
                value={nichePreset}
                onChange={(e) => setNichePreset(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </label>
            <label className="text-xs text-slate-400">
              Language Mode
              <select
                value={languageMode}
                onChange={(e) =>
                  setLanguageMode(e.target.value as typeof languageMode)
                }
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="auto_mix">Auto Mix (Hinglish + Hindi)</option>
                <option value="hinglish">Hinglish</option>
                <option value="hi">Hindi (Devanagari)</option>
                <option value="en">English</option>
              </select>
            </label>
            <label className="text-xs text-slate-400">
              Target Scenes (max {budget?.maxScenesAllowed ?? 8})
              <input
                type="number"
                min="1"
                max={budget?.maxScenesAllowed ?? 20}
                value={sceneCount}
                onChange={(e) => setSceneCount(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              />
            </label>
          </div>

          <div className="mt-4 grid gap-4 sm:grid-cols-3">
            <label className="text-xs text-slate-400">
              Default Visual Source (override per scene)
              <select
                value={defaultVisual}
                onChange={(e) => setDefaultVisual(e.target.value as VisualSourceMode)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="upload_video">Upload Own Video</option>
                <option value="upload_image_motion">Upload Own Image (motion)</option>
                <option value="ai_image_motion">AI Image + Motion</option>
                <option value="ai_video_api">AI Video API</option>
              </select>
            </label>
            <label className="text-xs text-slate-400">
              Default Audio Source (override per scene)
              <select
                value={defaultAudio}
                onChange={(e) => setDefaultAudio(e.target.value as AudioSourceMode)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                <option value="free_tts">Free Neural TTS (edge-tts)</option>
                <option value="upload_audio">Upload Own Audio</option>
                <option value="keep_clip_audio">Keep Clip Original Audio</option>
                <option value="silent">Silent</option>
              </select>
            </label>
            <label className="text-xs text-slate-400">
              Default Free Voice (Hindi / English)
              <select
                value={defaultVoiceId}
                onChange={(e) => setDefaultVoiceId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white"
              >
                {FREE_VOICE_OPTIONS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {mode === "ai_prompt" ? (
            <div className="mt-4 space-y-3">
              <div className="flex flex-wrap items-center gap-3">
                <label className="text-xs text-slate-400">LLM Provider:</label>
                <select
                  value={provider}
                  onChange={(e) => setProvider(e.target.value as typeof provider)}
                  className="rounded-lg border border-slate-700 bg-slate-950 px-3 py-1.5 text-xs text-white"
                >
                  <option value="gemini">Gemini 2.5 Flash</option>
                  <option value="groq">Groq Llama 3.3 70B</option>
                  <option value="openai">OpenAI GPT-4o mini</option>
                  <option value="anthropic">Anthropic Claude</option>
                </select>
                <Link
                  href="/settings"
                  className="text-xs text-amber-300 underline hover:text-amber-200"
                >
                  Configure BYOK key →
                </Link>
              </div>
              <textarea
                rows={4}
                value={prompt}
                onChange={(e) => setPrompt(e.target.value)}
                placeholder="e.g. Create a joyful 5-scene vertical travel reel of an Indian family exploring Jaipur's Hawa Mahal, Amber Fort, local bazaar, dal baati, and sunset..."
                className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 text-sm text-white"
              />
            </div>
          ) : (
            <div className="mt-4">
              <textarea
                rows={5}
                value={pastedScript}
                onChange={(e) => setPastedScript(e.target.value)}
                className="w-full rounded-xl border border-slate-700 bg-slate-950 p-3 text-sm text-white"
              />
            </div>
          )}

          {/* Mandatory Ownership & Responsibility Consent Gate */}
          <div className="mt-4 space-y-2 rounded-xl border border-amber-700/50 bg-amber-950/25 p-3.5 text-xs text-amber-100">
            <div className="flex items-center gap-2 font-semibold text-amber-300">
              <ShieldAlert className="h-4 w-4" />
              Ownership &amp; Responsibility Notice
            </div>
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                checked={rightsConfirmed}
                onChange={(e) => setRightsConfirmed(e.target.checked)}
                className="mt-0.5 accent-amber-400"
              />
              <span>
                I confirm I own or hold rights/consent for all prompts, scripts, uploaded clips, audio, music, and reference images used in this project.
              </span>
            </label>
            <label className="flex items-start gap-2">
              <input
                type="checkbox"
                checked={ownerLiabilityAccepted}
                onChange={(e) => setOwnerLiabilityAccepted(e.target.checked)}
                className="mt-0.5 accent-amber-400"
              />
              <span>
                I understand ownership and legal responsibility for all content and violations lie solely with me (the project owner).
              </span>
            </label>
          </div>

          <div className="mt-4 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={generating}
              onClick={() => void handleGenerateStoryboard()}
              className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-rose-700 to-amber-600 px-5 py-2.5 text-sm font-semibold text-white hover:from-rose-600 hover:to-amber-500 disabled:opacity-50"
            >
              {generating ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Wand2 className="h-4 w-4" />
              )}
              {mode === "ai_prompt" ? "Generate Storyboard (AI)" : "Parse Script to Storyboard"}
            </button>
            <Link
              href="/"
              onClick={() => saveActiveFolder(folder)}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-700 px-4 py-2.5 text-sm text-slate-200 hover:bg-slate-800"
            >
              Open in Stitcher
              <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        </section>

        {/* Optional Project design.md */}
        <section className="rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
          <DesignMdUploader scope="project" folder={folder} compact />
        </section>

        {error ? (
          <div className="flex items-center gap-2 rounded-xl border border-red-800 bg-red-950/40 px-4 py-3 text-sm text-red-200">
            <AlertTriangle className="h-4 w-4 shrink-0" />
            {error}
          </div>
        ) : null}

        {notice ? (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-800 bg-emerald-950/40 px-4 py-3 text-sm text-emerald-200">
            <CheckCircle2 className="h-4 w-4 shrink-0" />
            {notice}
          </div>
        ) : null}

        {/* Interactive Storyboard Editor */}
        {scenes.length > 0 ? (
          <section className="space-y-4 rounded-2xl border border-slate-800 bg-slate-900/60 p-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-sm font-semibold text-white">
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
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-700 px-3 py-1.5 text-xs text-slate-200 hover:bg-slate-800"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Scene
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveScenes()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500"
                >
                  <Save className="h-3.5 w-3.5" /> Save CSV &amp; Scenes
                </button>
              </div>
            </div>

            {scenes.map((scene, idx) => (
              <div
                key={idx}
                className="space-y-3 rounded-xl border border-slate-800 bg-slate-950/70 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="rounded bg-rose-900/60 px-2 py-0.5 font-mono text-xs font-bold text-rose-200">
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
                      className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-white"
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
                      className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-white"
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
                      className="inline-flex items-center gap-1 rounded bg-sky-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-600 disabled:opacity-50"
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
                      className="rounded p-1 text-slate-500 hover:bg-red-950/60 hover:text-red-300"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {voiceStatus[scene.scene] ? (
                  <p className="text-[11px] text-sky-300">
                    ✓ Generated {voiceStatus[scene.scene]}
                  </p>
                ) : null}

                <div className="grid gap-3 sm:grid-cols-3">
                  <input
                    value={scene.title}
                    onChange={(e) => updateScene(idx, { title: e.target.value })}
                    placeholder="Scene Title"
                    className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white"
                  />
                  <input
                    value={scene.captions}
                    onChange={(e) => updateScene(idx, { captions: e.target.value })}
                    placeholder="Display captions (use | to split)"
                    className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white"
                  />
                  <input
                    value={scene.voice_text_hindi}
                    onChange={(e) =>
                      updateScene(idx, { voice_text_hindi: e.target.value })
                    }
                    placeholder="Spoken Hindi / English script"
                    className="rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs text-white"
                  />
                </div>
              </div>
            ))}

            {metadata ? (
              <div className="rounded-xl border border-slate-800 bg-slate-950 p-4 text-xs text-slate-300 space-y-1.5">
                <div className="font-semibold text-amber-300">Generated SEO Metadata</div>
                <p><strong>Titles:</strong> {metadata.titles.join(" · ")}</p>
                <p><strong>Hashtags:</strong> {metadata.hashtags.join(" ")}</p>
                <p className="text-slate-400">{metadata.aiDisclosureReminder}</p>
              </div>
            ) : null}
          </section>
        ) : null}

        {/* Guided Workflow Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-800 pt-4">
          <Link
            href="/settings"
            className="inline-flex items-center gap-2 rounded-xl border border-slate-700 px-4 py-2 text-sm text-slate-200 hover:bg-slate-800"
          >
            <ArrowLeft className="h-4 w-4" />
            Step 1 · Setup &amp; Design
          </Link>
          <Link
            href="/"
            onClick={() => saveActiveFolder(folder)}
            className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-rose-700 to-amber-600 px-5 py-2.5 text-sm font-semibold text-white hover:from-rose-600 hover:to-amber-500"
          >
            Next: Step 3 · Style, Preview &amp; Render
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      </main>
    </div>
  );
}
