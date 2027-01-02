"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileText,
  Image as ImageIcon,
  Loader2,
  Lock,
  Mic,
  Play,
  Plus,
  Save,
  ScrollText,
  ShieldAlert,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
  Video,
  Wand2,
  X,
} from "lucide-react";
import { AppHeader } from "@/components/AppHeader";
import { CharacterRefCard } from "@/components/CharacterRefCard";
import { DesignMdUploader } from "@/components/DesignMdUploader";
import { MasterPlanCard } from "@/components/MasterPlanCard";
import { ProjectLogsModal } from "@/components/ProjectLogsModal";
import { ENABLE_AI_VIDEO_GENERATION } from "@/lib/featureFlags";
import { FREE_VOICE_OPTIONS } from "@/lib/themes";
import {
  loadActiveFolder,
  loadCreateState,
  saveActiveFolder,
  saveCreateState,
} from "@/lib/uiPersistence";
import type {
  AudioSourceMode,
  MasterPlanData,
  ProjectMetadata,
  StoryboardScene,
  VisualSourceMode,
} from "@/lib/types";
import type { SceneBudgetSummary } from "@/lib/validators";

type LlmProviderId = string;

const BUILTIN_LLM_PROVIDERS: Array<{ id: string; label: string }> = [
  { id: "gemini", label: "Gemini 3.5 Flash-Lite" },
  { id: "groq", label: "Groq Llama 3.3 70B" },
  { id: "openai", label: "OpenAI GPT-4o mini" },
  { id: "anthropic", label: "Anthropic Claude 3.5 Sonnet" },
];

interface CustomLlmOption {
  id: string;
  label: string;
  role: string;
  model: string;
  configured: boolean;
  masked: string;
}

const AI_IMAGE_MODELS = [
  { id: "gemini-3.1-flash-lite-image", label: "Flash-Lite Image (lowest tokens)" },
  { id: "gemini-nano-banana-2.1", label: "Nano Banana 2.1 (balanced)" },
  { id: "gemini-nano-banana-3", label: "Nano Banana 3 (paid · HD)" },
] as const;

function isImageFileName(name: string | undefined | null): boolean {
  if (!name) return false;
  return /\.(png|jpg|jpeg|webp)$/i.test(name);
}

function describeClientError(err: unknown, endpoint: string): string {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  const isNetwork =
    err instanceof TypeError ||
    /failed to fetch|networkerror|load failed|network request failed/i.test(raw);
  if (isNetwork) {
    return `Could not reach ${endpoint} (${raw || "network error"}). Likely causes: the local Next.js server stopped or restarted during a long AI call, the request timed out, or a browser extension blocked the call. Check the server terminal and click Download Log for diagnostics.`;
  }
  return raw || `Unexpected error calling ${endpoint}.`;
}

