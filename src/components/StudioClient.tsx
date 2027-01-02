"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Player, type PlayerRef } from "@remotion/player";
import {
  AlertTriangle,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Film,
  FolderPlus,
  Loader2,
  Mic,
  Music,
  Palette,
  Pencil,
  Play,
  RefreshCw,
  ScrollText,
  Shuffle,
  SlidersHorizontal,
  Sparkles,
  Trash2,
  Type,
  Upload,
  Video,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import Link from "next/link";
import {
  CAPTION_STYLE_OPTIONS,
  CAPTION_THEMES,
  DEFAULT_CAPTION_FONT_SCALE,
  DEFAULT_CAPTION_STYLE,
  DEFAULT_FOLDER,
  DEFAULT_MOTION_STYLE,
  DEFAULT_MUSIC_VOLUME,
  DEFAULT_SLOW_MO,
  DEFAULT_STYLE_SEED,
  DEFAULT_TITLE_FONT_SCALE,
  DEFAULT_TITLE_STYLE,
  FREE_VOICE_OPTIONS,
  MAX_FONT_SCALE,
  MIN_FONT_SCALE,
  MOTION_STYLE_OPTIONS,
  TITLE_STYLE_OPTIONS,
  VIDEO_FPS,
  VIDEO_HEIGHT,
  VIDEO_WIDTH,
} from "@/lib/themes";
import type {
  CaptionSourceColumn,
  CaptionStylePreset,
  ClipAudioMode,
  MotionStylePreset,
  QualityPreset,
  RenderStatusInfo,
  SavedStyleConfig,
  StoryboardScene,
  TitleStylePreset,
  VideoProjectManifest,
} from "@/lib/types";
import type { SceneBudgetSummary } from "@/lib/validators";
import type { StyleLibraryState, StylePack } from "@/lib/styleLibrary";
import {
  loadActiveFolder,
  loadStudioState,
  saveStudioState,
} from "@/lib/uiPersistence";
import { CityVideo } from "@/remotion/CityVideo";
import { AppHeader } from "./AppHeader";
import { DesignMdUploader } from "./DesignMdUploader";
import { ProjectLogsModal } from "./ProjectLogsModal";
import { RenderConfirmModal, type StyleChoice } from "./RenderConfirmModal";
import { YouTubePublishTab } from "./YouTubePublishTab";

function formatDuration(sec: number | null | undefined): string {
  if (sec == null || !Number.isFinite(sec)) return "—";
  const m = Math.floor(sec / 60);
  const s = (sec % 60).toFixed(1).padStart(4, "0");
  return m > 0 ? `${m}m ${s}s` : `${sec.toFixed(1)}s`;
}

function formatClock(sec: number): string {
  const safe = Math.max(0, Math.round(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

function clampScale(v: number): number {
  return Number(Math.min(MAX_FONT_SCALE, Math.max(MIN_FONT_SCALE, v)).toFixed(2));
}

const CAPTION_NAMES = ["Editorial", "Neon Pop", "Handwritten", "Glass"];
const TITLE_NAMES = ["Stamp", "Ribbon", "Poster", "Capsule"];
const MOTION_NAMES = [
  "Fade",
  "Slice",
  "Rise",
  "Bounce",
  "Sweep",
  "Drop",
  "Wipe",
  "Curtain",
];

type DeskTab = "styles" | "audio" | "upload" | "youtube";

interface EditableRow {
  scene: number;
  title: string;
  captions: string;
  voiceTextHindi: string;
  clipFile: string | null;
  voiceFile: string | null;
  durationSec: number | null;
  selected: boolean;
}

export function StudioClient() {
  const playerRef = useRef<PlayerRef | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const sceneMediaInputRef = useRef<HTMLInputElement | null>(null);
  const pendingSceneMediaRef = useRef<{
    scene: number;
    kind: "video" | "voice";
  } | null>(null);

  const [deskTab, setDeskTab] = useState<DeskTab>("styles");
  const [folders, setFolders] = useState<string[]>([]);
  const [folder, setFolder] = useState<string>(DEFAULT_FOLDER);
  const [slowMo, setSlowMo] = useState<number>(DEFAULT_SLOW_MO);
  const [musicVolume, setMusicVolume] = useState<number>(DEFAULT_MUSIC_VOLUME);
  const [captionColumn, setCaptionColumn] =
    useState<CaptionSourceColumn>("auto");
  const [captionStyle, setCaptionStyle] = useState<CaptionStylePreset>(
    DEFAULT_CAPTION_STYLE
  );
  const [titleStyle, setTitleStyle] = useState<TitleStylePreset>(
    DEFAULT_TITLE_STYLE
  );
  const [motionStyle, setMotionStyle] = useState<MotionStylePreset>(
    DEFAULT_MOTION_STYLE
  );
  const [titleFontScale, setTitleFontScale] = useState<number>(
    DEFAULT_TITLE_FONT_SCALE
  );
  const [captionFontScale, setCaptionFontScale] = useState<number>(
    DEFAULT_CAPTION_FONT_SCALE
  );
  const [styleSeed, setStyleSeed] = useState<number>(DEFAULT_STYLE_SEED);
  const [clipAudioMode, setClipAudioMode] = useState<ClipAudioMode>("mute");
  const [qualityPreset, setQualityPreset] = useState<QualityPreset>("balanced");
  const [defaultVoiceId, setDefaultVoiceId] = useState<string>(
    FREE_VOICE_OPTIONS[0].id
  );
  const [useDesignMdPalette, setUseDesignMdPalette] = useState<boolean>(false);
  const [hasDesignMdPalette, setHasDesignMdPalette] = useState<boolean>(false);
  const [loadedSnapshotKey, setLoadedSnapshotKey] = useState<string>("");
  const [stylePacks, setStylePacks] = useState<StylePack[]>([]);
  const [styleLibMeta, setStyleLibMeta] = useState<{
    activePackId: string;
    nextRefreshAt: string;
    refreshIntervalDays: number;
    daysLeft: number;
  } | null>(null);
  const [selectedStylePackId, setSelectedStylePackId] = useState<string>("");
  const [hydrated, setHydrated] = useState<boolean>(false);

  // Full-disk rows vs user-ordered/selected sequence
  const [diskRows, setDiskRows] = useState<EditableRow[]>([]);
  const [orderedScenes, setOrderedScenes] = useState<number[]>([]);
  const [deselectedScenes, setDeselectedScenes] = useState<number[]>([]);
  const [editingSceneNum, setEditingSceneNum] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState<{
    title: string;
    captions: string;
    voiceTextHindi: string;
  }>({ title: "", captions: "", voiceTextHindi: "" });
  const [regenLoading, setRegenLoading] = useState<Record<number, boolean>>({});
  const [sceneMediaLoading, setSceneMediaLoading] = useState<
    Record<string, boolean>
  >({});
  const [mediaDirtyVersion, setMediaDirtyVersion] = useState<number>(0);
  const [seqNotice, setSeqNotice] = useState<string | null>(null);

  const [budget, setBudget] = useState<SceneBudgetSummary | null>(null);
  const [savedConfig, setSavedConfig] = useState<SavedStyleConfig | null>(null);
  const [confirmOpen, setConfirmOpen] = useState<boolean>(false);

  const [manifest, setManifest] = useState<VideoProjectManifest | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [uploading, setUploading] = useState<boolean>(false);
  const [uploadNotice, setUploadNotice] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState<boolean>(false);

  const [renderStatus, setRenderStatus] = useState<RenderStatusInfo | null>(null);
  const [renderLogs, setRenderLogs] = useState<string[]>([]);
  const [copiedLogs, setCopiedLogs] = useState<boolean>(false);
  const [copiedError, setCopiedError] = useState<boolean>(false);
  const [logsModalOpen, setLogsModalOpen] = useState<boolean>(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [startingRender, setStartingRender] = useState<boolean>(false);

  const [newFolderOpen, setNewFolderOpen] = useState<boolean>(false);
  const [newFolderName, setNewFolderName] = useState<string>("");

  const isRenderActive =
    startingRender ||
    renderStatus?.status === "queued" ||
    renderStatus?.status === "bundling" ||
    renderStatus?.status === "rendering";

  const activeIncludeScenes = useMemo(() => {
    const base = orderedScenes.length > 0 ? orderedScenes : diskRows.map((r) => r.scene);
    const deselectedSet = new Set(deselectedScenes);
    return base.filter((n) => !deselectedSet.has(n));
  }, [orderedScenes, diskRows, deselectedScenes]);

  const fetchFolders = useCallback(async () => {
    const res = await fetch("/api/folders", { cache: "no-store" });
    if (!res.ok) return [] as string[];
    const data = (await res.json()) as { folders: string[] };
    setFolders(data.folders ?? []);
    return data.folders ?? [];
  }, []);

  const fetchStyleLibrary = useCallback(async () => {
    try {
      const res = await fetch("/api/style-library", { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as {
        state: StyleLibraryState;
        activePack: StylePack;
      };
      setStylePacks(data.state?.packs ?? []);
      if (data.state) {
        const msLeft = Date.parse(data.state.nextRefreshAt) - Date.now();
        setStyleLibMeta({
          activePackId: data.state.activePackId,
          nextRefreshAt: data.state.nextRefreshAt,
          refreshIntervalDays: data.state.refreshIntervalDays,
          daysLeft: Math.max(0, Math.ceil(msLeft / (1000 * 60 * 60 * 24))),
        });
      }
    } catch {
      // ignore
    }
  }, []);

  const fetchSavedStyleConfig = useCallback(async (targetFolder: string) => {
    try {
      const res = await fetch(
        `/api/style-config?folder=${encodeURIComponent(targetFolder)}`,
        { cache: "no-store" }
      );
      if (!res.ok) return null;
      const data = (await res.json()) as { config: SavedStyleConfig | null };
      setSavedConfig(data.config ?? null);
      return data.config ?? null;
    } catch {
      return null;
    }
  }, []);

  const fetchRenderStatus = useCallback(
    async (targetFolder?: string) => {
      const f = targetFolder ?? folder;
      try {
        const res = await fetch(
          `/api/render/status?folder=${encodeURIComponent(f)}`,
          { cache: "no-store" }
        );
        if (!res.ok) return null;
        const data = (await res.json()) as RenderStatusInfo;
        setRenderStatus(data);
        return data;
      } catch {
        return null;
      }
    },
    [folder]
  );

  const effectiveStylePackId = useDesignMdPalette
    ? "design-md-custom"
    : selectedStylePackId || undefined;

  const currentSnapshotKey = useMemo(
    () =>
      JSON.stringify({
        folder,
        slowMo,
        musicVolume,
        captionColumn,
        captionStyle,
        titleStyle,
        motionStyle,
        titleFontScale,
        captionFontScale,
        styleSeed,
        clipAudioMode,
        qualityPreset,
        effectiveStylePackId: effectiveStylePackId ?? "",
        orderedScenes,
        deselectedScenes,
        mediaDirtyVersion,
      }),
    [
      folder,
      slowMo,
      musicVolume,
      captionColumn,
      captionStyle,
      titleStyle,
      motionStyle,
      titleFontScale,
      captionFontScale,
      styleSeed,
      clipAudioMode,
      qualityPreset,
      effectiveStylePackId,
      orderedScenes,
      deselectedScenes,
      mediaDirtyVersion,
    ]
  );

  const hasPendingChanges = Boolean(
    loadedSnapshotKey && loadedSnapshotKey !== currentSnapshotKey
  );

  // Load full disk manifest first (to know allRows), then apply includeScenes filter
  const fetchManifest = useCallback(
    async (opts?: { resetSequence?: boolean; overrideInclude?: number[] }) => {
      setLoading(true);
      setError(null);
      try {
        const baseParams = new URLSearchParams({
          folder,
          slowMo: String(slowMo),
          musicVolume: String(musicVolume),
          captionColumn,
          captionStyle,
          titleStyle,
          motionStyle,
          titleFontScale: String(titleFontScale),
          captionFontScale: String(captionFontScale),
          styleSeed: String(styleSeed),
          clipAudioMode,
          qualityPreset,
          ...(effectiveStylePackId ? { stylePackId: effectiveStylePackId } : {}),
        });

        // Always fetch full sequence to populate diskRows accurately
        const fullRes = await fetch(`/api/project?${baseParams.toString()}`, {
          cache: "no-store",
        });
        const fullData = await fullRes.json();
        if (!fullRes.ok) {
          throw new Error(fullData.error || "Failed to load project");
        }
        const fullManifest = fullData as VideoProjectManifest & {
          budget?: SceneBudgetSummary;
        };

        const rows: EditableRow[] = fullManifest.allRows.map((r) => ({
          scene: r.scene,
          title: r.title,
          captions: r.captions,
          voiceTextHindi: r.voiceTextHindi,
          clipFile: r.clipFile,
          voiceFile: r.voiceFile,
          durationSec: r.durationSec,
          selected: true,
        }));
        setDiskRows(rows);

        let effectiveInclude: number[] | undefined = opts?.overrideInclude;
        if (opts?.resetSequence) {
          setOrderedScenes(rows.map((r) => r.scene));
          setDeselectedScenes([]);
          effectiveInclude = undefined;
        } else if (!effectiveInclude) {
          const validSet = new Set(rows.map((r) => r.scene));
          const mergedOrder =
            orderedScenes.length > 0
              ? [
                  ...orderedScenes.filter((n) => validSet.has(n)),
                  ...rows.map((r) => r.scene).filter((n) => !orderedScenes.includes(n)),
                ]
              : rows.map((r) => r.scene);
          const deselectedSet = new Set(deselectedScenes);
          const filtered = mergedOrder.filter((n) => !deselectedSet.has(n));
          if (
            orderedScenes.length === 0 ||
            mergedOrder.some((n, i) => n !== orderedScenes[i])
          ) {
            setOrderedScenes(mergedOrder);
          }
          effectiveInclude = filtered;
        }

        const isFullDefaultOrder =
          !effectiveInclude ||
          (effectiveInclude.length === rows.length &&
            effectiveInclude.every((n, i) => n === rows[i]?.scene));

        const bustMediaUrls = (m: VideoProjectManifest): VideoProjectManifest => {
          const ts = Date.now();
          const addTs = (url: string | null) =>
            url ? `${url}${url.includes("?") ? "&" : "?"}v=${ts}` : null;
          return {
            ...m,
            musicUrl: addTs(m.musicUrl),
            scenes: m.scenes.map((s) => ({
              ...s,
              clipUrl: addTs(s.clipUrl),
              voiceUrl: addTs(s.voiceUrl),
            })),
          };
        };

        if (isFullDefaultOrder) {
          setManifest(bustMediaUrls(fullManifest));
          if (fullManifest.budget) setBudget(fullManifest.budget);
        } else if (effectiveInclude && effectiveInclude.length === 0) {
          setManifest({
            ...fullManifest,
            scenes: [],
            totalDurationSec: 0,
            totalFrames: 30,
          });
          if (fullManifest.budget) {
            setBudget({ ...fullManifest.budget, currentScenes: 0, estimatedOutputMB: 0, overBudget: false });
          }
        } else if (effectiveInclude && effectiveInclude.length > 0) {
          baseParams.set("includeScenes", effectiveInclude.join(","));
          const subRes = await fetch(`/api/project?${baseParams.toString()}`, {
            cache: "no-store",
          });
          const subData = await subRes.json();
          if (subRes.ok) {
            setManifest(bustMediaUrls(subData as VideoProjectManifest));
            if (subData.budget) setBudget(subData.budget as SceneBudgetSummary);
          }
        }
        const snapOrder = opts?.resetSequence
          ? rows.map((r) => r.scene)
          : orderedScenes.length > 0
          ? orderedScenes
          : rows.map((r) => r.scene);
        const snapDeselected = opts?.resetSequence ? [] : deselectedScenes;
        setLoadedSnapshotKey(
          JSON.stringify({
            folder,
            slowMo,
            musicVolume,
            captionColumn,
            captionStyle,
            titleStyle,
            motionStyle,
            titleFontScale,
            captionFontScale,
            styleSeed,
            clipAudioMode,
            qualityPreset,
            effectiveStylePackId: effectiveStylePackId ?? "",
            orderedScenes: snapOrder,
            deselectedScenes: snapDeselected,
            mediaDirtyVersion,
          })
        );
      } catch (err) {
        setManifest(null);
        setError(err instanceof Error ? err.message : "Failed to load project");
      } finally {
        setLoading(false);
      }
    },
    [
      folder,
      slowMo,
      musicVolume,
      captionColumn,
      captionStyle,
      titleStyle,
      motionStyle,
      titleFontScale,
      captionFontScale,
      styleSeed,
      clipAudioMode,
      qualityPreset,
      effectiveStylePackId,
      orderedScenes,
      deselectedScenes,
    ]
  );

  // Hydrate persisted state on mount
  useEffect(() => {
    void (async () => {
      const [list] = await Promise.all([fetchFolders(), fetchStyleLibrary()]);
      const saved = loadStudioState();
      const sharedFolder = loadActiveFolder();

      if (saved) {
        if (typeof saved.slowMo === "number") setSlowMo(saved.slowMo);
        if (typeof saved.musicVolume === "number") setMusicVolume(saved.musicVolume);
        if (saved.captionColumn) setCaptionColumn(saved.captionColumn);
        if (saved.captionStyle) setCaptionStyle(saved.captionStyle);
        if (saved.titleStyle) setTitleStyle(saved.titleStyle);
        if (saved.motionStyle) setMotionStyle(saved.motionStyle);
        if (typeof saved.titleFontScale === "number")
          setTitleFontScale(clampScale(saved.titleFontScale));
        if (typeof saved.captionFontScale === "number")
          setCaptionFontScale(clampScale(saved.captionFontScale));
        if (typeof saved.styleSeed === "number") setStyleSeed(saved.styleSeed);
        if (saved.clipAudioMode) setClipAudioMode(saved.clipAudioMode);
        if (saved.qualityPreset) setQualityPreset(saved.qualityPreset);
        if (typeof saved.useDesignMdPalette === "boolean")
          setUseDesignMdPalette(saved.useDesignMdPalette);
        if (typeof saved.selectedStylePackId === "string")
          setSelectedStylePackId(saved.selectedStylePackId);
      }

      const preferredFolder = sharedFolder || saved?.folder;
      const initial =
        preferredFolder && list.includes(preferredFolder)
          ? preferredFolder
          : list.includes(DEFAULT_FOLDER)
          ? DEFAULT_FOLDER
          : list[0] ?? DEFAULT_FOLDER;
      setFolder(initial);
      setHydrated(true);
    })();
  }, [fetchFolders, fetchStyleLibrary]);

  useEffect(() => {
    if (!hydrated) return;
    saveStudioState({
      folder,
      slowMo,
      musicVolume,
      captionColumn,
      captionStyle,
      titleStyle,
      motionStyle,
      titleFontScale,
      captionFontScale,
      styleSeed,
      clipAudioMode,
      qualityPreset,
      previewSceneIdx: 0,
      useDesignMdPalette,
      selectedStylePackId,
    });
  }, [
    hydrated,
    folder,
    slowMo,
    musicVolume,
    captionColumn,
    captionStyle,
    titleStyle,
    motionStyle,
    titleFontScale,
    captionFontScale,
    styleSeed,
    clipAudioMode,
    qualityPreset,
    useDesignMdPalette,
    selectedStylePackId,
  ]);

  // Only load automatically on initial mount or when switching project folder
  // All other tweaks require clicking the highlighted Reload button manually!
  const prevFolderRef = useRef<string | null>(null);
  useEffect(() => {
    if (!hydrated) return;
    if (prevFolderRef.current === folder) return;
    prevFolderRef.current = folder;
    setOrderedScenes([]);
    setDeselectedScenes([]);
    setEditingSceneNum(null);
    void fetchSavedStyleConfig(folder);
    void fetchRenderStatus(folder);
    void fetchManifest({ resetSequence: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, folder]);

  // Only poll render status while a render is actively running (zero idle polling!)
  useEffect(() => {
    if (!isRenderActive) return;
    const interval = setInterval(() => {
      setNowMs(Date.now());
      void fetchRenderStatus(folder);
    }, 1500);
    return () => clearInterval(interval);
  }, [fetchRenderStatus, folder, isRenderActive]);

  // Scene sequence manipulation helpers
  const persistRowsToCsv = async (newRows: EditableRow[], noticeMsg: string) => {
    const payloadScenes: StoryboardScene[] = newRows.map((r) => ({
      scene: r.scene,
      title: r.title,
      captions: r.captions,
      voice_text_hindi: r.voiceTextHindi,
      speaker: "narrator",
      imagePrompt: "",
      videoPrompt: "",
      durationSec: r.durationSec ?? 8,
      visualSource: "upload_video",
      audioSource: r.voiceFile ? "upload_audio" : "silent",
      voiceId: defaultVoiceId,
    }));

    const res = await fetch("/api/storyboard", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ folder, scenes: payloadScenes }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error || "Failed to save updated sequence.");
      return false;
    }
    setSeqNotice(noticeMsg);
    setTimeout(() => setSeqNotice(null), 3500);
    return true;
  };

  const displayOrderedRows = useMemo(() => {
    const byNum = new Map(diskRows.map((r) => [r.scene, r]));
    const order =
      orderedScenes.length > 0 ? orderedScenes : diskRows.map((r) => r.scene);
    const deselectedSet = new Set(deselectedScenes);
    return order
      .map((num) => byNum.get(num))
      .filter((r): r is EditableRow => Boolean(r))
      .map((r) => ({ ...r, selected: !deselectedSet.has(r.scene) }));
  }, [diskRows, orderedScenes, deselectedScenes]);

  const handleToggleScene = (sceneNum: number) => {
    setDeselectedScenes((prev) =>
      prev.includes(sceneNum)
        ? prev.filter((n) => n !== sceneNum)
        : [...prev, sceneNum]
    );
  };

  const handleMoveScene = async (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= displayOrderedRows.length) return;
    const nextRows = [...displayOrderedRows];
    const [moved] = nextRows.splice(idx, 1);
    nextRows.splice(target, 0, moved);
    setOrderedScenes(nextRows.map((r) => r.scene));
    await persistRowsToCsv(nextRows, `Moved Scene ${moved.scene} ${dir === -1 ? "up" : "down"} and saved captions.csv.`);
  };

  const handleDeleteScene = async (sceneNum: number) => {
    const remaining = displayOrderedRows.filter((r) => r.scene !== sceneNum);
    if (remaining.length === 0) {
      setError("Cannot delete the last remaining scene.");
      return;
    }
    setOrderedScenes(remaining.map((r) => r.scene));
    setDeselectedScenes((prev) => prev.filter((n) => n !== sceneNum));
    const ok = await persistRowsToCsv(
      remaining,
      `Removed Scene ${String(sceneNum).padStart(2, "0")} from sequence (media file kept safe on disk).`
    );
    if (ok) void fetchManifest({ overrideInclude: remaining.map((r) => r.scene) });
  };

  const handleSaveInlineEdit = async (sceneNum: number) => {
    const nextRows = displayOrderedRows.map((r) =>
      r.scene === sceneNum
        ? {
            ...r,
            title: editDraft.title.trim() || r.title,
            captions: editDraft.captions.trim(),
            voiceTextHindi: editDraft.voiceTextHindi.trim(),
          }
        : r
    );
    const ok = await persistRowsToCsv(
      nextRows,
      `Saved edits for Scene ${String(sceneNum).padStart(2, "0")}.`
    );
    if (ok) {
      setEditingSceneNum(null);
      void fetchManifest();
    }
  };

  const handleRegenerateVoice = async (row: EditableRow) => {
    setRegenLoading((p) => ({ ...p, [row.scene]: true }));
    setError(null);
    try {
      const text =
        row.voiceTextHindi.trim() ||
        row.captions.replace(/\|/g, ". ").trim() ||
        row.title;
      const res = await fetch("/api/generate-voice", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          folder,
          scene: row.scene,
          text,
          voiceId: defaultVoiceId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Voice regeneration failed");
      setSeqNotice(
        `Regenerated ${data.voiceFile} (${data.durationSec?.toFixed(1) ?? "?"}s · ${data.sizeMB} MB)`
      );
      void fetchManifest();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Voice regeneration failed");
    } finally {
      setRegenLoading((p) => ({ ...p, [row.scene]: false }));
    }
  };

  const triggerSceneMediaUpload = (scene: number, kind: "video" | "voice") => {
    pendingSceneMediaRef.current = { scene, kind };
    const input = sceneMediaInputRef.current;
    if (!input) return;
    input.accept =
      kind === "video"
        ? "video/*,image/*,.mp4,.mov,.webm,.mkv,.m4v,.png,.jpg,.jpeg,.webp"
        : "audio/*,.m4a,.mp3,.wav,.aac,.ogg,.flac";
    input.value = "";
    input.click();
  };

  const handleSceneMediaFileChange = async (
    e: React.ChangeEvent<HTMLInputElement>
  ) => {
    const file = e.target.files?.[0];
    const target = pendingSceneMediaRef.current;
    pendingSceneMediaRef.current = null;
    if (!file || !target) return;

    const key = `${target.scene}-${target.kind}`;
    setSceneMediaLoading((prev) => ({ ...prev, [key]: true }));
    setError(null);
    setSeqNotice(null);

    try {
      const fd = new FormData();
      fd.append("folder", folder);
      fd.append("scene", String(target.scene));
      fd.append("kind", target.kind === "video" ? "visual" : "voice");
      fd.append("file", file);

      const res = await fetch("/api/scene-media", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Scene media upload failed");

      setDiskRows((prev) =>
        prev.map((r) =>
          r.scene === target.scene
            ? target.kind === "video"
              ? { ...r, clipFile: data.fileName }
              : { ...r, voiceFile: data.fileName }
            : r
        )
      );
      setMediaDirtyVersion((v) => v + 1);
      setSeqNotice(
        `Saved ${data.fileName} (${data.sizeMB} MB${
          data.durationSec ? ` · ${data.durationSec.toFixed(1)}s` : ""
        }) — click Reload (Apply Changes) to update preview.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setSceneMediaLoading((prev) => ({ ...prev, [key]: false }));
      if (sceneMediaInputRef.current) sceneMediaInputRef.current.value = "";
    }
  };

  const handleRemoveSceneMedia = async (
    scene: number,
    kind: "video" | "voice"
  ) => {
    const key = `${scene}-${kind}`;
    setSceneMediaLoading((prev) => ({ ...prev, [key]: true }));
    setError(null);
    try {
      const params = new URLSearchParams({
        folder,
        scene: String(scene),
        kind,
      });
      const res = await fetch(`/api/scene-media?${params.toString()}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to remove media");

      setDiskRows((prev) =>
        prev.map((r) =>
          r.scene === scene
            ? kind === "video"
              ? { ...r, clipFile: null }
              : { ...r, voiceFile: null }
            : r
        )
      );
      setMediaDirtyVersion((v) => v + 1);
      setSeqNotice(
        `Removed ${kind} for Scene ${String(scene).padStart(2, "0")} — click Reload (Apply Changes) to update preview.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to remove media");
    } finally {
      setSceneMediaLoading((prev) => ({ ...prev, [key]: false }));
    }
  };

  const handleSeekToScene = (sceneNum: number) => {
    const sm = manifest?.scenes.find((s) => s.scene === sceneNum);
    if (!sm || !playerRef.current) return;
    const frame = Math.round((sm.startSec + 0.9) * VIDEO_FPS);
    playerRef.current.seekTo(frame);
  };

  const handleShuffleAll = () => {
    setCaptionStyle("auto");
    setTitleStyle("auto");
    setMotionStyle("auto");
    setCaptionColumn("auto");
    setStyleSeed((s) => s + 1);
  };

  const handleUploadFiles = async (fileList: FileList | File[]) => {
    const files = Array.from(fileList);
    if (files.length === 0) return;

    setUploading(true);
    setUploadNotice(null);
    setError(null);

    try {
      const formData = new FormData();
      formData.append("folder", folder);
      for (const f of files) {
        formData.append("files", f);
      }
      const res = await fetch("/api/upload", { method: "POST", body: formData });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed");

      setUploadNotice(
        data.warnings?.length
          ? `Uploaded ${data.saved.length} file(s) — Warning: ${data.warnings.join(" ")}`
          : `Uploaded ${data.saved.length} file(s) to content/${folder}/`
      );
      await fetchFolders();
      await fetchManifest();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newFolderName.trim();
    if (!trimmed) return;
    try {
      const res = await fetch("/api/folders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not create folder");
      setFolders(data.folders ?? []);
      setFolder(trimmed);
      setNewFolderName("");
      setNewFolderOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create folder");
    }
  };

  const executeRender = async (chosen: StyleChoice) => {
    setConfirmOpen(false);
    setCaptionStyle(chosen.captionStyle);
    setTitleStyle(chosen.titleStyle);
    setMotionStyle(chosen.motionStyle);
    setCaptionColumn(chosen.captionColumn);
    setTitleFontScale(chosen.titleFontScale);
    setCaptionFontScale(chosen.captionFontScale);
    setStyleSeed(chosen.styleSeed);
    setClipAudioMode(chosen.clipAudioMode);
    setQualityPreset(chosen.qualityPreset);

    setStartingRender(true);
    setRenderLogs([]);
    setError(null);

    try {
      await fetch("/api/consent", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          folder,
          action: "render",
          rightsConfirmed: true,
          ownerResponsibilityAccepted: true,
          musicLicenseConfirmed: true,
          voiceCloneConsent: false,
          aiDisclosureAcknowledged: true,
        }),
      });

      const saveRes = await fetch("/api/style-config", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          folder,
          config: {
            ...chosen,
            slowMo,
            musicVolume,
            ...(effectiveStylePackId ? { stylePackId: effectiveStylePackId } : {}),
          },
        }),
      });
      if (saveRes.ok) {
        const savedData = (await saveRes.json()) as { config: SavedStyleConfig };
        setSavedConfig(savedData.config);
      }

      const res = await fetch("/api/render", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          folder,
          slowMo,
          musicVolume,
          ...chosen,
          ...(effectiveStylePackId ? { stylePackId: effectiveStylePackId } : {}),
          includeScenes: activeIncludeScenes,
          concurrency: 3,
        }),
      });

      if (res.status === 409) {
        const conflict = await res.json().catch(() => null);
        if (conflict?.status) setRenderStatus(conflict.status);
        setStartingRender(false);
        return;
      }

      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "Failed to start render");
      }

      void fetchRenderStatus(folder);

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split("\n\n");
        buffer = chunks.pop() ?? "";

        for (const chunk of chunks) {
          const line = chunk.trim();
          if (!line.startsWith("data:")) continue;
          const payload = JSON.parse(line.slice(5).trim()) as {
            type: string;
            message?: string;
            outputPath?: string;
          };
          if (payload.type === "log" && payload.message) {
            setRenderLogs((prev) => [...prev.slice(-150), payload.message!]);
          } else if (payload.type === "stderr" && payload.message) {
            setRenderLogs((prev) => [...prev.slice(-150), `[err] ${payload.message!}`]);
          } else if (payload.type === "saved" && payload.outputPath) {
            setRenderLogs((prev) => [...prev.slice(-150), `Saved: ${payload.outputPath}`]);
          } else if (payload.type === "error" && payload.message) {
            setError(payload.message);
          }
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Render failed");
    } finally {
      setStartingRender(false);
      await fetchRenderStatus(folder);
    }
  };

  const readyCount = manifest?.scenes.length ?? 0;
  const durationFrames = useMemo(
    () => Math.max(1, manifest?.totalFrames ?? 5 * VIDEO_FPS),
    [manifest]
  );

  const progressPct = renderStatus?.progress ?? 0;
  const elapsedSec =
    isRenderActive && renderStatus?.startedAt
      ? Math.max(0, (nowMs - Date.parse(renderStatus.startedAt)) / 1000)
      : 0;
  const etaSec =
    isRenderActive && progressPct >= 8 && elapsedSec > 5
      ? (elapsedSec * (100 - progressPct)) / progressPct
      : null;

  const sceneByNumber = useMemo(() => {
    const map = new Map<number, VideoProjectManifest["scenes"][number]>();
    for (const s of manifest?.scenes ?? []) {
      map.set(s.scene, s);
    }
    return map;
  }, [manifest]);

  return (
    <div className="flex min-h-screen flex-col bg-slate-50 text-slate-900 lg:h-screen lg:overflow-hidden">
      {/* Shared hidden input for per-scene video / voice upload or replacement */}
      <input
        ref={sceneMediaInputRef}
        type="file"
        className="hidden"
        onChange={(e) => void handleSceneMediaFileChange(e)}
      />

      <AppHeader sectionLabel="Step 3 · Arrange Sequence, Style, Live Preview & Render">
        {/* Persistent Render Progress Bar tucked directly inside header */}
        {isRenderActive ? (
          <div className="border-t border-rose-200 bg-gradient-to-r from-rose-50 via-white to-amber-50 px-5 py-2.5">
            <div className="mx-auto max-w-[1440px]">
              <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 font-medium text-slate-900">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-rose-600" />
                  <span>
                    Rendering <strong>out/{folder}/final_video.mp4</strong> —{" "}
                    <span className="text-amber-700">
                      {renderStatus?.stage || "In progress…"}
                    </span>
                  </span>
                </div>
                <div className="flex items-center gap-3 font-mono text-slate-700">
                  <span className="inline-flex items-center gap-1">
                    <Clock className="h-3 w-3 text-slate-500" />
                    {formatClock(elapsedSec)}
                    {etaSec !== null ? ` · ETA ${formatClock(etaSec)}` : ""}
                  </span>
                  <span className="rounded bg-rose-600 px-2 py-0.5 font-bold text-white">
                    {progressPct}%
                  </span>
                </div>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                <div
                  className="progress-bar-animated h-full rounded-full bg-gradient-to-r from-rose-500 via-amber-500 to-teal-500 transition-all duration-500"
                  style={{ width: `${Math.max(3, progressPct)}%` }}
                />
              </div>
            </div>
          </div>
        ) : null}
      </AppHeader>

      <main className="mx-auto grid w-full max-w-[1440px] gap-5 px-5 py-4 lg:min-h-0 lg:flex-1 lg:grid-cols-[minmax(0,1fr)_390px] lg:overflow-hidden">
        {/* Left Studio Desk (independently scrollable on desktop) */}
        <div className="min-w-0 space-y-4 lg:h-full lg:overflow-y-auto lg:pr-2 lg:pb-6">
          {/* Compact Top Workflow & Project Toolbar */}
          <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-xs">
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/create"
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                title="Back to Step 2 · Script & Assets"
              >
                <ArrowLeft className="h-3.5 w-3.5" />
                Step 2
              </Link>

              <select
                value={folder}
                onChange={(e) => setFolder(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm font-medium text-slate-900 outline-none focus:border-rose-500"
              >
                {folders.length === 0 ? (
                  <option value={DEFAULT_FOLDER}>{DEFAULT_FOLDER}</option>
                ) : null}
                {folders.map((f) => (
                  <option key={f} value={f}>
                    content/{f}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setNewFolderOpen((v) => !v)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
              >
                <FolderPlus className="h-3.5 w-3.5" />
                New
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {manifest?.activePack ? (
                <Link
                  href="/settings"
                  className="inline-flex items-center gap-1.5 rounded-full border border-teal-200 bg-teal-50 px-2.5 py-1 text-[11px] text-teal-800 hover:bg-teal-100"
                  title="Manage 15–30 day Style Refresh Library in Setup & Design"
                >
                  <span className="flex items-center gap-0.5">
                    {[
                      manifest.activePack.primary,
                      manifest.activePack.secondary,
                      manifest.activePack.tertiary,
                    ].map((hex, i) => (
                      <span
                        key={`${hex}-${i}`}
                        className="h-2.5 w-2.5 rounded-full border border-slate-300"
                        style={{ backgroundColor: hex }}
                      />
                    ))}
                  </span>
                  <span className="font-semibold">{manifest.activePack.name}</span>
                  {styleLibMeta && !useDesignMdPalette ? (
                    <span className="text-[10px] text-teal-700">
                      · {styleLibMeta.daysLeft}d left
                    </span>
                  ) : null}
                </Link>
              ) : null}
              {budget ? (
                <span
                  className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${
                    budget.overBudget
                      ? "border border-red-200 bg-red-50 text-red-700"
                      : "border border-slate-200 bg-slate-100 text-slate-700"
                  }`}
                >
                  {budget.currentScenes}/{budget.maxScenesAllowed} scenes · ~
                  {budget.estimatedOutputMB}/{budget.maxOutputSizeMB} MB
                </span>
              ) : null}
            </div>

            {newFolderOpen ? (
              <form
                onSubmit={handleCreateFolder}
                className="flex w-full items-center gap-2 border-t border-slate-200 pt-2.5"
              >
                <input
                  type="text"
                  placeholder="e.g. Jaipur, Delhi, ChanakyaEp1"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  className="w-60 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-rose-500"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-rose-700"
                >
                  Create
                </button>
                <button
                  type="button"
                  onClick={() => setNewFolderOpen(false)}
                  className="text-xs text-slate-500 hover:text-slate-900"
                >
                  Cancel
                </button>
              </form>
            ) : null}
          </section>

          {/* Top-Visible Error & Status Notices (above the fold, no scrolling needed!) */}
          {error ? (
            <div className="flex flex-wrap items-start justify-between gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800 shadow-xs">
              <div className="flex min-w-0 flex-1 items-start gap-2">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
                <span className="break-words">{error}</span>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    void navigator.clipboard?.writeText(error);
                    setCopiedError(true);
                    setTimeout(() => setCopiedError(false), 1800);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-300 bg-white px-2 py-1 text-[10px] font-semibold text-red-800 hover:bg-red-100"
                  title="Copy error message"
                >
                  <Copy className="h-3 w-3" />
                  {copiedError ? "Copied" : "Copy"}
                </button>
                <button
                  type="button"
                  onClick={() => setLogsModalOpen(true)}
                  className="inline-flex items-center gap-1 rounded-lg border border-red-300 bg-white px-2 py-1 text-[10px] font-semibold text-red-800 hover:bg-red-100"
                  title="Browse saved diagnostic logs for this project"
                >
                  <ScrollText className="h-3 w-3" />
                  View Logs
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const body = [
                      `StitchStories Studio Error Log`,
                      `Timestamp: ${new Date().toISOString()}`,
                      `Project Folder: ${folder}`,
                      `Error:`,
                      error,
                      ...(renderLogs.length > 0
                        ? ["", "Recent Render Logs:", ...renderLogs]
                        : []),
                    ].join("\n");
                    const blob = new Blob([body], { type: "text/plain;charset=utf-8" });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = `${folder}-studio-error-${Date.now()}.log`;
                    document.body.appendChild(a);
                    a.click();
                    a.remove();
                    URL.revokeObjectURL(url);
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-red-700 px-2 py-1 text-[10px] font-semibold text-white hover:bg-red-800"
                  title="Save error and recent render logs as a .log file"
                >
                  <Download className="h-3 w-3" />
                  Save Log
                </button>
                <button
                  type="button"
                  onClick={() => setError(null)}
                  className="rounded p-0.5 text-red-500 hover:bg-red-100 hover:text-red-800"
                  title="Dismiss error"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ) : null}
          {seqNotice ? (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs text-emerald-800 shadow-xs">
              <div className="flex items-center gap-2">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                <span>{seqNotice}</span>
              </div>
              <button
                type="button"
                onClick={() => setSeqNotice(null)}
                className="rounded p-0.5 text-emerald-600 hover:bg-emerald-100"
                title="Dismiss notice"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          ) : null}

          {/* Compact Tabbed Controls Desk */}
          <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-2.5">
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: "styles", label: "Styles & Fonts", icon: Sparkles },
                    { id: "audio", label: "Audio & Output", icon: SlidersHorizontal },
                    { id: "upload", label: "Upload Media", icon: Upload },
                    { id: "youtube", label: "YouTube", icon: Video },
                  ] as const
                ).map(({ id, label, icon: Icon }) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setDeskTab(id)}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                      deskTab === id
                        ? "bg-slate-900 text-white shadow-xs"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {label}
                  </button>
                ))}
              </div>
              <button
                type="button"
                onClick={handleShuffleAll}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-semibold text-amber-800 hover:bg-amber-100"
              >
                <Shuffle className="h-3 w-3" />
                Shuffle Auto Mix (#{styleSeed})
              </button>
            </div>

            <div className="p-4">
              {deskTab === "styles" ? (
                <div className="space-y-4">
                  {/* Direct Canva-Inspired Style Pack Selector (Library managed in Setup & Design) */}
                  {stylePacks.length > 0 ? (
                    <div>
                      <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2">
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700">
                          <Palette className="h-3.5 w-3.5 text-teal-600" />
                          Canva-Inspired Style Pack
                        </span>
                        <Link
                          href="/settings"
                          className="text-[11px] font-medium text-teal-700 hover:text-teal-800 hover:underline"
                        >
                          Manage 15–30d Refresh Library →
                        </Link>
                      </div>
                      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                        {stylePacks.map((pack) => {
                          const currentId =
                            selectedStylePackId || styleLibMeta?.activePackId || "";
                          const isSelected = !useDesignMdPalette && pack.id === currentId;
                          const isLibraryDefault = pack.id === styleLibMeta?.activePackId;
                          return (
                            <button
                              key={pack.id}
                              type="button"
                              onClick={() => {
                                setUseDesignMdPalette(false);
                                setSelectedStylePackId(pack.id);
                              }}
                              className={`flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition ${
                                isSelected
                                  ? "border-teal-500 bg-teal-50 ring-1 ring-teal-500/40"
                                  : "border-slate-200 bg-slate-50 hover:border-slate-300 hover:bg-white"
                              }`}
                            >
                              <div className="flex shrink-0 items-center gap-0.5">
                                {[
                                  pack.palette.primary,
                                  pack.palette.secondary,
                                  pack.palette.tertiary,
                                ].map((hex) => (
                                  <span
                                    key={hex}
                                    className="h-3 w-3 rounded-full border border-slate-300"
                                    style={{ backgroundColor: hex }}
                                  />
                                ))}
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-[11px] font-semibold text-slate-900">
                                  {pack.name}
                                </div>
                                {isLibraryDefault ? (
                                  <div className="text-[9px] font-semibold text-teal-700">
                                    Auto-active ({styleLibMeta?.daysLeft ?? 0}d left)
                                  </div>
                                ) : null}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ) : null}

                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
                    {CAPTION_STYLE_OPTIONS.map((opt) => {
                      const selected = captionStyle === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          onClick={() => setCaptionStyle(opt.value)}
                          className={`rounded-xl border p-2.5 text-left transition ${
                            selected
                              ? "border-amber-500 bg-amber-50 ring-1 ring-amber-500/40"
                              : "border-slate-200 bg-slate-50 hover:border-slate-300 hover:bg-white"
                          }`}
                        >
                          <div
                            className="mb-1.5 rounded-md px-1.5 py-1 text-center text-[10px] font-bold shadow-xs"
                            style={{
                              backgroundColor: opt.bg,
                              color: opt.accent,
                              border: `1px solid ${opt.accent}55`,
                              fontStyle: opt.value === "editorial" ? "italic" : "normal",
                            }}
                          >
                            {opt.sampleText}
                          </div>
                          <div className="text-[11px] font-semibold text-slate-900">
                            {opt.label}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  <div className="grid gap-3 sm:grid-cols-3">
                    <label className="text-xs font-medium text-slate-700">
                      Animated Title Card
                      <select
                        value={titleStyle}
                        onChange={(e) => setTitleStyle(e.target.value as TitleStylePreset)}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 outline-none focus:border-rose-500"
                      >
                        {TITLE_STYLE_OPTIONS.map((o) => (
                          <option key={o.value} value={o.value}>
                            {o.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-xs font-medium text-slate-700">
                      Motion Entry / Exit
                      <select
                        value={motionStyle}
                        onChange={(e) => setMotionStyle(e.target.value as MotionStylePreset)}
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 outline-none focus:border-rose-500"
                      >
                        {MOTION_STYLE_OPTIONS.map((m) => (
                          <option key={m.value} value={m.value}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="text-xs font-medium text-slate-700">
                      Bottom Caption Column
                      <select
                        value={captionColumn}
                        onChange={(e) =>
                          setCaptionColumn(e.target.value as CaptionSourceColumn)
                        }
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-2 text-xs text-slate-900 outline-none focus:border-rose-500"
                      >
                        <option value="auto">Auto Mix (Hinglish ↔ Hindi)</option>
                        <option value="captions">captions (Hinglish)</option>
                        <option value="voice_text_hindi">voice_text_hindi (Devanagari)</option>
                        <option value="title">title (Colab behavior)</option>
                      </select>
                    </label>
                  </div>

                  {/* Font size controls 60%–250% */}
                  <div className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3 sm:grid-cols-2">
                    <div>
                      <div className="mb-1 flex items-center justify-between text-xs text-slate-700">
                        <span className="inline-flex items-center gap-1 font-medium">
                          <Type className="h-3.5 w-3.5 text-amber-600" />
                          Title Font Size (60%–250%)
                        </span>
                        <span className="font-mono font-semibold text-amber-700">
                          {Math.round(titleFontScale * 100)}%
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setTitleFontScale((v) => clampScale(v - 0.1))}
                          className="rounded border border-slate-300 bg-white px-2 py-0.5 text-xs text-slate-700 hover:bg-slate-100"
                        >
                          −
                        </button>
                        <input
                          type="range"
                          min={MIN_FONT_SCALE}
                          max={MAX_FONT_SCALE}
                          step="0.05"
                          value={titleFontScale}
                          onChange={(e) =>
                            setTitleFontScale(Number.parseFloat(e.target.value))
                          }
                          className="w-full accent-amber-500"
                        />
                        <button
                          type="button"
                          onClick={() => setTitleFontScale((v) => clampScale(v + 0.1))}
                          className="rounded border border-slate-300 bg-white px-2 py-0.5 text-xs text-slate-700 hover:bg-slate-100"
                        >
                          +
                        </button>
                      </div>
                    </div>

                    <div>
                      <div className="mb-1 flex items-center justify-between text-xs text-slate-700">
                        <span className="inline-flex items-center gap-1 font-medium">
                          <Type className="h-3.5 w-3.5 text-teal-600" />
                          Street Caption Size (60%–250%)
                        </span>
                        <span className="font-mono font-semibold text-teal-700">
                          {Math.round(captionFontScale * 100)}%
                        </span>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setCaptionFontScale((v) => clampScale(v - 0.1))}
                          className="rounded border border-slate-300 bg-white px-2 py-0.5 text-xs text-slate-700 hover:bg-slate-100"
                        >
                          −
                        </button>
                        <input
                          type="range"
                          min={MIN_FONT_SCALE}
                          max={MAX_FONT_SCALE}
                          step="0.05"
                          value={captionFontScale}
                          onChange={(e) =>
                            setCaptionFontScale(Number.parseFloat(e.target.value))
                          }
                          className="w-full accent-teal-600"
                        />
                        <button
                          type="button"
                          onClick={() => setCaptionFontScale((v) => clampScale(v + 0.1))}
                          className="rounded border border-slate-300 bg-white px-2 py-0.5 text-xs text-slate-700 hover:bg-slate-100"
                        >
                          +
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* design.md compact uploader */}
                  <div className="space-y-2">
                    <DesignMdUploader
                      scope="project"
                      folder={folder}
                      compact
                      onChanged={(d) => setHasDesignMdPalette(Boolean(d?.palette))}
                    />
                    {hasDesignMdPalette ? (
                      <label className="flex items-center gap-2 text-xs font-medium text-amber-800">
                        <input
                          type="checkbox"
                          checked={useDesignMdPalette}
                          onChange={(e) => setUseDesignMdPalette(e.target.checked)}
                          className="accent-amber-600"
                        />
                        Apply extracted <code className="rounded bg-amber-100 px-1">design.md</code> palette to captions &amp; titles
                      </label>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {deskTab === "audio" ? (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <label className="text-xs font-medium text-slate-700">
                    Clip Original Audio
                    <select
                      value={clipAudioMode}
                      onChange={(e) => setClipAudioMode(e.target.value as ClipAudioMode)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-rose-500"
                    >
                      <option value="mute">Mute (voiceover only)</option>
                      <option value="duck">Duck under voiceover (18%)</option>
                      <option value="keep">Keep full clip audio</option>
                    </select>
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Quality / Output Size (CRF)
                    <select
                      value={qualityPreset}
                      onChange={(e) => setQualityPreset(e.target.value as QualityPreset)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-rose-500"
                    >
                      <option value="compact">Compact (CRF 28 · smallest)</option>
                      <option value="balanced">Balanced (CRF 22 · recommended)</option>
                      <option value="high">High (CRF 18 · largest)</option>
                    </select>
                  </label>
                  <label className="text-xs font-medium text-slate-700">
                    Regen Voice (Free edge-tts)
                    <select
                      value={defaultVoiceId}
                      onChange={(e) => setDefaultVoiceId(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-rose-500"
                    >
                      {FREE_VOICE_OPTIONS.map((v) => (
                        <option key={v.id} value={v.id}>
                          {v.label}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div>
                    <div className="mb-1 flex justify-between text-xs text-slate-700">
                      <span className="font-medium">Slow-Mo Factor</span>
                      <span className="font-mono font-semibold text-amber-700">{slowMo.toFixed(2)}×</span>
                    </div>
                    <input
                      type="range"
                      min="0.75"
                      max="1.5"
                      step="0.05"
                      value={slowMo}
                      onChange={(e) => setSlowMo(Number.parseFloat(e.target.value))}
                      className="w-full accent-rose-600"
                    />
                  </div>
                  <div>
                    <div className="mb-1 flex justify-between text-xs text-slate-700">
                      <span className="inline-flex items-center gap-1 font-medium">
                        <Music className="h-3.5 w-3.5" />
                        Music Volume
                      </span>
                      <span className="font-mono font-semibold text-teal-700">
                        {Math.round(musicVolume * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min="0"
                      max="0.5"
                      step="0.01"
                      value={musicVolume}
                      onChange={(e) => setMusicVolume(Number.parseFloat(e.target.value))}
                      className="w-full accent-teal-600"
                    />
                  </div>
                </div>
              ) : null}

              {deskTab === "upload" ? (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDragging(false);
                    void handleUploadFiles(e.dataTransfer.files);
                  }}
                  className={`rounded-xl border-2 border-dashed p-5 text-center transition ${
                    isDragging
                      ? "border-rose-500 bg-rose-50"
                      : "border-slate-300 bg-slate-50"
                  }`}
                >
                  <p className="text-xs text-slate-700">
                    Drag &amp; drop into <code className="rounded bg-white px-1 font-semibold text-amber-700">content/{folder}/</code>:
                    <code> clip01.mp4</code>, <code>voice01.mp3</code>, <code>music.mp3</code>,{" "}
                    <code>captions.csv</code>, or <code>design.md</code>
                  </p>
                  <input
                    ref={fileInputRef}
                    type="file"
                    multiple
                    accept="video/*,audio/*,image/*,.csv,.md"
                    className="hidden"
                    onChange={(e) => {
                      if (e.target.files) void handleUploadFiles(e.target.files);
                    }}
                  />
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                    className="mt-3 inline-flex items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800"
                  >
                    {uploading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Upload className="h-3.5 w-3.5" />
                    )}
                    {uploading ? "Uploading…" : "Select Files"}
                  </button>
                  {uploadNotice ? (
                    <p className="mt-2 text-xs font-medium text-emerald-700">{uploadNotice}</p>
                  ) : null}
                </div>
              ) : null}

              {deskTab === "youtube" ? (
                <YouTubePublishTab
                  folder={folder}
                  sceneTitles={displayOrderedRows.map((r) => r.title)}
                />
              ) : null}
            </div>
          </section>

          {/* Interactive Sequence Manager */}
          <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900">
                  Sequence Manager ({activeIncludeScenes.length} / {displayOrderedRows.length} selected)
                </h2>
                <p className="text-[11px] text-slate-500">
                  Total active duration:{" "}
                  <strong className="text-slate-900">
                    {manifest && manifest.scenes.length > 0
                      ? formatDuration(manifest.totalDurationSec)
                      : "0.0s"}
                  </strong>{" "}
                  · Uncheck to skip · ↑↓ to reorder · Edit or regenerate voice inline
                </p>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setDeselectedScenes([])}
                  className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setDeselectedScenes(displayOrderedRows.map((r) => r.scene))
                  }
                  className="rounded-md border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100"
                >
                  Deselect All
                </button>
              </div>
            </div>

            <div className="divide-y divide-slate-200">
              {displayOrderedRows.map((row, idx) => {
                const pad = String(row.scene).padStart(2, "0");
                const sm = sceneByNumber.get(row.scene);
                const isEditing = editingSceneNum === row.scene;

                return (
                  <div
                    key={row.scene}
                    className={`flex flex-col gap-2 px-4 py-3 transition ${
                      row.selected ? "bg-white hover:bg-slate-50" : "bg-slate-50 opacity-60"
                    }`}
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="flex min-w-0 flex-1 items-start gap-2.5">
                        <input
                          type="checkbox"
                          checked={row.selected}
                          onChange={() => handleToggleScene(row.scene)}
                          className="mt-1 h-4 w-4 accent-rose-600"
                          title={row.selected ? "Deselect scene" : "Include scene"}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono text-xs text-slate-500">
                              #{String(idx + 1).padStart(2, "0")} (clip{pad})
                            </span>
                            <span className="text-sm font-semibold text-slate-900">
                              {row.title}
                            </span>
                            {row.clipFile ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-800">
                                <Video className="h-2.5 w-2.5" />
                                {row.clipFile}
                                <button
                                  type="button"
                                  disabled={sceneMediaLoading[`${row.scene}-video`]}
                                  onClick={() => triggerSceneMediaUpload(row.scene, "video")}
                                  className="ml-0.5 rounded px-1 text-[9px] font-semibold text-amber-700 hover:bg-emerald-100"
                                  title={`Replace clip for Scene ${pad}`}
                                >
                                  replace
                                </button>
                                <button
                                  type="button"
                                  disabled={sceneMediaLoading[`${row.scene}-video`]}
                                  onClick={() => void handleRemoveSceneMedia(row.scene, "video")}
                                  className="rounded text-slate-500 hover:text-red-600"
                                  title={`Remove clip for Scene ${pad}`}
                                >
                                  <X className="h-2.5 w-2.5" />
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={sceneMediaLoading[`${row.scene}-video`]}
                                onClick={() => triggerSceneMediaUpload(row.scene, "video")}
                                className="inline-flex items-center gap-1 rounded-full border border-dashed border-amber-400 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800 hover:bg-amber-100"
                                title={`Upload video clip for Scene ${pad}`}
                              >
                                {sceneMediaLoading[`${row.scene}-video`] ? (
                                  <Loader2 className="h-2.5 w-2.5 animate-spin" />
                                ) : (
                                  <Upload className="h-2.5 w-2.5" />
                                )}
                                Upload Clip
                              </button>
                            )}
                            {row.voiceFile ? (
                              <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2 py-0.5 text-[10px] font-medium text-sky-800">
                                <Volume2 className="h-2.5 w-2.5" />
                                {row.voiceFile}
                                <button
                                  type="button"
                                  disabled={sceneMediaLoading[`${row.scene}-voice`]}
                                  onClick={() => triggerSceneMediaUpload(row.scene, "voice")}
                                  className="ml-0.5 rounded px-1 text-[9px] font-semibold text-amber-700 hover:bg-sky-100"
                                  title={`Replace voiceover for Scene ${pad} (.m4a/.mp3/.wav)`}
                                >
                                  replace
                                </button>
                                <button
                                  type="button"
                                  disabled={sceneMediaLoading[`${row.scene}-voice`]}
                                  onClick={() => void handleRemoveSceneMedia(row.scene, "voice")}
                                  className="rounded text-slate-500 hover:text-red-600"
                                  title={`Remove voiceover (revert Scene ${pad} to silent)`}
                                >
                                  <X className="h-2.5 w-2.5" />
                                </button>
                              </span>
                            ) : (
                              <button
                                type="button"
                                disabled={sceneMediaLoading[`${row.scene}-voice`]}
                                onClick={() => triggerSceneMediaUpload(row.scene, "voice")}
                                className="inline-flex items-center gap-1 rounded-full border border-dashed border-sky-400 bg-sky-50 px-2 py-0.5 text-[10px] font-semibold text-sky-800 hover:bg-sky-100"
                                title={`Upload individual voiceover (.m4a/.mp3/.wav) for Scene ${pad}`}
                              >
                                {sceneMediaLoading[`${row.scene}-voice`] ? (
                                  <Loader2 className="h-2.5 w-2.5 animate-spin" />
                                ) : (
                                  <Upload className="h-2.5 w-2.5" />
                                )}
                                Upload Voice
                              </button>
                            )}
                          </div>

                          {!isEditing ? (
                            <>
                              <p className="mt-1 text-xs text-slate-600">
                                {row.captions}
                              </p>
                              {sm ? (
                                <div className="mt-1.5 flex flex-wrap gap-1 text-[10px] font-medium">
                                  <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-amber-800">
                                    {captionStyle === "auto"
                                      ? CAPTION_NAMES[sm.captionStyleIndex % 4]
                                      : captionStyle}
                                  </span>
                                  <span className="rounded border border-rose-200 bg-rose-50 px-1.5 py-0.5 text-rose-800">
                                    {titleStyle === "auto"
                                      ? TITLE_NAMES[sm.titleStyleIndex % 4]
                                      : titleStyle}
                                  </span>
                                  <span className="rounded border border-teal-200 bg-teal-50 px-1.5 py-0.5 text-teal-800">
                                    {motionStyle === "auto"
                                      ? MOTION_NAMES[sm.motionStyleIndex % MOTION_NAMES.length]
                                      : motionStyle}
                                  </span>
                                  <span className="rounded border border-indigo-200 bg-indigo-50 px-1.5 py-0.5 text-indigo-800">
                                    {sm.captionColumnUsed}
                                  </span>
                                  <span className="ml-1 font-mono text-slate-500">
                                    {formatDuration(sm.durationSec)}
                                  </span>
                                </div>
                              ) : null}
                            </>
                          ) : (
                            <div className="mt-2 grid gap-2 sm:grid-cols-3">
                              <input
                                value={editDraft.title}
                                onChange={(e) =>
                                  setEditDraft((d) => ({ ...d, title: e.target.value }))
                                }
                                placeholder="Title"
                                className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 outline-none focus:border-rose-500"
                              />
                              <input
                                value={editDraft.captions}
                                onChange={(e) =>
                                  setEditDraft((d) => ({ ...d, captions: e.target.value }))
                                }
                                placeholder="Captions (| split)"
                                className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 outline-none focus:border-rose-500"
                              />
                              <input
                                value={editDraft.voiceTextHindi}
                                onChange={(e) =>
                                  setEditDraft((d) => ({
                                    ...d,
                                    voiceTextHindi: e.target.value,
                                  }))
                                }
                                placeholder="Spoken Hindi / EN"
                                className="rounded border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 outline-none focus:border-rose-500"
                              />
                              <div className="flex gap-2 sm:col-span-3">
                                <button
                                  type="button"
                                  onClick={() => void handleSaveInlineEdit(row.scene)}
                                  className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                                >
                                  <Check className="h-3 w-3" /> Save
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setEditingSceneNum(null)}
                                  className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] text-slate-700 hover:bg-slate-100"
                                >
                                  <X className="h-3 w-3" /> Cancel
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Row Actions: Preview, Reorder, Edit, Regen Voice, Delete */}
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          disabled={!sm}
                          onClick={() => handleSeekToScene(row.scene)}
                          className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-amber-50 hover:text-amber-700 disabled:opacity-30"
                          title="Jump preview to this scene"
                        >
                          <Play className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === 0}
                          onClick={() => void handleMoveScene(idx, -1)}
                          className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                          title="Move scene up"
                        >
                          <ArrowUp className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={idx === displayOrderedRows.length - 1}
                          onClick={() => void handleMoveScene(idx, 1)}
                          className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 disabled:opacity-30"
                          title="Move scene down"
                        >
                          <ArrowDown className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSceneNum(row.scene);
                            setEditDraft({
                              title: row.title,
                              captions: row.captions,
                              voiceTextHindi: row.voiceTextHindi,
                            });
                          }}
                          className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                          title="Edit title, captions & spoken text"
                        >
                          <Pencil className="h-3 w-3" />
                        </button>
                        <button
                          type="button"
                          disabled={regenLoading[row.scene]}
                          onClick={() => void handleRegenerateVoice(row)}
                          className="rounded-md border border-sky-200 bg-sky-50 p-1.5 text-sky-700 hover:bg-sky-100 disabled:opacity-40"
                          title="Regenerate voiceover (Free TTS)"
                        >
                          {regenLoading[row.scene] ? (
                            <Loader2 className="h-3 w-3 animate-spin" />
                          ) : (
                            <Mic className="h-3 w-3" />
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteScene(row.scene)}
                          className="rounded-md border border-slate-200 bg-white p-1.5 text-slate-500 hover:border-red-300 hover:bg-red-50 hover:text-red-600"
                          title="Remove scene from sequence"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <div className="flex items-center justify-between border-t border-slate-200 pt-3">
            <Link
              href="/create"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Back to Step 2 · Script &amp; Assets
            </Link>
            <span className="text-[11px] text-slate-500">
              Mix palette:{" "}
              {CAPTION_THEMES.map((t) => t.name).join(" · ")}
            </span>
          </div>
        </div>

        {/* Right Always-Visible Fixed 9:16 Live Preview Pane */}
        <aside className="flex flex-col gap-2.5 lg:h-full lg:min-h-0 lg:overflow-y-auto lg:pb-4">
          <div className="flex flex-col rounded-2xl border border-slate-200 bg-white p-3.5 shadow-xs lg:min-h-0">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
                <Play className="h-3.5 w-3.5 text-rose-600" />
                Live 9:16 Preview
              </span>
              <span className="font-mono text-[10px] text-slate-500">
                1080×1920 · {Math.round(titleFontScale * 100)}%/{Math.round(captionFontScale * 100)}%
              </span>
            </div>

            <div className="mx-auto flex w-full justify-center overflow-hidden rounded-xl border border-slate-300 bg-black shadow-lg">
              {manifest ? (
                <Player
                  ref={playerRef}
                  component={CityVideo}
                  inputProps={{ manifest }}
                  durationInFrames={durationFrames}
                  compositionWidth={VIDEO_WIDTH}
                  compositionHeight={VIDEO_HEIGHT}
                  fps={VIDEO_FPS}
                  controls
                  style={{
                    width: "100%",
                    aspectRatio: "9 / 16",
                    maxHeight: "min(56vh, 520px)",
                  }}
                />
              ) : (
                <div className="flex aspect-[9/16] max-h-[min(56vh,520px)] w-full items-center justify-center text-xs text-slate-400">
                  {loading ? "Loading…" : "No project loaded"}
                </div>
              )}
            </div>

            {/* Pinned Reload (Apply Changes) + Render actions — ALWAYS visible while scrolling left desk! */}
            <div className="mt-3 space-y-2">
              <button
                type="button"
                onClick={() => {
                  void fetchFolders();
                  void fetchManifest();
                  void fetchRenderStatus(folder);
                }}
                className={`flex w-full items-center justify-center gap-2 rounded-xl border px-4 py-2 text-xs font-semibold transition ${
                  hasPendingChanges
                    ? "border-amber-500 bg-amber-100 text-amber-950 ring-2 ring-amber-400/60 shadow-md hover:bg-amber-200"
                    : "border-slate-300 bg-slate-50 text-slate-700 hover:bg-slate-100 hover:text-slate-900"
                }`}
                title={
                  hasPendingChanges
                    ? "You have unapplied changes — click to refresh the live preview"
                    : "Reload clips, voices, CSV, and current settings"
                }
              >
                {hasPendingChanges ? (
                  <span className="h-2 w-2 animate-pulse rounded-full bg-amber-600" />
                ) : null}
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
                {hasPendingChanges ? "Reload Preview (Apply Changes)" : "Reload Preview"}
              </button>

              <button
                type="button"
                disabled={isRenderActive || !manifest || readyCount === 0}
                onClick={() => setConfirmOpen(true)}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-rose-600 to-amber-500 px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-rose-500/20 transition hover:from-rose-700 hover:to-amber-600 disabled:cursor-not-allowed disabled:opacity-55"
              >
                {isRenderActive ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Rendering… {progressPct}%
                  </>
                ) : (
                  <>
                    <Film className="h-4 w-4" />
                    Render {readyCount} Selected Scene{readyCount === 1 ? "" : "s"}
                  </>
                )}
              </button>
            </div>

            {isRenderActive ? (
              <div className="mt-2.5 rounded-xl border border-rose-200 bg-rose-50 p-2.5">
                <div className="mb-1 flex justify-between text-[11px]">
                  <span className="truncate font-medium text-amber-800">
                    {renderStatus?.stage || "Working…"}
                  </span>
                  <span className="font-mono font-bold text-slate-900">{progressPct}%</span>
                </div>
                <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200">
                  <div
                    className="progress-bar-animated h-full rounded-full bg-gradient-to-r from-rose-500 via-amber-500 to-teal-500 transition-all duration-500"
                    style={{ width: `${Math.max(3, progressPct)}%` }}
                  />
                </div>
              </div>
            ) : null}

            {!isRenderActive &&
            renderStatus?.hasExistingOutput &&
            renderStatus.downloadUrl ? (
              <div className="mt-3 space-y-2 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                <div className="flex items-center justify-between text-xs font-semibold text-emerald-800">
                  <span className="inline-flex items-center gap-1.5">
                    <CheckCircle2 className="h-4 w-4" />
                    {renderStatus.status === "done" ? "Render complete" : "Latest ready"}
                  </span>
                  {renderStatus.existingOutputSizeMB !== null ? (
                    <span className="font-mono text-[11px]">
                      {renderStatus.existingOutputSizeMB} MB
                    </span>
                  ) : null}
                </div>
                {renderStatus.sizeWarning ? (
                  <p className="rounded border border-amber-300 bg-amber-50 px-2 py-1 text-[11px] text-amber-800">
                    {renderStatus.sizeWarning}
                  </p>
                ) : null}
                <a
                  href={renderStatus.downloadUrl}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  <Download className="h-4 w-4" />
                  Download final_video.mp4
                </a>
              </div>
            ) : null}

            {!isRenderActive &&
            renderStatus?.status === "error" &&
            renderStatus.error ? (
              <div className="mt-2.5 rounded-xl border border-red-200 bg-red-50 p-2.5 text-xs text-red-800">
                {renderStatus.error}
              </div>
            ) : null}

            {renderLogs.length > 0 ? (
              <details className="mt-2.5 rounded-lg border border-slate-200 bg-slate-50 p-2" open>
                <summary className="flex cursor-pointer items-center justify-between gap-2 text-[11px] font-medium text-slate-600">
                  <span>Render logs ({renderLogs.length})</span>
                  <span
                    className="flex items-center gap-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        void navigator.clipboard?.writeText(renderLogs.join("\n"));
                        setCopiedLogs(true);
                        setTimeout(() => setCopiedLogs(false), 2000);
                      }}
                      className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100"
                      title="Copy render logs to clipboard"
                    >
                      {copiedLogs ? (
                        <Check className="h-2.5 w-2.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-2.5 w-2.5" />
                      )}
                      {copiedLogs ? "Copied" : "Copy"}
                    </button>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        const blob = new Blob([renderLogs.join("\n")], {
                          type: "text/plain;charset=utf-8",
                        });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement("a");
                        a.href = url;
                        a.download = `${folder}-render-log.txt`;
                        document.body.appendChild(a);
                        a.click();
                        document.body.removeChild(a);
                        URL.revokeObjectURL(url);
                      }}
                      className="inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-slate-700 hover:bg-slate-100"
                      title="Save render logs as .txt file"
                    >
                      <Download className="h-2.5 w-2.5" />
                      Save
                    </button>
                  </span>
                </summary>
                <pre className="mt-1.5 max-h-36 overflow-auto whitespace-pre-wrap font-mono text-[10px] text-slate-700">
                  {renderLogs.join("\n")}
                </pre>
              </details>
            ) : null}
          </div>
        </aside>
      </main>

      {manifest ? (
        <RenderConfirmModal
          key={`${folder}-${confirmOpen ? "open" : "closed"}`}
          open={confirmOpen}
          folder={folder}
          manifest={manifest}
          savedConfig={savedConfig}
          hasExistingOutput={Boolean(renderStatus?.hasExistingOutput)}
          currentConfig={{
            captionStyle,
            titleStyle,
            motionStyle,
            captionColumn,
            titleFontScale,
            captionFontScale,
            styleSeed,
            clipAudioMode,
            qualityPreset,
          }}
          onClose={() => setConfirmOpen(false)}
          onConfirm={(chosen) => void executeRender(chosen)}
        />
      ) : null}

      <ProjectLogsModal
        open={logsModalOpen}
        onClose={() => setLogsModalOpen(false)}
        defaultFolder={folder}
      />
    </div>
  );
}
