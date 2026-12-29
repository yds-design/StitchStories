"use client";

import type {
  AudioSourceMode,
  CaptionSourceColumn,
  CaptionStylePreset,
  ClipAudioMode,
  MotionStylePreset,
  QualityPreset,
  TitleStylePreset,
  VisualSourceMode,
} from "./types";

const ACTIVE_FOLDER_KEY = "reelstudio_active_folder";
const STUDIO_STATE_KEY = "reelstudio_studio_state_v1";
const CREATE_STATE_KEY = "reelstudio_create_state_v1";
const SEEN_STYLE_REFRESH_KEY = "stitchstories_seen_style_refresh_at";

export interface PersistedStudioState {
  folder: string;
  slowMo: number;
  musicVolume: number;
  captionColumn: CaptionSourceColumn;
  captionStyle: CaptionStylePreset;
  titleStyle: TitleStylePreset;
  motionStyle: MotionStylePreset;
  titleFontScale: number;
  captionFontScale: number;
  styleSeed: number;
  clipAudioMode: ClipAudioMode;
  qualityPreset: QualityPreset;
  previewSceneIdx: number;
  useDesignMdPalette: boolean;
  selectedStylePackId?: string;
}

export interface PersistedCreateState {
  folder: string;
  mode: "paste_script" | "ai_prompt";
  provider: "gemini" | "groq" | "openai" | "anthropic";
  nichePreset: string;
  languageMode: "en" | "hi" | "hinglish" | "auto_mix";
  sceneCount: number;
  prompt: string;
  pastedScript: string;
  defaultVisual: VisualSourceMode;
  defaultAudio: AudioSourceMode;
  defaultVoiceId: string;
  rightsConfirmed: boolean;
  ownerLiabilityAccepted: boolean;
}

function safeReadJson<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return null;
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function safeWriteJson(key: string, value: unknown): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // ignore storage quota errors
  }
}

export function loadActiveFolder(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(ACTIVE_FOLDER_KEY);
  } catch {
    return null;
  }
}

export function saveActiveFolder(folder: string): void {
  if (typeof window === "undefined" || !folder.trim()) return;
  try {
    window.localStorage.setItem(ACTIVE_FOLDER_KEY, folder.trim());
  } catch {
    // ignore
  }
}

export function loadStudioState(): Partial<PersistedStudioState> | null {
  return safeReadJson<Partial<PersistedStudioState>>(STUDIO_STATE_KEY);
}

export function saveStudioState(state: PersistedStudioState): void {
  safeWriteJson(STUDIO_STATE_KEY, state);
  saveActiveFolder(state.folder);
}

export function loadCreateState(): Partial<PersistedCreateState> | null {
  return safeReadJson<Partial<PersistedCreateState>>(CREATE_STATE_KEY);
}

export function saveCreateState(state: PersistedCreateState): void {
  safeWriteJson(CREATE_STATE_KEY, state);
  saveActiveFolder(state.folder);
}

export function loadSeenStyleRefreshAt(): string | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage.getItem(SEEN_STYLE_REFRESH_KEY);
  } catch {
    return null;
  }
}

export function saveSeenStyleRefreshAt(iso: string): void {
  if (typeof window === "undefined" || !iso) return;
  try {
    window.localStorage.setItem(SEEN_STYLE_REFRESH_KEY, iso);
  } catch {
    // ignore
  }
}