function downloadTextLog(filename: string, content: string): void {
  const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export default function CreatePage() {
  const sceneFileInputRef = useRef<HTMLInputElement | null>(null);
  const sceneOverrideInputRef = useRef<HTMLInputElement | null>(null);
  const pendingOverrideSceneRef = useRef<number | null>(null);
  const pendingUploadRef = useRef<{
    scene: number;
    kind: "image" | "video" | "visual" | "voice";
  } | null>(null);

  const [primaryRefFile, setPrimaryRefFile] = useState<string | null>(null);
  const [primaryRefKind, setPrimaryRefKind] = useState<"image" | "video" | null>(null);
  const [characterLockNote, setCharacterLockNote] = useState<string>("");
  const [sceneOverrides, setSceneOverrides] = useState<
    Record<number, { fileName: string; kind: "image" | "video" }>
  >({});
  const [refUploading, setRefUploading] = useState(false);
  const [overrideLoading, setOverrideLoading] = useState<Record<number, boolean>>({});
  const [savingNote, setSavingNote] = useState(false);
  const [noteSaved, setNoteSaved] = useState(false);
  const [refBust, setRefBust] = useState<number>(() => Date.now());

  const [existingFolders, setExistingFolders] = useState<string[]>([]);
  const [folder, setFolder] = useState("MyStory");
  const [mode, setMode] = useState<"paste_script" | "ai_prompt">("paste_script");
  const [provider, setProvider] = useState<LlmProviderId>("gemini");
  const [geminiModel, setGeminiModel] = useState<string>("gemini-3.5-flash-lite");
  const [aiImageModel, setAiImageModel] = useState<string>("gemini-3.1-flash-lite-image");
  const [targetTotalDurationSec, setTargetTotalDurationSec] = useState<number>(20);
  const [aspectRatio, setAspectRatio] = useState<"9:16" | "16:9" | "1:1">("9:16");
  const [advancedView, setAdvancedView] = useState<boolean>(false);
  const [overwriteExistingVisuals, setOverwriteExistingVisuals] = useState<boolean>(false);
  const [keyStatus, setKeyStatus] = useState<
    Record<string, { configured: boolean; masked: string }>
  >({});
  const [customLlmProviders, setCustomLlmProviders] = useState<CustomLlmOption[]>([]);
  const [nichePreset, setNichePreset] = useState("Indian Travel Tots");
  const [languageMode, setLanguageMode] = useState<"en" | "hi" | "hinglish" | "auto_mix">(
    "auto_mix"
  );
  const [sceneCount, setSceneCount] = useState(4);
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
  const [masterPlan, setMasterPlan] = useState<MasterPlanData | null>(null);
  const [consistencyBlock, setConsistencyBlock] = useState<{
    message: string;
    refFile: string;
    scene?: number;
    logFile?: string;
    logUrl?: string;
  } | null>(null);
  const [folderConflict, setFolderConflict] = useState<{
    existingFolder: string;
    suggestedName: string;
  } | null>(null);
  const [allowTextFallbackRun, setAllowTextFallbackRun] = useState(false);
  const [budget, setBudget] = useState<SceneBudgetSummary | null>(null);

  const [hydrated, setHydrated] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [saving, setSaving] = useState(false);
  const [voiceLoading, setVoiceLoading] = useState<Record<number, boolean>>({});
  const [voiceStatus, setVoiceStatus] = useState<Record<number, string>>({});
  const [visualLoading, setVisualLoading] = useState<Record<number, boolean>>({});
  const [sceneClipFiles, setSceneClipFiles] = useState<Record<number, string>>({});
  const [sceneVoiceFiles, setSceneVoiceFiles] = useState<Record<number, string>>({});
  const [visualBust, setVisualBust] = useState<number>(() => Date.now());
  const [audioBust, setAudioBust] = useState<number>(() => Date.now());
  const [batchGenerating, setBatchGenerating] = useState(false);
  // Default FALSE -> Strict 2-Stage Review Gate (Plan -> Approve -> Generate) to protect AI tokens!
  const [autoBuildAssets, setAutoBuildAssets] = useState(false);
  const pipelineAbortRef = useRef(false);
  const [pipelineProgress, setPipelineProgress] = useState<{
    active: boolean;
    done: number;
    total: number;
    label: string;
    errors: string[];
  } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorLogUrl, setErrorLogUrl] = useState<string | null>(null);
  const [errorLogFile, setErrorLogFile] = useState<string | null>(null);
  const [copiedError, setCopiedError] = useState(false);
  const [logsModalOpen, setLogsModalOpen] = useState(false);
  const [logsModalFile, setLogsModalFile] = useState<string | null>(null);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [collapsedScenes, setCollapsedScenes] = useState<Record<number, boolean>>({});
  const [dragSceneNum, setDragSceneNum] = useState<number | null>(null);
  const [previewMedia, setPreviewMedia] = useState<{
    url: string;
    fileName: string;
    kind: "image" | "video";
    title: string;
  } | null>(null);
  const [confirmAction, setConfirmAction] = useState<{
    title: string;
    message: string;
    confirmLabel: string;
    onConfirm: () => void;
  } | null>(null);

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

  // Load live BYOK key status & existing folders list
  useEffect(() => {
    void (async () => {
      try {
        const [res, fRes] = await Promise.all([
          fetch("/api/settings", { cache: "no-store" }),
          fetch("/api/folders", { cache: "no-store" }),
        ]);
        if (fRes.ok) {
          const fd = (await fRes.json()) as { folders?: string[] };
          setExistingFolders(fd.folders ?? []);
        }
        if (!res.ok) return;
        const data = (await res.json()) as {
          settings?: { geminiModel?: string };
          keys: Record<string, { configured: boolean; masked: string }>;
          customProviders?: CustomLlmOption[];
        };
        if (data.settings?.geminiModel) {
          setGeminiModel(data.settings.geminiModel);
        }
        const mergedKeys: Record<string, { configured: boolean; masked: string }> = {
          ...(data.keys ?? {}),
        };
        const customLlms = (data.customProviders ?? []).filter((p) => p.role === "llm");
        setCustomLlmProviders(customLlms);
        for (const cp of customLlms) {
          mergedKeys[`custom:${cp.id}`] = {
            configured: cp.configured,
            masked: cp.masked,
          };
        }
        if (data.keys || customLlms.length > 0) {
          setKeyStatus(mergedKeys);
          const allIds = [
            ...BUILTIN_LLM_PROVIDERS.map((p) => p.id),
            ...customLlms.map((cp) => `custom:${cp.id}`),
          ];
          // Auto-switch to first configured provider if current has no key
          setProvider((curr) => {
            if (mergedKeys[curr]?.configured) return curr;
            const firstReady = allIds.find((id) => mergedKeys[id]?.configured);
            return firstReady ? firstReady : curr;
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
      const [res, refRes] = await Promise.all([
        fetch(`/api/storyboard?folder=${encodeURIComponent(folder)}`, {
          cache: "no-store",
        }),
        fetch(`/api/character-ref?folder=${encodeURIComponent(folder)}`, {
          cache: "no-store",
        }),
      ]);
      if (res.ok) {
        const data = await res.json();
        setBudget(data.budget);
        setScenes(Array.isArray(data.scenes) ? data.scenes : []);
        setMetadata(data.metadata ?? null);
        setMasterPlan(data.masterPlan ?? null);
        const clips: Record<number, string> = {};
        const voices: Record<number, string> = {};
        const pScenes = data.pipelineState?.scenes ?? {};
        for (const [k, v] of Object.entries(pScenes) as Array<
          [string, { clipFile?: string; voiceFile?: string }]
        >) {
          const num = Number(k);
          if (!Number.isFinite(num)) continue;
          if (v.clipFile) clips[num] = v.clipFile;
          if (v.voiceFile) voices[num] = v.voiceFile;
        }
        setSceneClipFiles(clips);
        setSceneVoiceFiles(voices);
        setVisualBust(Date.now());
        setAudioBust(Date.now());
      }
      if (refRes.ok) {
        const refData = (await refRes.json()) as {
          primaryRefFile: string | null;
          primaryRefKind: "image" | "video" | null;
          characterLockNote: string;
          sceneOverrides: Record<number, { fileName: string; kind: "image" | "video" }>;
        };
        setPrimaryRefFile(refData.primaryRefFile ?? null);
        setPrimaryRefKind(refData.primaryRefKind ?? null);
        setCharacterLockNote(refData.characterLockNote ?? "");
        setSceneOverrides(refData.sceneOverrides ?? {});
        setRefBust(Date.now());
      }
    })();
  }, [hydrated, folder]);

  const logConsent = async (
    action: "ai_generate" | "render" | "voice_clone",
    targetFolder = folder
  ) => {
    const res = await fetch("/api/consent", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        folder: targetFolder,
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

  const handleNewProject = () => {
    const now = new Date();
    const stamp = `${String(now.getMonth() + 1).padStart(2, "0")}${String(
      now.getDate()
    ).padStart(2, "0")}-${String(now.getHours()).padStart(2, "0")}${String(
      now.getMinutes()
    ).padStart(2, "0")}`;
    const freshFolder = `Story-${stamp}`;
    pipelineAbortRef.current = true;
    setFolder(freshFolder);
    saveActiveFolder(freshFolder);
    // Clear ALL pre-loaded project data while keeping LLM/BYOK/voice settings untouched
    setScenes([]);
    setMetadata(null);
    setMasterPlan(null);
    setConsistencyBlock(null);
    setAllowTextFallbackRun(false);
    setSceneClipFiles({});
    setSceneVoiceFiles({});
    setVoiceStatus({});
    setCollapsedScenes({});
    setHasUnsavedChanges(false);
    setPrimaryRefFile(null);
    setPrimaryRefKind(null);
    setCharacterLockNote("");
    setSceneOverrides({});
    setPrompt("");
    setPastedScript("");
    setPipelineProgress(null);
    setError(null);
    setErrorLogUrl(null);
    setErrorLogFile(null);
    setFolderConflict(null);
    setNotice(
      `Started fresh project "${freshFolder}". Your LLM/BYOK keys & voice preferences are preserved — paste a new script or prompt!`
    );
  };

  const handleLoadExistingProject = (selectedFolder: string) => {
    if (!selectedFolder) return;
    pipelineAbortRef.current = true;
    // Clear previous project's media/ref immediately so React never fetches stale filenames under the new folder
    setScenes([]);
    setMetadata(null);
    setMasterPlan(null);
    setConsistencyBlock(null);
    setSceneClipFiles({});
    setSceneVoiceFiles({});
    setVoiceStatus({});
    setCollapsedScenes({});
    setHasUnsavedChanges(false);
    setPrimaryRefFile(null);
    setPrimaryRefKind(null);
    setCharacterLockNote("");
    setSceneOverrides({});
    setFolder(selectedFolder);
    saveActiveFolder(selectedFolder);
    setPipelineProgress(null);
    setError(null);
    setErrorLogUrl(null);
    setErrorLogFile(null);
    setFolderConflict(null);
    setNotice(`Loaded existing project: content/${selectedFolder}/`);
  };

  const handleGenerateStoryboard = async (opts?: {
    targetFolder?: string;
    confirmedOverwrite?: boolean;
  }) => {
    setError(null);
    setErrorLogUrl(null);
    setErrorLogFile(null);
    setNotice(null);
    setPipelineProgress(null);
    pipelineAbortRef.current = false;

    const activeFolder = (opts?.targetFolder ?? folder).trim() || "MyStory";

    if (!rightsConfirmed || !ownerLiabilityAccepted) {
      setError("Please check both Ownership & Responsibility boxes before generating.");
      return;
    }

    // If the target folder already exists, ask whether to replace or append an epoch timestamp
    if (
      !opts?.confirmedOverwrite &&
      existingFolders.some((f) => f.toLowerCase() === activeFolder.toLowerCase())
    ) {
      const epoch = Math.floor(Date.now() / 1000);
      setFolderConflict({
        existingFolder: activeFolder,
        suggestedName: `${activeFolder}-${epoch}`,
      });
      return;
    }

    setFolderConflict(null);
    setGenerating(true);
    try {
      await logConsent("ai_generate", activeFolder);
      const res = await fetch("/api/storyboard", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          folder: activeFolder,
          mode,
          prompt,
          pastedScript,
          nichePreset,
          languageMode,
          sceneCount,
          targetTotalDurationSec,
          aspectRatio,
          provider,
          defaultVisualSource: defaultVisual,
          defaultAudioSource: defaultAudio,
          defaultVoiceId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (data.logUrl) {
          setErrorLogUrl(String(data.logUrl));
          setErrorLogFile(data.logFile ? String(data.logFile) : null);
        }
        throw new Error(data.error || `Storyboard API failed (HTTP ${res.status})`);
      }

      const createdScenes: StoryboardScene[] = Array.isArray(data.scenes)
        ? data.scenes
        : [];
      setScenes(createdScenes);
      setHasUnsavedChanges(false);
      setCollapsedScenes({});
      setMetadata(data.metadata);
      setMasterPlan(data.masterPlan ?? null);
      setConsistencyBlock(null);
      if (data.masterPlan?.characterLockDetected) {
        setCharacterLockNote(String(data.masterPlan.characterLockDetected).slice(0, 180));
      }
      setBudget(data.budget);
      // Persist active folder immediately so header Step 3 & Next button both sync!
      saveActiveFolder(activeFolder);
      setExistingFolders((prev) =>
        prev.includes(activeFolder)
          ? prev
          : [...prev, activeFolder].sort((a, b) => a.localeCompare(b))
      );

      if (!autoBuildAssets || createdScenes.length === 0) {
        const conflictCount = data.masterPlan?.conflictsFound?.length ?? 0;
        const refTag = data.refAnalyzed
          ? " · Vision-verified from Primary Reference"
          : "";
        const fbTag =
          data.fallbackFrom && data.providerUsed
            ? ` · Auto-switched ${data.fallbackFrom} → ${data.providerUsed}`
            : "";
        setNotice(
          `Master Plan ready for content/${activeFolder}/ (${createdScenes.length} scenes${refTag}${fbTag})${
            conflictCount > 0
              ? ` — ${conflictCount} text-vs-reference conflict(s) flagged below!`
              : " — review below, then click Approve & Generate Assets (0 media tokens spent yet)."
          }`
        );
        return;
      }

      // Build sequential one-by-one queue: free TTS audio + AI visuals (token-safe)
      type QueueStep = { kind: "audio" | "visual"; scene: StoryboardScene };
      const queue: QueueStep[] = [];
      for (const s of createdScenes) {
        if (s.audioSource === "free_tts") {
          queue.push({ kind: "audio", scene: s });
        }
        if (
          s.visualSource === "ai_image_motion" ||
          s.visualSource === "ai_video_api"
        ) {
          queue.push({ kind: "visual", scene: s });
        }
      }

      if (queue.length === 0) {
        setNotice(
          `Saved ${createdScenes.length} scene(s) to content/${activeFolder}/. Upload your clips/audio or click Next: Step 3 →.`
        );
        return;
      }

      setPipelineProgress({
        active: true,
        done: 0,
        total: queue.length,
        label: `Storyboard saved (${createdScenes.length} scenes) — building audio & visuals one by one…`,
        errors: [],
      });

      const stepErrors: string[] = [];
      const fallbackNotes: string[] = [];
      const sessionBlockedModels = new Set<string>();
      let visualFatal = false;
      let doneCount = 0;
      let lastLogUrl: string | null = null;
      let lastLogFile: string | null = null;

      if (data.fallbackFrom && data.providerUsed) {
        fallbackNotes.push(
          `LLM auto-switched ${data.fallbackFrom} → ${data.providerUsed} due to rate limit.`
        );
      }

      for (const step of queue) {
        if (pipelineAbortRef.current) {
          stepErrors.push("Stopped by user — completed assets are already saved.");
          break;
        }
        const pad = String(step.scene.scene).padStart(2, "0");

        if (step.kind === "audio") {
          setPipelineProgress({
            active: true,
            done: doneCount,
            total: queue.length,
            label: `Scene ${pad}/${createdScenes.length} · Generating free voiceover (${step.scene.voiceId || defaultVoiceId})…`,
            errors: [...stepErrors],
          });
          setVoiceLoading((p) => ({ ...p, [step.scene.scene]: true }));
          try {
            const text =
              step.scene.voice_text_hindi.trim() || step.scene.captions.trim();
            const vRes = await fetch("/api/generate-voice", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                folder: activeFolder,
                scene: step.scene.scene,
                text,
                voiceId: step.scene.voiceId || defaultVoiceId,
              }),
            });
            const vData = await vRes.json();
            if (!vRes.ok) {
              stepErrors.push(`Scene ${pad} audio: ${vData.error || "TTS failed"}`);
            } else {
              setSceneVoiceFiles((p) => ({ ...p, [step.scene.scene]: vData.voiceFile }));
              setVoiceStatus((p) => ({
                ...p,
                [step.scene.scene]: `${vData.voiceFile} (${vData.durationSec?.toFixed(1) ?? "?"}s · ${vData.sizeMB} MB${
                  vData.fallbackFrom ? ` · fallback: ${vData.voiceId}` : ""
                })`,
              }));
              setAudioBust(Date.now());
            }
          } catch (err) {
            stepErrors.push(
              `Scene ${pad} audio: ${describeClientError(err, "/api/generate-voice")}`
            );
          } finally {
            setVoiceLoading((p) => ({ ...p, [step.scene.scene]: false }));
          }
        } else {
          if (visualFatal) {
            doneCount++;
            continue;
          }
          const isVideo = step.scene.visualSource === "ai_video_api";
          setPipelineProgress({
            active: true,
            done: doneCount,
            total: queue.length,
            label: `Scene ${pad}/${createdScenes.length} · Generating AI ${isVideo ? "video" : "image"}${primaryRefFile ? " (Primary Ref locked)" : ""}…`,
            errors: [...stepErrors],
          });
          setVisualLoading((p) => ({ ...p, [step.scene.scene]: true }));
          try {
            const promptToUse = isVideo
              ? step.scene.videoPrompt.trim() ||
                step.scene.imagePrompt.trim() ||
                step.scene.title
              : step.scene.imagePrompt.trim() ||
                step.scene.videoPrompt.trim() ||
                step.scene.title;
            const targetSceneDur = Math.min(
              10,
              Math.max(3, Math.round(step.scene.durationSec || 5))
            );
            const gRes = await fetch("/api/generate-visual", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                folder: activeFolder,
                scene: step.scene.scene,
                mode: isVideo ? "video" : "image",
                prompt: promptToUse,
                title: step.scene.title,
                model: aiImageModel,
                durationSec: targetSceneDur,
                skipIfExists: !overwriteExistingVisuals,
                skipModels: Array.from(sessionBlockedModels),
              }),
            });
            const gData = await gRes.json();
            if (Array.isArray(gData.rateLimitedModels)) {
              for (const m of gData.rateLimitedModels as string[]) {
                sessionBlockedModels.add(m);
              }
            }
            if (!gRes.ok) {
              if (gData.logUrl) {
                lastLogUrl = String(gData.logUrl);
                lastLogFile = gData.logFile ? String(gData.logFile) : null;
              }
              stepErrors.push(`Scene ${pad} visual: ${gData.error || "Failed"}`);
              // Stop hitting AI visual API repeatedly on auth/tier/all-rate-limited errors
              if (
                gRes.status === 401 ||
                gRes.status === 403 ||
                gRes.status === 404 ||
                gRes.status === 429 ||
                gRes.status === 409
              ) {
                visualFatal = true;
                stepErrors.push(
                  "Paused remaining AI visuals (all configured visual models rate-limited, blocked by Consistency Guard, or unavailable; audio continues)."
                );
              }
            } else {
              setSceneClipFiles((p) => ({ ...p, [step.scene.scene]: gData.fileName }));
              setVisualBust(Date.now());
              if (gData.fallbackNotice && !fallbackNotes.includes(gData.fallbackNotice)) {
                fallbackNotes.push(gData.fallbackNotice);
              }
            }
          } catch (err) {
            stepErrors.push(
              `Scene ${pad} visual: ${describeClientError(err, "/api/generate-visual")}`
            );
          } finally {
            setVisualLoading((p) => ({ ...p, [step.scene.scene]: false }));
          }
        }

        doneCount++;
      }

      setPipelineProgress({
        active: false,
        done: doneCount,
        total: queue.length,
        label: pipelineAbortRef.current
          ? `Stopped at ${doneCount}/${queue.length} tasks.`
          : `All done (${doneCount}/${queue.length} tasks completed).`,
        errors: stepErrors,
      });

      if (stepErrors.length > 0) {
        if (lastLogUrl) {
          setErrorLogUrl(lastLogUrl);
          setErrorLogFile(lastLogFile);
        }
        setError(
          `Storyboard saved (${createdScenes.length} scenes), with ${stepErrors.length} warning(s): ${stepErrors[0]}`
        );
      } else {
        const fbNote = fallbackNotes.length > 0 ? ` (${fallbackNotes.join(" · ")})` : "";
        setNotice(
          `Ready! Generated storyboard + ${doneCount} audio/visual asset(s) for content/${activeFolder}/${fbNote}. Click Next: Step 3 · Studio & Render → (${createdScenes.length}/${createdScenes.length} selected).`
        );
      }
    } catch (err) {
      setError(describeClientError(err, "/api/storyboard"));
    } finally {
      setGenerating(false);
    }
  };

  const handleSaveScenes = async () => {
    setSaving(true);
    setError(null);
    setErrorLogUrl(null);
    setErrorLogFile(null);
    setNotice(null);
    try {
      const res = await fetch("/api/storyboard", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ folder, scenes, masterPlan }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Save failed (HTTP ${res.status})`);
      setBudget(data.budget);
      setHasUnsavedChanges(false);
      saveActiveFolder(folder);
      setNotice(`Updated content/${folder}/captions.csv & scenes.json.`);
    } catch (err) {
      setError(describeClientError(err, "/api/storyboard"));
    } finally {
      setSaving(false);
    }
  };

  const handleGenerateVoice = async (scene: StoryboardScene) => {
    setVoiceLoading((p) => ({ ...p, [scene.scene]: true }));
    setError(null);
    setErrorLogUrl(null);
    setErrorLogFile(null);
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
      if (!res.ok) throw new Error(data.error || `TTS failed (HTTP ${res.status})`);
      setVoiceStatus((p) => ({
        ...p,
        [scene.scene]: `${data.voiceFile} (${data.durationSec?.toFixed(1) ?? "?"}s · ${data.sizeMB} MB${
          data.fallbackFrom ? ` · fallback: ${data.voiceId}` : ""
        })`,
      }));
      setSceneVoiceFiles((p) => ({ ...p, [scene.scene]: data.voiceFile }));
      setAudioBust(Date.now());
      setNotice(`Generated ${data.voiceFile} for Scene ${String(scene.scene).padStart(2, "0")}.`);
    } catch (err) {
      setError(describeClientError(err, "/api/generate-voice"));
    } finally {
      setVoiceLoading((p) => ({ ...p, [scene.scene]: false }));
    }
  };

  const handleRemoveSceneAudio = async (sceneNum: number) => {
    setVoiceLoading((p) => ({ ...p, [sceneNum]: true }));
    setError(null);
    try {
      const res = await fetch(
        `/api/scene-media?folder=${encodeURIComponent(folder)}&scene=${sceneNum}&kind=voice`,
        { method: "DELETE" }
      );
      if (!res.ok) throw new Error("Failed to remove audio");
      setSceneVoiceFiles((p) => {
        const next = { ...p };
        delete next[sceneNum];
        return next;
      });
      setVoiceStatus((p) => {
        const next = { ...p };
        delete next[sceneNum];
        return next;
      });
      setNotice(`Removed audio for Scene ${String(sceneNum).padStart(2, "0")}.`);
    } catch (err) {
      setError(describeClientError(err, "/api/scene-media"));
    } finally {
      setVoiceLoading((p) => ({ ...p, [sceneNum]: false }));
    }
  };

  const triggerSceneUpload = (
    sceneNum: number,
    kind: "image" | "video" | "visual" | "voice"
  ) => {
    pendingUploadRef.current = { scene: sceneNum, kind };
    const input = sceneFileInputRef.current;
    if (!input) return;
    if (kind === "image") {
      input.accept = "image/*,.png,.jpg,.jpeg,.webp";
    } else if (kind === "video") {
      input.accept = "video/mp4,video/webm,video/quicktime,video/*,.mp4,.mov,.webm,.mkv,.m4v";
    } else if (kind === "voice") {
      input.accept = "audio/*,.m4a,.mp3,.wav,.aac,.ogg,.flac";
    } else {
      input.accept = "video/*,image/*,.mp4,.mov,.webm,.mkv,.m4v,.png,.jpg,.jpeg,.webp";
    }
    input.value = "";
    input.click();
  };

  const uploadSceneFile = async (
    sceneNum: number,
    kind: "image" | "video" | "visual" | "voice",
    file: File
  ) => {
    setError(null);
    setNotice(null);

    if (kind === "video") {
      const lowerName = file.name.toLowerCase();
      const validVideoExt = /\.(mp4|mov|webm|mkv|m4v)$/.test(lowerName);
      if (!file.type.startsWith("video/") && !validVideoExt) {
        setError(
          `Unsupported video format for "${file.name}". Please upload a video file (.mp4, .mov, .webm, .mkv, or .m4v).`
        );
        return;
      }
    }

    if (kind === "voice") {
      setVoiceLoading((p) => ({ ...p, [sceneNum]: true }));
    } else {
      setVisualLoading((p) => ({ ...p, [sceneNum]: true }));
    }

    try {
      const fd = new FormData();
      fd.append("folder", folder);
      fd.append("scene", String(sceneNum));
      fd.append("kind", kind);
      fd.append("file", file);

      const res = await fetch("/api/scene-media", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed");

      if (kind === "voice") {
        setSceneVoiceFiles((p) => ({ ...p, [sceneNum]: data.fileName }));
        setVoiceStatus((p) => ({
          ...p,
          [sceneNum]: `${data.fileName} (${data.sizeMB} MB)`,
        }));
        setAudioBust(Date.now());
      } else {
        setSceneClipFiles((p) => ({ ...p, [sceneNum]: data.fileName }));
        setVisualBust(Date.now());
      }
      setNotice(
        `Saved ${data.fileName} (${data.sizeMB} MB) for Scene ${String(sceneNum).padStart(2, "0")}.`
      );
    } catch (err) {
      setError(describeClientError(err, "/api/scene-media"));
    } finally {
      if (kind === "voice") {
        setVoiceLoading((p) => ({ ...p, [sceneNum]: false }));
      } else {
        setVisualLoading((p) => ({ ...p, [sceneNum]: false }));
      }
      if (sceneFileInputRef.current) sceneFileInputRef.current.value = "";
    }
  };

  const handleSceneFilePicked = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    const target = pendingUploadRef.current;
    pendingUploadRef.current = null;
    if (!file || !target) return;
    await uploadSceneFile(target.scene, target.kind, file);
  };

  const handleRemoveSceneVisual = async (sceneNum: number) => {
    setVisualLoading((p) => ({ ...p, [sceneNum]: true }));
    setError(null);
    try {
      const res = await fetch(
        `/api/scene-media?folder=${encodeURIComponent(folder)}&scene=${sceneNum}&kind=visual`,
        { method: "DELETE" }
      );
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to remove visual");
      setSceneClipFiles((p) => {
        const next = { ...p };
        delete next[sceneNum];
        return next;
      });
      setNotice(`Removed visual for Scene ${String(sceneNum).padStart(2, "0")}.`);
    } catch (err) {
      setError(describeClientError(err, "/api/scene-media"));
    } finally {
      setVisualLoading((p) => ({ ...p, [sceneNum]: false }));
    }
  };

  const handleUploadPrimaryRef = async (file: File) => {
    setRefUploading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append("folder", folder);
      fd.append("scope", "primary");
      fd.append("file", file);
      const res = await fetch("/api/character-ref", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Primary reference upload failed");
      setPrimaryRefFile(data.fileName);
      setPrimaryRefKind(data.kind);
      setRefBust(Date.now());
      setNotice(
        `Locked primary character reference: ${data.fileName} (${data.sizeMB} MB). Every AI scene now inherits it automatically.`
      );
    } catch (err) {
      setError(describeClientError(err, "/api/character-ref"));
    } finally {
      setRefUploading(false);
    }
  };

  const handleRemovePrimaryRef = async () => {
    setRefUploading(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/character-ref?folder=${encodeURIComponent(folder)}&scope=primary`,
        { method: "DELETE" }
      );
      if (!res.ok) throw new Error("Failed to remove primary reference");
      setPrimaryRefFile(null);
      setPrimaryRefKind(null);
      setNotice("Removed primary character reference.");
    } catch (err) {
      setError(describeClientError(err, "/api/character-ref"));
    } finally {
      setRefUploading(false);
    }
  };

  const handleSaveCharacterNote = async () => {
    setSavingNote(true);
    setNoteSaved(false);
    try {
      const res = await fetch("/api/character-ref", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ folder, characterLockNote }),
      });
      if (res.ok) {
        setNoteSaved(true);
        setTimeout(() => setNoteSaved(false), 2000);
      }
    } finally {
      setSavingNote(false);
    }
  };

  const triggerOverrideRefUpload = (sceneNum: number) => {
    pendingOverrideSceneRef.current = sceneNum;
    const input = sceneOverrideInputRef.current;
    if (!input) return;
    input.value = "";
    input.click();
  };

  const handleOverrideRefPicked = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    const sceneNum = pendingOverrideSceneRef.current;
    pendingOverrideSceneRef.current = null;
    if (!file || !sceneNum) return;

    setOverrideLoading((p) => ({ ...p, [sceneNum]: true }));
    setError(null);
    try {
      const fd = new FormData();
      fd.append("folder", folder);
      fd.append("scope", "scene");
      fd.append("scene", String(sceneNum));
      fd.append("file", file);
      const res = await fetch("/api/character-ref", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Override reference upload failed");
      setSceneOverrides((p) => ({
        ...p,
        [sceneNum]: { fileName: data.fileName, kind: data.kind },
      }));
      setRefBust(Date.now());
      setNotice(
        `Set scene-specific override reference (${data.fileName}) for Scene ${String(sceneNum).padStart(2, "0")}.`
      );
    } catch (err) {
      setError(describeClientError(err, "/api/character-ref"));
    } finally {
      setOverrideLoading((p) => ({ ...p, [sceneNum]: false }));
      if (sceneOverrideInputRef.current) sceneOverrideInputRef.current.value = "";
    }
  };

  const handleRemoveOverrideRef = async (sceneNum: number) => {
    setOverrideLoading((p) => ({ ...p, [sceneNum]: true }));
    setError(null);
    try {
      const res = await fetch(
        `/api/character-ref?folder=${encodeURIComponent(folder)}&scope=scene&scene=${sceneNum}`,
        { method: "DELETE" }
      );
      if (!res.ok) throw new Error("Failed to remove override reference");
      setSceneOverrides((p) => {
        const next = { ...p };
        delete next[sceneNum];
        return next;
      });
      setNotice(
        `Scene ${String(sceneNum).padStart(2, "0")} reverted to ${
          primaryRefFile ? "Primary Character Reference" : "no reference"
        }.`
      );
    } catch (err) {
      setError(describeClientError(err, "/api/character-ref"));
    } finally {
      setOverrideLoading((p) => ({ ...p, [sceneNum]: false }));
    }
  };

  const buildAllScenePromptsText = () => {
    const header = masterPlan
      ? [
          `# Master Plan (${masterPlan.totalDurationSec}s | 9:16 Vertical)`,
          masterPlan.formatAndStyle ? `Style: ${masterPlan.formatAndStyle}` : "",
          masterPlan.characterLockDetected
            ? `Character Lock: ${masterPlan.characterLockDetected}`
            : "",
          masterPlan.lightingProgression
            ? `Lighting Arc: ${masterPlan.lightingProgression}`
            : "",
          "",
        ]
          .filter(Boolean)
          .join("\n")
      : "";
    const body = scenes
      .map((s) => {
        const range = s.timeRange ? ` [${s.timeRange}]` : "";
        const cam = s.cameraShot ? ` — ${s.cameraShot}` : "";
        const p =
          s.visualSource === "ai_video_api"
            ? s.videoPrompt || s.imagePrompt || s.title
            : s.imagePrompt || s.videoPrompt || s.title;
        return `Scene ${String(s.scene).padStart(2, "0")}${range}${cam}: ${s.title}\nPrompt: ${p}\nDuration: ${s.durationSec}s`;
      })
      .join("\n\n");
    return `${header}${body}`.trim();
  };

  const handleCopyText = (text: string, label: string) => {
    void navigator.clipboard?.writeText(text);
    setNotice(`Copied ${label} to clipboard — ready to paste into Veo / Kling / Runway / Gemini.`);
  };

  const handleApplyLockToAllScenes = (lockText: string) => {
    const clean = lockText.trim();
    if (!clean) return;
    setCharacterLockNote(clean.slice(0, 180));
    setScenes((prev) =>
      prev.map((s) => ({
        ...s,
        imagePrompt: s.imagePrompt.includes(clean.slice(0, 30))
          ? s.imagePrompt
          : `Character Lock: ${clean}. ${s.imagePrompt}`.trim(),
        videoPrompt: s.videoPrompt.includes(clean.slice(0, 30))
          ? s.videoPrompt
          : `Character Lock: ${clean}. ${s.videoPrompt}`.trim(),
      }))
    );
    setNotice("Stamped Character Lock onto all scene prompts. Click Save CSV & Scenes to persist.");
  };

  const handleGenerateVisual = async (
    scene: StoryboardScene,
    opts?: { skipIfExists?: boolean; allowTextOnlyFallback?: boolean }
  ) => {
    const mode: "image" | "video" =
      scene.visualSource === "ai_video_api" ? "video" : "image";
    const promptToUse =
      mode === "video"
        ? scene.videoPrompt.trim() || scene.imagePrompt.trim() || scene.title
        : scene.imagePrompt.trim() || scene.videoPrompt.trim() || scene.title;

    setVisualLoading((p) => ({ ...p, [scene.scene]: true }));
    setError(null);
    setErrorLogUrl(null);
    setErrorLogFile(null);
    setConsistencyBlock(null);
    try {
      const targetDur = Math.min(
        10,
        Math.max(3, Math.round(scene.durationSec || 5))
      );
      const res = await fetch("/api/generate-visual", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          folder,
          scene: scene.scene,
          mode,
          prompt: promptToUse,
          title: scene.title,
          model: aiImageModel,
          durationSec: targetDur,
          skipIfExists: opts?.skipIfExists ?? false,
          allowTextOnlyFallback: opts?.allowTextOnlyFallback ?? allowTextFallbackRun,
        }),
      });
      const data = await res.json();
      if (res.status === 409 && data.consistencyBlocked) {
        setConsistencyBlock({
          message: data.error,
          refFile: data.refFile || primaryRefFile || "character_ref",
          scene: scene.scene,
          logFile: data.logFile ? String(data.logFile) : undefined,
          logUrl: data.logUrl ? String(data.logUrl) : undefined,
        });
        return { skipped: false, error: true, consistencyBlocked: true };
      }
      if (!res.ok) {
        if (data.logUrl) {
          setErrorLogUrl(String(data.logUrl));
          setErrorLogFile(data.logFile ? String(data.logFile) : null);
        }
        throw new Error(data.error || `AI visual generation failed (HTTP ${res.status})`);
      }
      if (data.skipped) {
        setSceneClipFiles((p) => ({ ...p, [scene.scene]: data.fileName }));
        return { skipped: true };
      }
      setSceneClipFiles((p) => ({ ...p, [scene.scene]: data.fileName }));
      setVisualBust(Date.now());
      setNotice(
        `Generated ${data.fileName} (${data.sizeMB} MB · ${data.model}${
          data.refUsed?.source === "override"
            ? " · Scene Override Ref"
            : data.refUsed?.source === "primary"
            ? " · Primary Ref"
            : ""
        }${data.fallbackNotice ? ` · ${data.fallbackNotice}` : ""}) for Scene ${String(scene.scene).padStart(2, "0")}.`
      );
      return { skipped: false };
    } catch (err) {
      setError(describeClientError(err, "/api/generate-visual"));
      return { skipped: false, error: true };
    } finally {
      setVisualLoading((p) => ({ ...p, [scene.scene]: false }));
    }
  };

  const handleGenerateAllAudioOnly = async () => {
    const targets = scenes.filter((s) => s.audioSource === "free_tts");
    if (targets.length === 0) {
      setNotice("No scenes are set to Free TTS.");
      return;
    }
    setBatchGenerating(true);
    setError(null);
    pipelineAbortRef.current = false;
    setPipelineProgress({
      active: true,
      done: 0,
      total: targets.length,
      label: `Generating free audio for ${targets.length} scene(s)…`,
      errors: [],
    });
    let done = 0;
    for (const s of targets) {
      if (pipelineAbortRef.current) break;
      await handleGenerateVoice(s);
      done++;
      setPipelineProgress({
        active: done < targets.length && !pipelineAbortRef.current,
        done,
        total: targets.length,
        label:
          done < targets.length
            ? `Scene ${String(s.scene).padStart(2, "0")} audio done — continuing…`
            : `All ${done}/${targets.length} free audio tracks ready!`,
        errors: [],
      });
    }
    setBatchGenerating(false);
  };

  const handleGenerateMissingAiVisuals = async (allowTextFallback = false) => {
    const targets = scenes.filter(
      (s) =>
        (s.visualSource === "ai_image_motion" ||
          (ENABLE_AI_VIDEO_GENERATION && s.visualSource === "ai_video_api")) &&
        (overwriteExistingVisuals || !sceneClipFiles[s.scene])
    );
    if (targets.length === 0) {
      setNotice("No missing AI visuals — all AI scenes already have media (0 tokens spent).");
      return;
    }
    setBatchGenerating(true);
    setError(null);
    setConsistencyBlock(null);
    pipelineAbortRef.current = false;
    let generatedCount = 0;
    for (const s of targets) {
      if (pipelineAbortRef.current) break;
      const r = await handleGenerateVisual(s, {
        skipIfExists: !overwriteExistingVisuals,
        allowTextOnlyFallback: allowTextFallback || allowTextFallbackRun,
      });
      if (!r?.skipped && !r?.error) generatedCount++;
      if (r?.error) break;
    }
    setBatchGenerating(false);
    if (generatedCount > 0) {
      setNotice(`Generated ${generatedCount} AI visual(s) and skipped already-ready scenes.`);
    }
  };

  const handleApproveAndGenerateAll = async (allowTextFallback = false) => {
    await handleGenerateAllAudioOnly();
    await handleGenerateMissingAiVisuals(allowTextFallback);
  };

  // Warn before accidentally closing/refreshing with unsaved storyboard edits
  useEffect(() => {
    if (!hasUnsavedChanges) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [hasUnsavedChanges]);

  // Close Preview / Confirm modals with Escape
  useEffect(() => {
    if (!previewMedia && !confirmAction) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setPreviewMedia(null);
        setConfirmAction(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [previewMedia, confirmAction]);

  const updateScene = (idx: number, patch: Partial<StoryboardScene>) => {
    setScenes((prev) =>
      prev.map((s, i) => (i === idx ? { ...s, ...patch } : s))
    );
    setHasUnsavedChanges(true);
  };

  const handleMoveScene = (idx: number, delta: -1 | 1) => {
    const targetIdx = idx + delta;
    if (targetIdx < 0 || targetIdx >= scenes.length) return;
    // Preserve each scene's original `scene` ID so disk clip0#/voice0# files stay matched
    setScenes((prev) => {
      const next = [...prev];
      const [moved] = next.splice(idx, 1);
      next.splice(targetIdx, 0, moved);
      return next;
    });
    setHasUnsavedChanges(true);
  };

  const selectedKeyReady = Boolean(keyStatus[provider]?.configured);
  const inputCls =
    "mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/15";

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <input
        ref={sceneFileInputRef}
        type="file"
        className="hidden"
        onChange={(e) => void handleSceneFilePicked(e)}
      />
      <input
        ref={sceneOverrideInputRef}
        type="file"
        accept="image/*,video/*,.png,.jpg,.jpeg,.webp,.mp4,.mov,.webm,.mkv,.m4v"
        className="hidden"
        onChange={(e) => void handleOverrideRefPicked(e)}
      />
      <AppHeader sectionLabel="Step 2 · Consistent Character Reference, Script & Assets" />

      <main className="mx-auto max-w-[1440px] space-y-4 px-5 py-4">
        {/* TOP Workflow Navigation + New/Load Project + Primary CTA Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/settings"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Step 1
            </Link>

            <button
              type="button"
              onClick={handleNewProject}
              className="inline-flex items-center gap-1.5 rounded-xl border border-indigo-300 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-800 hover:bg-indigo-100"
              title="Start a blank new story (clears old script/reference, keeps LLM/BYOK keys)"
            >
              <Plus className="h-3.5 w-3.5" />
              New Project
            </button>

            <select
              value={existingFolders.includes(folder) ? folder : ""}
              onChange={(e) => handleLoadExistingProject(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-800 outline-none focus:border-rose-500"
              title="Load an existing project folder"
            >
              <option value="">Load existing…</option>
              {existingFolders.map((f) => (
                <option key={f} value={f}>
                  content/{f}
                </option>
              ))}
            </select>

            {budget ? (
              <span
                className={`rounded-full border px-3 py-1 text-[11px] font-medium ${
                  budget.overBudget
                    ? "border-red-200 bg-red-50 text-red-700"
                    : "border-emerald-200 bg-emerald-50 text-emerald-700"
                }`}
              >
                {budget.currentScenes}/{budget.maxScenesAllowed} scenes · ~{budget.estimatedOutputMB} MB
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
              {mode === "ai_prompt" ? "Analyze Ref & Generate Master Plan" : "Parse Script (₹0)"}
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

        {/* 2-Stage Workflow Progress Indicator */}
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-[11px] font-medium text-slate-600 shadow-xs">
          <span className="inline-flex items-center gap-1.5 font-semibold text-indigo-700">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-indigo-600 text-[10px] font-bold text-white">1</span>
            Setup &amp; Primary Ref
          </span>
          <span className="text-slate-300">→</span>
          <span
            className={`inline-flex items-center gap-1.5 ${
              scenes.length > 0 ? "font-semibold text-emerald-700" : "text-slate-500"
            }`}
          >
            <span
              className={`flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-bold ${
                scenes.length > 0 ? "bg-emerald-600 text-white" : "bg-slate-200 text-slate-600"
              }`}
            >
              2
            </span>
            Review Master Plan &amp; Conflicts (₹0 media)
          </span>
          <span className="text-slate-300">→</span>
          <span className="inline-flex items-center gap-1.5 text-slate-500">
            <span className="flex h-5 w-5 items-center justify-center rounded-full bg-slate-200 text-[10px] font-bold text-slate-600">3</span>
            Approve &amp; Generate Assets → Studio
          </span>
        </div>

        {/* Existing Project Folder Conflict Prompt */}
        {folderConflict ? (
          <div className="rounded-xl border border-indigo-300 bg-indigo-50 p-4 text-xs text-indigo-950 shadow-xs space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-indigo-600" />
                <div>
                  <div className="font-bold text-indigo-900">
                    Project Folder &ldquo;{folderConflict.existingFolder}&rdquo; Already Exists
                  </div>
                  <p className="mt-0.5 text-[11px] text-indigo-800">
                    Choose whether to replace the storyboard inside{" "}
                    <code className="font-mono font-semibold">content/{folderConflict.existingFolder}/</code>{" "}
                    (keeps its uploaded Primary Ref &amp; existing media), or create a brand-new folder with an epoch timestamp.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setFolderConflict(null)}
                className="rounded p-1 text-indigo-600 hover:bg-indigo-100"
                title="Cancel"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const existing = folderConflict.existingFolder;
                  setFolderConflict(null);
                  void handleGenerateStoryboard({
                    targetFolder: existing,
                    confirmedOverwrite: true,
                  });
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-amber-700"
              >
                Replace &ldquo;{folderConflict.existingFolder}&rdquo;
              </button>
              <button
                type="button"
                onClick={() => {
                  const nextName = folderConflict.suggestedName;
                  setFolderConflict(null);
                  setFolder(nextName);
                  saveActiveFolder(nextName);
                  // Fresh folder starts clean (keeps script/prompt & LLM keys so user can immediately generate)
                  setScenes([]);
                  setMetadata(null);
                  setMasterPlan(null);
                  setSceneClipFiles({});
                  setSceneVoiceFiles({});
                  setPrimaryRefFile(null);
                  setPrimaryRefKind(null);
                  setSceneOverrides({});
                  void handleGenerateStoryboard({
                    targetFolder: nextName,
                    confirmedOverwrite: true,
                  });
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-indigo-700"
              >
                Create New: &ldquo;{folderConflict.suggestedName}&rdquo;
              </button>
              <button
                type="button"
                onClick={() => setFolderConflict(null)}
                className="rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-100"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : null}

        {/* Character Consistency Guard Alert (prevents silent drift to text-only fallback!) */}
        {consistencyBlock ? (
          <div className="rounded-xl border border-amber-400 bg-amber-50 p-4 text-xs text-amber-950 shadow-xs space-y-2.5">
            <div className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                <Lock className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <div>
                  <div className="font-bold text-amber-900">
                    Character Consistency Guard Paused Text-Only Fallback
                  </div>
                  <p className="mt-0.5 text-[11px] text-amber-900">
                    {consistencyBlock.message}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setConsistencyBlock(null)}
                className="rounded p-1 text-amber-700 hover:bg-amber-100"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => handleCopyText(buildAllScenePromptsText(), "all scene prompts")}
                className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-700"
              >
                <Copy className="h-3.5 w-3.5" />
                Copy All Scene Prompts (Veo / Kling / Gemini Web)
              </button>
              <button
                type="button"
                onClick={() => {
                  setAllowTextFallbackRun(true);
                  setConsistencyBlock(null);
                  void handleGenerateMissingAiVisuals(true);
                }}
                className="rounded-lg border border-amber-500 bg-white px-3 py-1.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
              >
                Allow Text-Only Fallback (Agnes / Pexels)
              </button>
              {consistencyBlock.logUrl ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setLogsModalFile(consistencyBlock.logFile ?? null);
                      setLogsModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-amber-700 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-amber-800"
                    title="Inspect this diagnostic log directly inside StitchStories"
                  >
                    <ScrollText className="h-3.5 w-3.5" />
                    View Log
                  </button>
                  <a
                    href={consistencyBlock.logUrl}
                    download={consistencyBlock.logFile || "visual-guard.log"}
                    className="inline-flex items-center gap-1 rounded-lg border border-amber-400 bg-white px-3 py-1.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100"
                    title={consistencyBlock.logFile || "Download diagnostic log file"}
                  >
                    <FileText className="h-3.5 w-3.5" />
                    Download Log (.log)
                  </a>
                </>
              ) : null}
            </div>
          </div>
        ) : null}

        {/* TOP Feedback Banners (ALWAYS visible without scrolling!) */}
        {error ? (
          <div className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800 shadow-xs">
            <div className="flex min-w-0 flex-1 items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <div className="min-w-0 space-y-1">
                <div className="break-words">{error}</div>
                {errorLogFile ? (
                  <div className="font-mono text-[10px] text-red-600">
                    Log saved: content/{folder}/logs/{errorLogFile}
                  </div>
                ) : null}
              </div>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard?.writeText(error);
                  setCopiedError(true);
                  setTimeout(() => setCopiedError(false), 1800);
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-red-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-800 hover:bg-red-100"
                title="Copy error message"
              >
                <Copy className="h-3 w-3" />
                {copiedError ? "Copied" : "Copy"}
              </button>
              {errorLogUrl ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setLogsModalFile(errorLogFile ?? null);
                      setLogsModalOpen(true);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-red-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-red-800 hover:bg-red-100"
                    title="Open this diagnostic log inside StitchStories"
                  >
                    <ScrollText className="h-3 w-3" />
                    View Log
                  </button>
                  <a
                    href={errorLogUrl}
                    download={errorLogFile || `${folder}-error.log`}
                    className="inline-flex items-center gap-1 rounded-lg bg-red-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-800"
                    title="Download full server diagnostic log"
                  >
                    <Download className="h-3 w-3" />
                    Download Log
                  </a>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    const body = [
                      `StitchStories Client Error Log`,
                      `Timestamp: ${new Date().toISOString()}`,
                      `Project Folder: ${folder}`,
                      `Mode: ${mode}`,
                      `LLM Provider: ${provider} (Gemini model: ${geminiModel})`,
                      `Story Format: ${defaultVisual}`,
                      `Audio Mode: ${defaultAudio}`,
                      `Primary Ref: ${primaryRefFile ?? "none"}`,
                      `Error:`,
                      error,
                      ...(pipelineProgress?.errors?.length
                        ? ["", "Pipeline Step Errors:", ...pipelineProgress.errors]
                        : []),
                    ].join("\n");
                    downloadTextLog(`${folder}-error-${Date.now()}.log`, body);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-red-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-800"
                  title="Save error details as a .log file"
                >
                  <Download className="h-3 w-3" />
                  Save Log
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setError(null);
                  setErrorLogUrl(null);
                  setErrorLogFile(null);
                }}
                className="rounded p-1 text-red-500 hover:bg-red-100 hover:text-red-800"
                title="Dismiss error"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ) : null}

        {notice ? (
          <div className="flex items-center gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-xs font-medium text-emerald-800 shadow-xs">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
            <span>{notice}</span>
          </div>
        ) : null}

        {/* Live One-by-One Pipeline Progress Bar (visible above the fold!) */}
        {pipelineProgress ? (
          <div
            className={`rounded-xl border px-4 py-3 shadow-xs ${
              pipelineProgress.active
                ? "border-indigo-200 bg-indigo-50/70"
                : pipelineProgress.errors.length > 0
                ? "border-amber-200 bg-amber-50/80"
                : "border-emerald-200 bg-emerald-50/80"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2 font-semibold text-slate-900">
                {pipelineProgress.active ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-indigo-600" />
                ) : (
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
                )}
                <span>{pipelineProgress.label}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className="font-mono text-[11px] font-bold text-slate-700">
                  {pipelineProgress.done} / {pipelineProgress.total}
                </span>
                {pipelineProgress.active ? (
                  <button
                    type="button"
                    onClick={() => {
                      pipelineAbortRef.current = true;
                    }}
                    className="rounded-md border border-red-200 bg-white px-2 py-0.5 text-[10px] font-semibold text-red-700 hover:bg-red-50"
                  >
                    Stop
                  </button>
                ) : (
                  <Link
                    href="/"
                    onClick={() => saveActiveFolder(folder)}
                    className="rounded-md bg-slate-900 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-slate-700"
                  >
                    Open Studio ({scenes.length}/{scenes.length}) →
                  </Link>
                )}
              </div>
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/90 border border-slate-200">
              <div
                className="h-full rounded-full bg-gradient-to-r from-indigo-500 via-rose-500 to-emerald-500 transition-all duration-300"
                style={{
                  width: `${
                    pipelineProgress.total > 0
                      ? Math.max(4, Math.round((pipelineProgress.done / pipelineProgress.total) * 100))
                      : 0
                  }%`,
                }}
              />
            </div>
            {pipelineProgress.errors.length > 0 ? (
              <ul className="mt-2 space-y-0.5 text-[11px] text-amber-900">
                {pipelineProgress.errors.slice(0, 4).map((msg, i) => (
                  <li key={i}>• {msg}</li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}

        {/* Mismatch Warning: Primary Character Reference uploaded while Visual Mode is still Manual Upload */}
        {primaryRefFile &&
        (defaultVisual === "upload_video" || defaultVisual === "upload_image_motion") ? (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 shadow-xs">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <span>
                <strong>Primary Reference ({primaryRefFile}) is locked</strong>, but your Story Format is set to <strong>Manual Upload</strong> — clicking Generate will skip AI visuals. Switch to an AI format to generate scenes from your reference:
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setDefaultVisual("ai_image_motion");
                  setScenes((prev) =>
                    prev.map((s) => ({ ...s, visualSource: "ai_image_motion" }))
                  );
                }}
                className="rounded-lg bg-indigo-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-indigo-700"
              >
                Switch to Picture + Audio (AI)
              </button>
              <button
                type="button"
                onClick={() => {
                  setDefaultVisual("ai_video_api");
                  setScenes((prev) =>
                    prev.map((s) => ({ ...s, visualSource: "ai_video_api" }))
                  );
                }}
                className="rounded-lg bg-rose-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-rose-700"
              >
                Switch to Video + Audio (AI)
              </button>
            </div>
          </div>
        ) : null}

        {/* ABOVE THE FOLD 2-Column Setup Grid */}
        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
          {/* Left: Story Format, Mode, Project Inputs, Script/Prompt, Consent */}
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs space-y-3.5">
            {/* Explicit Story Format Choice (Picture+Audio vs Video+Audio+Picture vs Upload) */}
            <div className="space-y-1.5">
              <span className="text-[11px] font-bold uppercase tracking-wide text-slate-500">
                Story Format
              </span>
              <div className="grid gap-2 sm:grid-cols-3">
                {[
                  {
                    id: "ai_image_motion" as VisualSourceMode,
                    title: "Picture + Audio Story",
                    sub: "AI images + Ken Burns motion (low token)",
                    active: defaultVisual === "ai_image_motion",
                  },
                  {
                    id: "ai_video_api" as VisualSourceMode,
                    title: "Video + Audio + Picture",
                    sub: ENABLE_AI_VIDEO_GENERATION
                      ? "AI video clips per scene (mixable)"
                      : "Shot prompt + manual Upload Video",
                    active: defaultVisual === "ai_video_api",
                  },
                  {
                    id: "upload_video" as VisualSourceMode,
                    title: "Upload Own Media",
                    sub: "Your clips/photos only (₹0 AI)",
                    active:
                      defaultVisual === "upload_video" ||
                      defaultVisual === "upload_image_motion",
                  },
                ].map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setDefaultVisual(opt.id)}
                    className={`rounded-xl border px-3 py-2 text-left transition ${
                      opt.active
                        ? "border-indigo-500 bg-indigo-50 ring-1 ring-indigo-500/30"
                        : "border-slate-200 bg-slate-50 hover:border-slate-300 hover:bg-white"
                    }`}
                  >
                    <div className="text-xs font-bold text-slate-900">{opt.title}</div>
                    <div className="text-[10px] text-slate-600">{opt.sub}</div>
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200 pt-3">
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

            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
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
                  onChange={(e) => setSceneCount(Math.max(1, Number(e.target.value) || 1))}
                  className={inputCls}
                />
              </label>
              <label className="text-[11px] font-medium text-slate-600">
                Total Duration (s) · ~{Math.max(2, Math.round(targetTotalDurationSec / Math.max(1, sceneCount)))}s/sc
                <input
                  type="number"
                  min="6"
                  max="180"
                  value={targetTotalDurationSec}
                  onChange={(e) =>
                    setTargetTotalDurationSec(Math.max(6, Number(e.target.value) || 20))
                  }
                  className={inputCls}
                />
              </label>
              <label className="text-[11px] font-medium text-slate-600">
                Aspect Ratio
                <select
                  value={aspectRatio}
                  onChange={(e) =>
                    setAspectRatio(e.target.value as "9:16" | "16:9" | "1:1")
                  }
                  className={inputCls}
                >
                  <option value="9:16">9:16 (Reels / Shorts)</option>
                  <option value="16:9">16:9 (YouTube HD)</option>
                  <option value="1:1">1:1 (Square)</option>
                </select>
              </label>
            </div>

            {mode === "ai_prompt" ? (
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <label className="text-xs font-medium text-slate-700">LLM Provider:</label>
                  <select
                    value={provider}
                    onChange={(e) => setProvider(e.target.value)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-900"
                  >
                    {BUILTIN_LLM_PROVIDERS.map((p) => {
                      const ready = Boolean(keyStatus[p.id]?.configured);
                      const displayLabel =
                        p.id === "gemini" ? `Gemini (${geminiModel})` : p.label;
                      return (
                        <option key={p.id} value={p.id}>
                          {displayLabel} — {ready ? "✓ Key Ready" : "No Key"}
                        </option>
                      );
                    })}
                    {customLlmProviders.map((cp) => {
                      const val = `custom:${cp.id}`;
                      const ready = Boolean(cp.configured);
                      return (
                        <option key={val} value={val}>
                          {cp.label}{cp.model ? ` (${cp.model})` : ""} [Custom] — {ready ? "✓ Key Ready" : "No Key"}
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

            {/* Auto-build audio & visuals toggle (default ON) */}
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50/60 px-3 py-2 text-xs text-slate-800">
              <label className="flex items-start gap-2">
                <input
                  type="checkbox"
                  checked={autoBuildAssets}
                  onChange={(e) => setAutoBuildAssets(e.target.checked)}
                  className="mt-0.5 accent-indigo-600"
                />
                <span>
                  <strong className="text-indigo-900">
                    Skip review &amp; auto-generate media immediately
                  </strong>{" "}
                  <span className="text-slate-600">(off = review Master Plan first to save tokens)</span>
                </span>
              </label>

              {autoBuildAssets &&
              (defaultVisual === "ai_image_motion" || defaultVisual === "ai_video_api") ? (
                <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-700">
                  <input
                    type="checkbox"
                    checked={overwriteExistingVisuals}
                    onChange={(e) => setOverwriteExistingVisuals(e.target.checked)}
                    className="accent-rose-600"
                  />
                  Overwrite existing clips/images
                </label>
              ) : null}
            </div>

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

          {/* Right: Character Reference Lock + Project design.md + Default Sources (above the fold!) */}
          <div className="space-y-4">
            <CharacterRefCard
              folder={folder}
              primaryRefFile={primaryRefFile}
              primaryRefKind={primaryRefKind}
              characterLockNote={characterLockNote}
              onChangeNote={setCharacterLockNote}
              onSaveNote={() => void handleSaveCharacterNote()}
              savingNote={savingNote}
              noteSaved={noteSaved}
              uploading={refUploading}
              onUploadPrimary={(f) => void handleUploadPrimaryRef(f)}
              onRemovePrimary={() => void handleRemovePrimaryRef()}
              mediaBust={refBust}
              aiSceneCount={
                scenes.filter(
                  (s) =>
                    s.visualSource === "ai_image_motion" ||
                    s.visualSource === "ai_video_api"
                ).length
              }
              overrideCount={
                scenes.filter(
                  (s) =>
                    (s.visualSource === "ai_image_motion" ||
                      s.visualSource === "ai_video_api") &&
                    Boolean(sceneOverrides[s.scene])
                ).length
              }
            />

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
                    <option value="ai_video_api">
                      {ENABLE_AI_VIDEO_GENERATION
                        ? "AI Video API"
                        : "Shot Prompt + Upload Video"}
                    </option>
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
                  <div className="flex items-center justify-between gap-2">
                    <span>Default Free Voice (Hindi / English)</span>
                    {scenes.length > 0 ? (
                      <button
                        type="button"
                        onClick={() => {
                          setScenes((prev) =>
                            prev.map((s) => ({ ...s, voiceId: defaultVoiceId }))
                          );
                          setNotice("Applied selected default voice to all scenes.");
                        }}
                        className="text-[10px] font-semibold text-sky-700 hover:underline"
                      >
                        Apply to all scenes
                      </button>
                    ) : null}
                  </div>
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
        </div>

        {/* Master Plan & Character Lock Card (shown when Advanced View ON or conflicts exist!) */}
        {masterPlan &&
        scenes.length > 0 &&
        (advancedView || (masterPlan.conflictsFound?.length ?? 0) > 0) ? (
          <MasterPlanCard
            folder={folder}
            masterPlan={masterPlan}
            scenes={scenes}
            primaryRefFile={primaryRefFile}
            primaryRefKind={primaryRefKind}
            refBust={refBust}
            onUpdateCharacterLock={(next) =>
              setMasterPlan((mp) => (mp ? { ...mp, characterLockDetected: next } : mp))
            }
            onApplyLockToAllScenes={handleApplyLockToAllScenes}
            onCopyUnifiedPrompt={() =>
              handleCopyText(
                masterPlan.unifiedMasterPrompt || buildAllScenePromptsText(),
                "Unified Master Prompt"
              )
            }
            onCopyAllScenePrompts={() =>
              handleCopyText(buildAllScenePromptsText(), `all ${scenes.length} scene prompts`)
            }
          />
        ) : null}

        {/* Interactive Storyboard Editor — Pro 3-Zone Scene Cards */}
        {scenes.length > 0 ? (
          <section className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3.5 shadow-xs">
              <div className="flex flex-wrap items-center gap-2.5">
                <h2 className="text-sm font-bold text-slate-900">
                  Storyboard Editor
                </h2>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                  {scenes.length} scene{scenes.length === 1 ? "" : "s"}
                </span>
                <span className="rounded-full border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                  {scenes.filter((s) => Boolean(sceneClipFiles[s.scene])).length}/{scenes.length} visuals ready
                </span>
                <span className="rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-sky-700">
                  {scenes.filter((s) => Boolean(sceneVoiceFiles[s.scene])).length}/{scenes.length} audio ready
                </span>
              </div>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={batchGenerating}
                  onClick={() => void handleGenerateAllAudioOnly()}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-sky-300 bg-sky-50 px-3 py-1.5 text-xs font-semibold text-sky-800 hover:bg-sky-100 disabled:opacity-50"
                >
                  <Mic className="h-3.5 w-3.5" />
                  Generate Free Audio (₹0)
                </button>
                {scenes.some(
                  (s) =>
                    (s.visualSource === "ai_image_motion" ||
                      (ENABLE_AI_VIDEO_GENERATION &&
                        s.visualSource === "ai_video_api")) &&
                    (overwriteExistingVisuals || !sceneClipFiles[s.scene])
                ) ? (
                  <>
                    <button
                      type="button"
                      disabled={batchGenerating}
                      onClick={() => void handleGenerateMissingAiVisuals()}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-800 hover:bg-indigo-100 disabled:opacity-50"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Generate Missing Visuals
                    </button>
                    <button
                      type="button"
                      disabled={batchGenerating}
                      onClick={() => void handleApproveAndGenerateAll()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-indigo-600 to-rose-600 px-3 py-1.5 text-xs font-semibold text-white shadow-xs hover:from-indigo-700 hover:to-rose-700 disabled:opacity-50"
                    >
                      {batchGenerating ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Sparkles className="h-3.5 w-3.5" />
                      )}
                      Approve &amp; Generate All
                    </button>
                  </>
                ) : null}
                <button
                  type="button"
                    onClick={() => {
                      const nextId =
                        scenes.reduce((max, s) => Math.max(max, s.scene), 0) + 1;
                      setScenes((prev) => [
                        ...prev,
                        {
                          scene: nextId,
                          title: `Scene ${nextId}`,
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
                      ]);
                      setHasUnsavedChanges(true);
                    }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  <Plus className="h-3.5 w-3.5" /> Add Scene
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const allCollapsed =
                      scenes.length > 0 &&
                      scenes.every((s) => Boolean(collapsedScenes[s.scene]));
                    const next: Record<number, boolean> = {};
                    if (!allCollapsed) {
                      for (const s of scenes) next[s.scene] = true;
                    }
                    setCollapsedScenes(next);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  title="Collapse or expand all scene cards"
                >
                  {scenes.length > 0 &&
                  scenes.every((s) => Boolean(collapsedScenes[s.scene])) ? (
                    <>
                      <ChevronDown className="h-3.5 w-3.5" /> Expand All
                    </>
                  ) : (
                    <>
                      <ChevronUp className="h-3.5 w-3.5" /> Collapse All
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setAdvancedView((v) => !v)}
                  className={`inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold transition ${
                    advancedView
                      ? "border-indigo-400 bg-indigo-50 text-indigo-800"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                  }`}
                  title="Toggle internal Master Prompt & JSON Manifest controls"
                >
                  {advancedView ? "Simple View" : "Advanced View"}
                </button>
                <a
                  href={`/api/execution-manifest?folder=${encodeURIComponent(folder)}&download=1`}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                  title="Download FR-5.1 structured JSON execution manifest"
                >
                  Export JSON
                </a>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveScenes()}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
                >
                  {saving ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Save className="h-3.5 w-3.5" />
                  )}
                  Save CSV &amp; Scenes
                </button>
              </div>
            </div>

            <div className="space-y-6">
              {scenes.map((scene, idx) => {
                const clipFile = sceneClipFiles[scene.scene];
                const voiceFile = sceneVoiceFiles[scene.scene];
                const isAiVisual =
                  scene.visualSource === "ai_image_motion" ||
                  scene.visualSource === "ai_video_api";
                const isAiVideo = scene.visualSource === "ai_video_api";
                const isUploadImage = scene.visualSource === "upload_image_motion";
                const promptField = isAiVideo ? "videoPrompt" : "imagePrompt";
                const promptVal = isAiVideo ? scene.videoPrompt : scene.imagePrompt;
                const isVisBusy = Boolean(visualLoading[scene.scene]);
                const isAudioBusy = Boolean(voiceLoading[scene.scene]);
                const clipUrl = clipFile
                  ? `/api/media?folder=${encodeURIComponent(folder)}&file=${encodeURIComponent(clipFile)}&v=${visualBust}`
                  : null;
                const audioUrl = voiceFile
                  ? `/api/media?folder=${encodeURIComponent(folder)}&file=${encodeURIComponent(voiceFile)}&v=${audioBust}`
                  : null;
                const effectiveVoiceId = scene.voiceId || defaultVoiceId;
                const ov = sceneOverrides[scene.scene];
                const isOvBusy = Boolean(overrideLoading[scene.scene]);
                const refFileToShow = ov?.fileName ?? primaryRefFile;
                const refKindToShow = ov?.kind ?? primaryRefKind;
                const refUrl = refFileToShow
                  ? `/api/media?folder=${encodeURIComponent(folder)}&file=${encodeURIComponent(refFileToShow)}&v=${refBust}`
                  : null;
                const isCollapsed = Boolean(collapsedScenes[scene.scene]);
                const isDragOver = dragSceneNum === scene.scene;

                return (
                  <React.Fragment key={scene.scene}>
                    {idx > 0 ? (
                      <div className="flex items-center gap-3 py-1" aria-hidden="true">
                        <div className="h-px flex-1 border-t border-dashed border-slate-300" />
                        <span className="rounded-full border border-slate-300 bg-slate-100 px-3 py-0.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
                          Scene {String(idx + 1).padStart(2, "0")}
                        </span>
                        <div className="h-px flex-1 border-t border-dashed border-slate-300" />
                      </div>
                    ) : null}
                    <article
                      id={`scene-card-${scene.scene}`}
                      className="scroll-mt-36 overflow-hidden rounded-2xl border-2 border-slate-300 border-t-4 border-t-rose-500 bg-white shadow-md ring-1 ring-slate-900/5 transition hover:border-slate-400"
                    >
                    {/* ZONE 1: Clean Header Bar (Scene #, Editable Title, Status Badges, Reorder, Collapse, Delete) */}
                    <div className={`flex flex-wrap items-center justify-between gap-2 ${isCollapsed ? "" : "border-b border-slate-200"} bg-slate-50/90 px-4 py-2.5`}>
                      <div className="flex min-w-0 flex-1 items-center gap-2">
                        <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-rose-600 font-mono text-xs font-bold text-white shadow-xs">
                          {String(idx + 1).padStart(2, "0")}
                        </span>
                        {scene.scene !== idx + 1 ? (
                          <span
                            className="shrink-0 rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 font-mono text-[9px] font-bold text-amber-800"
                            title="Underlying media slot on disk (stays synced when reordered)"
                          >
                            slot #{String(scene.scene).padStart(2, "0")}
                          </span>
                        ) : null}
                        {scene.timeRange ? (
                          <span className="shrink-0 rounded-md border border-slate-200 bg-white px-2 py-0.5 font-mono text-[10px] font-semibold text-slate-600">
                            {scene.timeRange}
                          </span>
                        ) : null}
                        {scene.cameraShot ? (
                          <span className="hidden shrink-0 rounded-md border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-[10px] font-semibold text-indigo-700 sm:inline">
                            {scene.cameraShot}
                          </span>
                        ) : null}
                        <input
                          value={scene.title}
                          onChange={(e) => updateScene(idx, { title: e.target.value })}
                          placeholder="Scene Title"
                          className="min-w-[160px] flex-1 rounded-lg border border-transparent bg-transparent px-2 py-1 text-sm font-bold text-slate-900 outline-none transition hover:border-slate-300 hover:bg-white focus:border-rose-400 focus:bg-white"
                        />
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                            clipFile
                              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                              : "border-amber-200 bg-amber-50 text-amber-700"
                          }`}
                        >
                          {clipFile ? (
                            isImageFileName(clipFile) ? (
                              <ImageIcon className="h-2.5 w-2.5" />
                            ) : (
                              <Video className="h-2.5 w-2.5" />
                            )
                          ) : null}
                          {clipFile ? "Visual ready" : "Visual needed"}
                        </span>

                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold ${
                            voiceFile
                              ? "border-sky-200 bg-sky-50 text-sky-700"
                              : scene.audioSource === "silent"
                              ? "border-slate-200 bg-slate-100 text-slate-500"
                              : scene.audioSource === "keep_clip_audio"
                              ? "border-indigo-200 bg-indigo-50 text-indigo-700"
                              : "border-slate-200 bg-white text-slate-500"
                          }`}
                        >
                          {voiceFile
                            ? "Audio ready"
                            : scene.audioSource === "silent"
                            ? "Silent"
                            : scene.audioSource === "keep_clip_audio"
                            ? "Clip audio"
                            : "Audio needed"}
                        </span>

                        {/* Reorder ↑ ↓ */}
                        <div className="ml-1 flex items-center rounded-lg border border-slate-200 bg-white">
                          <button
                            type="button"
                            disabled={idx === 0}
                            onClick={() => handleMoveScene(idx, -1)}
                            className="rounded-l-lg p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30"
                            title="Move scene up"
                          >
                            <ArrowUp className="h-3.5 w-3.5" />
                          </button>
                          <button
                            type="button"
                            disabled={idx === scenes.length - 1}
                            onClick={() => handleMoveScene(idx, 1)}
                            className="rounded-r-lg border-l border-slate-200 p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30"
                            title="Move scene down"
                          >
                            <ArrowDown className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        {/* Collapse / Expand */}
                        <button
                          type="button"
                          onClick={() =>
                            setCollapsedScenes((p) => ({
                              ...p,
                              [scene.scene]: !p[scene.scene],
                            }))
                          }
                          className="rounded-lg border border-slate-200 bg-white p-1 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                          title={isCollapsed ? "Expand scene" : "Collapse scene"}
                        >
                          {isCollapsed ? (
                            <ChevronDown className="h-3.5 w-3.5" />
                          ) : (
                            <ChevronUp className="h-3.5 w-3.5" />
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={() =>
                            setConfirmAction({
                              title: `Delete Scene ${String(idx + 1).padStart(2, "0")}?`,
                              message: `Remove "${scene.title || `Scene ${idx + 1}`}" from the storyboard? Click Save CSV & Scenes afterward to persist.`,
                              confirmLabel: "Delete Scene",
                              onConfirm: () => {
                                setScenes((prev) => prev.filter((_, i) => i !== idx));
                                setHasUnsavedChanges(true);
                              },
                            })
                          }
                          className="rounded-lg p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600"
                          title="Delete scene"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>

                    {!isCollapsed ? (
                      <>

                    {/* ZONE 2: Per-Scene Layer Toggle Strip */}
                    <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-100 bg-white px-4 py-1.5">
                      <span className="mr-1 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Layers:
                      </span>
                      {(
                        [
                          { key: "titleEnabled", label: "Title" },
                          { key: "captionEnabled", label: "Caption" },
                          { key: "narrationEnabled", label: "Narration" },
                          { key: "audioEnabled", label: "Audio" },
                        ] as const
                      ).map(({ key, label }) => {
                        const on = scene[key] !== false;
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() => updateScene(idx, { [key]: !on })}
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold transition ${
                              on
                                ? "border-emerald-300 bg-emerald-50 text-emerald-800"
                                : "border-slate-200 bg-slate-100 text-slate-400 line-through"
                            }`}
                          >
                            {on ? `✓ ${label}` : label}
                          </button>
                        );
                      })}
                    </div>

                    {/* ZONE 3: Balanced 2-Column Main Workspace (Script | Visual & Video) */}
                    <div className="grid gap-4 p-4 pb-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
                      {/* Section 1: Script & Captions */}
                      <div className="flex flex-col gap-2.5 rounded-xl border-2 border-indigo-200/80 border-l-4 border-l-indigo-500 bg-indigo-50/25 p-3">
                        <div className="flex items-center justify-between border-b border-indigo-100 pb-2">
                          <span className="text-[11px] font-bold uppercase tracking-wide text-indigo-900">
                            Script &amp; Captions
                          </span>
                          <span className="text-[10px] font-medium text-indigo-600/80">
                            On-screen + TTS text
                          </span>
                        </div>

                        {scene.captionEnabled !== false ? (
                          <label className="block">
                            <div className="mb-1 flex items-center justify-between text-[11px]">
                              <span className="font-semibold text-slate-700">
                                On-screen Captions
                              </span>
                              <span className="text-[10px] text-slate-400">
                                Use <code>|</code> to split beats
                              </span>
                            </div>
                            <textarea
                              rows={2}
                              value={scene.captions}
                              onChange={(e) => updateScene(idx, { captions: e.target.value })}
                              placeholder="Line 1|Line 2"
                              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs leading-relaxed text-slate-900 outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/10"
                            />
                          </label>
                        ) : null}

                        {scene.narrationEnabled !== false ? (
                          <label className="block">
                            <div className="mb-1 flex items-center justify-between text-[11px]">
                              <span className="font-semibold text-slate-700">
                                Spoken Narration
                              </span>
                              <span className="text-[10px] text-slate-400">
                                Read by Generate / Regen Voice
                              </span>
                            </div>
                            <textarea
                              rows={2}
                              value={scene.voice_text_hindi}
                              onChange={(e) =>
                                updateScene(idx, { voice_text_hindi: e.target.value })
                              }
                              placeholder="Hindi / English script (falls back to captions if blank)"
                              className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs leading-relaxed text-slate-900 outline-none focus:border-sky-500 focus:ring-2 focus:ring-sky-500/10"
                            />
                          </label>
                        ) : null}

                        {scene.captionEnabled === false && scene.narrationEnabled === false ? (
                          <p className="rounded-lg border border-dashed border-slate-300 bg-white px-3 py-4 text-center text-[11px] text-slate-400">
                            Caption and Narration layers are turned off for this scene.
                          </p>
                        ) : null}
                      </div>

                      {/* Section 2: Visual & Video (supports drag-and-drop video/image upload!) */}
                      <div
                        onDragOver={(e) => {
                          e.preventDefault();
                          if (dragSceneNum !== scene.scene) setDragSceneNum(scene.scene);
                        }}
                        onDragLeave={() => {
                          if (dragSceneNum === scene.scene) setDragSceneNum(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          setDragSceneNum(null);
                          const dropped = e.dataTransfer.files?.[0];
                          if (!dropped) return;
                          const kind = isAiVideo
                            ? "video"
                            : isUploadImage
                            ? "image"
                            : "visual";
                          void uploadSceneFile(scene.scene, kind, dropped);
                        }}
                        className={`flex flex-col gap-2.5 rounded-xl border-2 border-l-4 p-3 transition ${
                          isDragOver
                            ? "border-dashed border-rose-500 border-l-rose-600 bg-rose-100/60"
                            : "border-rose-200/90 border-l-rose-500 bg-rose-50/20"
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-rose-100 pb-2">
                          <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-rose-900">
                            {isUploadImage || scene.visualSource === "ai_image_motion" ? (
                              <ImageIcon className="h-3.5 w-3.5 text-rose-600" />
                            ) : (
                              <Video className="h-3.5 w-3.5 text-rose-600" />
                            )}
                            Visual &amp; Video
                          </span>
                          <select
                            value={scene.visualSource}
                            onChange={(e) =>
                              updateScene(idx, {
                                visualSource: e.target.value as VisualSourceMode,
                              })
                            }
                            className="rounded-lg border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-800 outline-none focus:border-rose-500"
                          >
                            <option value="upload_video">Upload Video</option>
                            <option value="upload_image_motion">Upload Image (Ken Burns)</option>
                            <option value="ai_image_motion">AI Image + Motion (Low Token)</option>
                            <option value="ai_video_api">
                              {ENABLE_AI_VIDEO_GENERATION
                                ? "AI Video (Higher Cost)"
                                : "Shot Prompt + Upload Video"}
                            </option>
                          </select>
                        </div>

                        <div className="flex flex-1 items-start gap-2.5">
                          {clipUrl && clipFile ? (
                            <div className="flex shrink-0 flex-col items-center gap-1">
                              <button
                                type="button"
                                onClick={() =>
                                  setPreviewMedia({
                                    url: clipUrl,
                                    fileName: clipFile,
                                    kind: isImageFileName(clipFile) ? "image" : "video",
                                    title: `Scene ${String(idx + 1).padStart(2, "0")} — ${scene.title}`,
                                  })
                                }
                                className="group relative h-20 w-14 overflow-hidden rounded-lg border border-slate-300 bg-black shadow-xs focus:outline-none focus:ring-2 focus:ring-rose-500"
                                title="Click to preview full clip"
                              >
                                {isImageFileName(clipFile) ? (
                                  <img
                                    src={clipUrl}
                                    alt={scene.title}
                                    className="h-full w-full object-cover transition group-hover:scale-105"
                                  />
                                ) : (
                                  <video
                                    src={clipUrl}
                                    muted
                                    playsInline
                                    className="h-full w-full object-cover transition group-hover:scale-105"
                                  />
                                )}
                                <span className="absolute inset-0 flex items-center justify-center bg-black/25 opacity-0 transition group-hover:opacity-100">
                                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/90 text-slate-900 shadow">
                                    <Play className="h-3 w-3 fill-current" />
                                  </span>
                                </span>
                              </button>
                              <span className="max-w-[60px] truncate font-mono text-[9px] font-semibold text-emerald-700" title={clipFile}>
                                {clipFile}
                              </span>
                            </div>
                          ) : null}

                          <div className="flex min-w-0 flex-1 flex-col gap-2">
                            {!isAiVisual ? (
                              <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-dashed border-slate-300 bg-white px-3 py-3">
                                <div className="text-[11px] text-slate-600">
                                  {clipFile ? (
                                    <span className="font-mono font-semibold text-emerald-700">
                                      Ready: {clipFile}
                                    </span>
                                  ) : isUploadImage ? (
                                    "Add a vertical image (.png, .jpg, .webp)."
                                  ) : (
                                    "Add a scene video (.mp4, .mov, .webm)."
                                  )}
                                </div>
                                <div className="ml-auto flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={isVisBusy}
                                    onClick={() =>
                                      triggerSceneUpload(
                                        scene.scene,
                                        isUploadImage ? "image" : "video"
                                      )
                                    }
                                    className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
                                  >
                                    {isVisBusy ? (
                                      <Loader2 className="h-3 w-3 animate-spin" />
                                    ) : (
                                      <Upload className="h-3 w-3" />
                                    )}
                                    {isVisBusy
                                      ? "Uploading…"
                                      : clipFile
                                      ? isUploadImage
                                        ? "Replace Image"
                                        : "Replace Video"
                                      : isUploadImage
                                      ? "Upload Image"
                                      : "Upload Video"}
                                  </button>
                                  {clipFile ? (
                                    <button
                                      type="button"
                                      disabled={isVisBusy}
                                      onClick={() =>
                                        setConfirmAction({
                                          title: `Remove ${clipFile}?`,
                                          message: `Delete uploaded visual "${clipFile}" from Scene ${String(idx + 1).padStart(2, "0")}?`,
                                          confirmLabel: "Remove Visual",
                                          onConfirm: () =>
                                            void handleRemoveSceneVisual(scene.scene),
                                        })
                                      }
                                      className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                                      title="Remove visual"
                                    >
                                      <X className="h-3 w-3" />
                                    </button>
                                  ) : null}
                                </div>
                              </div>
                            ) : (
                              <>
                                {/* Compact Reference Pill Strip */}
                                <div className="flex flex-wrap items-center justify-between gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1">
                                  <div className="flex items-center gap-1.5">
                                    {refUrl ? (
                                      <div className="h-5 w-4 shrink-0 overflow-hidden rounded border border-slate-300 bg-slate-900">
                                        {refKindToShow === "video" ? (
                                          <video
                                            src={refUrl}
                                            muted
                                            playsInline
                                            className="h-full w-full object-cover"
                                          />
                                        ) : (
                                          <img
                                            src={refUrl}
                                            alt="Active ref"
                                            className="h-full w-full object-cover"
                                          />
                                        )}
                                      </div>
                                    ) : null}
                                    {ov ? (
                                      <span className="inline-flex items-center gap-1 text-[10px] font-bold text-amber-800">
                                        <UserCheck className="h-2.5 w-2.5" />
                                        Override Ref
                                      </span>
                                    ) : primaryRefFile ? (
                                      <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-indigo-700">
                                        <Lock className="h-2.5 w-2.5" />
                                        Primary Ref
                                      </span>
                                    ) : (
                                      <span className="text-[10px] text-slate-400">
                                        No ref attached
                                      </span>
                                    )}
                                  </div>
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      disabled={isOvBusy}
                                      onClick={() => triggerOverrideRefUpload(scene.scene)}
                                      className="rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-100"
                                    >
                                      {isOvBusy ? "…" : ov ? "Replace" : "Override"}
                                    </button>
                                    {ov ? (
                                      <button
                                        type="button"
                                        disabled={isOvBusy}
                                        onClick={() => void handleRemoveOverrideRef(scene.scene)}
                                        className="rounded border border-slate-200 px-1.5 py-0.5 text-[10px] text-slate-500 hover:bg-slate-100"
                                        title="Revert to Primary Ref"
                                      >
                                        Revert
                                      </button>
                                    ) : null}
                                  </div>
                                </div>

                                <div className="flex items-start gap-1.5">
                                  <textarea
                                    rows={3}
                                    value={promptVal}
                                    maxLength={1200}
                                    onChange={(e) =>
                                      updateScene(idx, { [promptField]: e.target.value })
                                    }
                                    placeholder={`Expanded prompt for 9:16 ${isAiVideo ? "video" : "image"}…`}
                                    className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] leading-relaxed text-slate-900 outline-none focus:border-indigo-500"
                                  />
                                  <button
                                    type="button"
                                    onClick={() =>
                                      handleCopyText(
                                        promptVal || scene.title,
                                        `Scene ${String(scene.scene).padStart(2, "0")} prompt`
                                      )
                                    }
                                    className="shrink-0 rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
                                    title="Copy this scene's shot prompt"
                                  >
                                    <Copy className="h-3.5 w-3.5" />
                                  </button>
                                </div>

                                <div className="mt-auto flex flex-wrap items-center justify-end gap-2 pt-0.5">
                                  {!isAiVideo ? (
                                    <select
                                      value={aiImageModel}
                                      onChange={(e) => setAiImageModel(e.target.value)}
                                      className="mr-auto rounded-md border border-slate-300 bg-white px-2 py-1 text-[10px] text-slate-700"
                                    >
                                      {AI_IMAGE_MODELS.map((m) => (
                                        <option key={m.id} value={m.id}>
                                          {m.label}
                                        </option>
                                      ))}
                                    </select>
                                  ) : null}

                                  <div className="ml-auto flex items-center gap-1.5">
                                    <button
                                      type="button"
                                      disabled={isVisBusy}
                                      onClick={() =>
                                        triggerSceneUpload(
                                          scene.scene,
                                          isAiVideo ? "video" : "visual"
                                        )
                                      }
                                      className={
                                        isAiVideo && !ENABLE_AI_VIDEO_GENERATION
                                          ? "inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-[11px] font-semibold text-white shadow-xs hover:bg-emerald-700 disabled:opacity-50"
                                          : "inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2.5 py-1 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
                                      }
                                      title={
                                        isAiVideo
                                          ? "Upload a local video file (.mp4, .mov, .webm)"
                                          : "Upload own image/video instead (0 tokens)"
                                      }
                                    >
                                      {isVisBusy ? (
                                        <Loader2 className="h-3 w-3 animate-spin" />
                                      ) : (
                                        <Upload className="h-3 w-3" />
                                      )}
                                      {isVisBusy
                                        ? "Uploading…"
                                        : isAiVideo
                                        ? clipFile
                                          ? "Replace Video"
                                          : "Upload Video"
                                        : "Upload"}
                                    </button>
                                    {!isAiVideo || ENABLE_AI_VIDEO_GENERATION ? (
                                      <button
                                        type="button"
                                        disabled={isVisBusy}
                                        onClick={() => void handleGenerateVisual(scene)}
                                        className="inline-flex items-center gap-1 rounded-md bg-gradient-to-r from-indigo-600 to-rose-600 px-2.5 py-1 text-[10px] font-semibold text-white hover:from-indigo-700 hover:to-rose-700 disabled:opacity-50"
                                      >
                                        {isVisBusy ? (
                                          <Loader2 className="h-3 w-3 animate-spin" />
                                        ) : (
                                          <Sparkles className="h-3 w-3" />
                                        )}
                                        {clipFile
                                          ? isAiVideo
                                            ? "Regen AI Video"
                                            : "Regen AI Image"
                                          : isAiVideo
                                          ? "Generate AI Video"
                                          : "Generate AI Image"}
                                      </button>
                                    ) : null}
                                    {clipFile ? (
                                      <button
                                        type="button"
                                        disabled={isVisBusy}
                                        onClick={() =>
                                          setConfirmAction({
                                            title: `Remove ${clipFile}?`,
                                            message: `Delete visual "${clipFile}" from Scene ${String(idx + 1).padStart(2, "0")}?`,
                                            confirmLabel: "Remove Visual",
                                            onConfirm: () =>
                                              void handleRemoveSceneVisual(scene.scene),
                                          })
                                        }
                                        className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-400 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
                                        title="Remove visual"
                                      >
                                        <X className="h-3 w-3" />
                                      </button>
                                    ) : null}
                                  </div>
                                </div>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>

                    {/* ZONE 4: Standalone Inset Audio & Music Section */}
                    <div className="mx-4 mb-4 mt-1 space-y-2 rounded-xl border-2 border-sky-200 border-l-4 border-l-sky-500 bg-sky-50/55 px-3.5 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="inline-flex shrink-0 items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-sky-900">
                          <Mic className="h-3.5 w-3.5 text-sky-600" />
                          Audio &amp; Music
                        </span>

                        {scene.audioEnabled !== false ? (
                          <input
                            type="text"
                            value={scene.audioCue ?? ""}
                            onChange={(e) =>
                              updateScene(idx, { audioCue: e.target.value })
                            }
                            placeholder="Music / SFX cue (e.g. soft rainy piano, puddle splash SFX)"
                            className="min-w-[180px] flex-1 rounded-lg border border-sky-200 bg-white px-2.5 py-1 text-[11px] text-slate-900 outline-none focus:border-sky-500"
                          />
                        ) : (
                          <span className="flex-1 text-[10px] italic text-slate-400">
                            Audio layer disabled for this scene
                          </span>
                        )}

                        <select
                          value={scene.audioSource}
                          onChange={(e) =>
                            updateScene(idx, {
                              audioSource: e.target.value as AudioSourceMode,
                            })
                          }
                          className="rounded-lg border border-sky-200 bg-white px-2 py-1 text-[11px] font-medium text-slate-800 outline-none focus:border-sky-500"
                        >
                          <option value="free_tts">Free TTS (edge-tts)</option>
                          <option value="upload_audio">Upload Own Audio</option>
                          <option value="keep_clip_audio">Keep Clip Audio</option>
                          <option value="silent">Silent</option>
                        </select>

                        {scene.audioSource === "free_tts" ? (
                          <>
                            <select
                              value={effectiveVoiceId}
                              onChange={(e) =>
                                updateScene(idx, { voiceId: e.target.value })
                              }
                              className="w-[175px] rounded-lg border border-sky-200 bg-white px-2 py-1 text-[11px] text-slate-800"
                              title="Voice used when clicking Generate / Regen Voice"
                            >
                              {FREE_VOICE_OPTIONS.map((v) => (
                                <option key={v.id} value={v.id}>
                                  {v.label}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={isAudioBusy}
                              onClick={() => triggerSceneUpload(scene.scene, "voice")}
                              className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-sky-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-sky-800 hover:bg-sky-100 disabled:opacity-50"
                              title="Upload your own audio (.m4a/.mp3/.wav) for this scene"
                            >
                              <Upload className="h-3 w-3" />
                              Upload Audio
                            </button>
                            <button
                              type="button"
                              disabled={isAudioBusy}
                              onClick={() => void handleGenerateVoice(scene)}
                              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-sky-700 disabled:opacity-50"
                            >
                              {isAudioBusy ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : (
                                <Mic className="h-3 w-3" />
                              )}
                              {voiceFile ? "Regen (₹0)" : "Generate (₹0)"}
                            </button>
                          </>
                        ) : scene.audioSource === "upload_audio" ? (
                          <button
                            type="button"
                            disabled={isAudioBusy}
                            onClick={() => triggerSceneUpload(scene.scene, "voice")}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-sky-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-sky-800 hover:bg-sky-100 disabled:opacity-50"
                          >
                            {isAudioBusy ? (
                              <Loader2 className="h-3 w-3 animate-spin" />
                            ) : (
                              <Upload className="h-3 w-3" />
                            )}
                            {voiceFile ? "Replace Audio" : "Upload Audio"}
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isAudioBusy}
                            onClick={() => triggerSceneUpload(scene.scene, "voice")}
                            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-sky-200 bg-white px-2.5 py-1 text-[10px] font-semibold text-sky-700 hover:bg-sky-100"
                            title="Upload your own audio (.m4a/.mp3/.wav) for this scene"
                          >
                            <Upload className="h-2.5 w-2.5" />
                            Upload Audio
                          </button>
                        )}
                      </div>

                      {/* Inline Audio Player whenever voice0#.* exists */}
                      {audioUrl && voiceFile ? (
                        <div className="flex items-center gap-2 rounded-lg border border-sky-200 bg-white px-2.5 py-1.5">
                          <audio
                            key={`${voiceFile}-${audioBust}`}
                            src={audioUrl}
                            controls
                            preload="metadata"
                            className="h-8 min-w-0 flex-1"
                          />
                          <span className="hidden font-mono text-[10px] font-medium text-sky-700 sm:inline">
                            {voiceStatus[scene.scene] || voiceFile}
                          </span>
                          <button
                            type="button"
                            disabled={isAudioBusy}
                            onClick={() =>
                              setConfirmAction({
                                title: `Remove ${voiceFile}?`,
                                message: `Delete narration audio "${voiceFile}" from Scene ${String(idx + 1).padStart(2, "0")}?`,
                                confirmLabel: "Remove Audio",
                                onConfirm: () =>
                                  void handleRemoveSceneAudio(scene.scene),
                              })
                            }
                            className="rounded p-1 text-slate-400 hover:bg-red-50 hover:text-red-600"
                            title="Remove audio file"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>
                      ) : scene.audioSource === "keep_clip_audio" || scene.audioSource === "silent" ? (
                        <p className="text-[10px] text-slate-500">
                          {scene.audioSource === "keep_clip_audio"
                            ? "Uses original audio from the uploaded video clip."
                            : "No narration track for this scene."}
                        </p>
                      ) : null}
                    </div>
                      </>
                    ) : null}
                    </article>
                  </React.Fragment>
                );
              })}
            </div>

            {/* Sticky Bottom Quick-Jump & Unsaved Changes Save Bar */}
            {hasUnsavedChanges || scenes.length >= 3 ? (
              <div className="sticky bottom-3 z-20 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-300 bg-white/95 px-4 py-2.5 shadow-lg backdrop-blur">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-[11px] font-semibold text-slate-500">
                    Jump:
                  </span>
                  {scenes.map((s, i) => (
                    <button
                      key={s.scene}
                      type="button"
                      onClick={() =>
                        document
                          .getElementById(`scene-card-${s.scene}`)
                          ?.scrollIntoView({ behavior: "smooth", block: "start" })
                      }
                      className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-bold transition ${
                        sceneClipFiles[s.scene]
                          ? "border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100"
                          : "border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-200"
                      }`}
                      title={`Jump to Scene ${String(i + 1).padStart(2, "0")}: ${s.title}`}
                    >
                      {String(i + 1).padStart(2, "0")}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  {hasUnsavedChanges ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
                      <AlertTriangle className="h-3 w-3" />
                      Unsaved changes
                    </span>
                  ) : (
                    <span className="text-[11px] font-medium text-emerald-700">
                      All saved
                    </span>
                  )}
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSaveScenes()}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white shadow-xs transition disabled:opacity-50 ${
                      hasUnsavedChanges
                        ? "bg-amber-600 ring-2 ring-amber-300 hover:bg-amber-700"
                        : "bg-emerald-600 hover:bg-emerald-700"
                    }`}
                  >
                    {saving ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    Save CSV &amp; Scenes
                  </button>
                </div>
              </div>
            ) : null}

            {metadata ? (
              <div className="space-y-1 rounded-2xl border border-slate-200 bg-white p-4 text-xs text-slate-700 shadow-xs">
                <div className="font-bold text-slate-900">Generated SEO Metadata</div>
                <p><strong>Titles:</strong> {metadata.titles.join(" · ")}</p>
                <p><strong>Hashtags:</strong> {metadata.hashtags.join(" ")}</p>
                <p className="text-slate-500">{metadata.aiDisclosureReminder}</p>
              </div>
            ) : null}
          </section>
        ) : null}
      </main>

      <ProjectLogsModal
        open={logsModalOpen}
        onClose={() => setLogsModalOpen(false)}
        defaultFolder={folder}
        initialFile={logsModalFile}
      />

      {/* Playable Video / Image Preview Modal */}
      {previewMedia ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
          onClick={() => setPreviewMedia(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={previewMedia.title}
            className="w-full max-w-lg overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 bg-slate-50 px-4 py-2.5">
              <div className="min-w-0">
                <div className="truncate text-xs font-bold text-slate-900">
                  {previewMedia.title}
                </div>
                <div className="font-mono text-[10px] text-slate-500">
                  content/{folder}/{previewMedia.fileName}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setPreviewMedia(null)}
                className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900"
                title="Close (Esc)"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="flex max-h-[75vh] items-center justify-center bg-black p-2">
              {previewMedia.kind === "image" ? (
                <img
                  src={previewMedia.url}
                  alt={previewMedia.title}
                  className="max-h-[70vh] w-auto rounded-lg object-contain"
                />
              ) : (
                <video
                  src={previewMedia.url}
                  controls
                  autoPlay
                  playsInline
                  className="max-h-[70vh] w-full rounded-lg bg-black"
                />
              )}
            </div>
          </div>
        </div>
      ) : null}

      {/* Confirmation Modal for Destructive Actions */}
      {confirmAction ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
          onClick={() => setConfirmAction(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={confirmAction.title}
            className="w-full max-w-md space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-red-50 text-red-600">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  {confirmAction.title}
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-slate-600">
                  {confirmAction.message}
                </p>
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const fn = confirmAction.onConfirm;
                  setConfirmAction(null);
                  fn();
                }}
                className="rounded-lg bg-red-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
              >
                {confirmAction.confirmLabel}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
