export type CaptionSourceColumn =
  | "auto"
  | "captions"
  | "voice_text_hindi"
  | "title";

export type CaptionStylePreset =
  | "auto"
  | "editorial"
  | "neon_pop"
  | "handwritten"
  | "glass";

export type TitleStylePreset =
  | "auto"
  | "editorial_stamp"
  | "postcard_ribbon"
  | "poster_stack"
  | "glass_capsule";

export type MotionStylePreset =
  | "auto"
  | "fade_in_out"
  | "slice_in_out"
  | "rise_fade"
  | "pop_bounce"
  | "slide_sweep"
  | "stamp_drop"
  | "wipe_reveal"
  | "split_curtain";

export type ClipAudioMode = "mute" | "duck" | "keep";
export type ScriptSourceMode = "ai_prompt" | "paste_script" | "upload_csv" | "manual";
export type VisualSourceMode =
  | "upload_video"
  | "upload_image_motion"
  | "ai_image_motion"
  | "ai_video_api";
export type AudioSourceMode =
  | "upload_audio"
  | "keep_clip_audio"
  | "free_tts"
  | "paid_tts_clone"
  | "silent";
export type MusicSourceMode = "upload_audio" | "library_track" | "none";
export type CaptionSourceMode =
  | "csv_or_script"
  | "transcribe_uploaded_audio"
  | "upload_srt"
  | "off";

export type QualityPreset = "compact" | "balanced" | "high";

export interface SavedStyleConfig {
  captionStyle: CaptionStylePreset;
  titleStyle: TitleStylePreset;
  motionStyle: MotionStylePreset;
  captionColumn: CaptionSourceColumn;
  titleFontScale: number;
  captionFontScale: number;
  styleSeed: number;
  slowMo: number;
  musicVolume: number;
  clipAudioMode?: ClipAudioMode;
  qualityPreset?: QualityPreset;
  stylePackId?: string;
  savedAt: string;
}

export interface ProjectPipelineConfig {
  folder: string;
  scriptSource: ScriptSourceMode;
  defaultVisualSource: VisualSourceMode;
  defaultAudioSource: AudioSourceMode;
  musicSource: MusicSourceMode;
  captionSource: CaptionSourceMode;
  clipAudioMode: ClipAudioMode;
  languageMode: "en" | "hi" | "hinglish" | "auto_mix";
  nichePreset: string;
  defaultVoiceId: string;
  outputDestination: "local" | "google_drive" | "both_dev";
  driveFolderId: string;
  autoPurgeAfterUpload: boolean;
  primaryRefFile?: string;
  primaryRefKind?: "image" | "video";
  characterLockNote?: string;
  aspectRatio?: "9:16" | "16:9" | "1:1";
  updatedAt: string;
}

export interface StoryboardScene {
  scene: number;
  title: string;
  timeRange?: string;
  cameraShot?: string;
  aspectRatio?: "9:16" | "16:9" | "1:1";
  captions: string;
  voice_text_hindi: string;
  speaker: string;
  imagePrompt: string;
  videoPrompt: string;
  durationSec: number;
  visualSource: VisualSourceMode;
  audioSource: AudioSourceMode;
  voiceId?: string;
  // FR-3.4 per-scene configurable layer toggles & metadata
  titleEnabled?: boolean;
  captionEnabled?: boolean;
  narrationEnabled?: boolean;
  audioEnabled?: boolean;
  audioCue?: string;
  styleOverride?: string;
  targetApi?: string;
  characterRefApplied?: boolean;
}

export interface ExecutionScenePayload {
  scene_id: number;
  time_range: string;
  camera_shot: string;
  scene_type: "image" | "video";
  target_api: string;
  aspect_ratio: "9:16" | "16:9" | "1:1";
  duration_sec: number;
  visual_prompt: string;
  character_ref_applied: boolean;
  reference_file: string | null;
  reference_source: "override" | "primary" | "none";
  title: string | null;
  caption: string | null;
  narration_script: string | null;
  audio_cue: string | null;
  custom_upload_ref: {
    visual: string | null;
    audio: string | null;
  };
  layers: {
    title_enabled: boolean;
    caption_enabled: boolean;
    narration_enabled: boolean;
    audio_enabled: boolean;
  };
}

export interface ExecutionManifest {
  version: "1.0";
  folder: string;
  generated_at: string;
  global: {
    aspect_ratio: "9:16" | "16:9" | "1:1";
    total_duration_sec: number;
    scene_count: number;
    primary_reference: string | null;
    character_lock: string;
    format_and_style: string;
    lighting_progression: string;
    music_source: MusicSourceMode;
    active_constraints: {
      max_clip_duration_sec: number;
      supported_aspect_ratios: Array<"9:16" | "16:9" | "1:1">;
      ref_locked_image_available: boolean;
      ref_locked_video_available: boolean;
    };
  };
  scenes: ExecutionScenePayload[];
}

export interface MasterPlanData {
  formatAndStyle: string;
  characterLockDetected: string;
  conflictsFound: string[];
  conflictResolution: "reference" | "text" | "custom";
  lightingProgression: string;
  animationCues: string;
  unifiedMasterPrompt: string;
  totalDurationSec: number;
  sceneCount: number;
  analyzedRefFile?: string;
  generatedAt: string;
}

export interface ProjectMetadata {
  titles: string[];
  description: string;
  hashtags: string[];
  pinnedComment?: string;
  aiDisclosureReminder: string;
  kidsSafetyNote?: string;
  generatedAt: string;
}

export interface PipelineSceneState {
  scene: number;
  voiceStatus: "idle" | "done" | "error";
  voiceFile?: string;
  voiceError?: string;
  visualStatus: "idle" | "done" | "error";
  clipFile?: string;
  visualError?: string;
  overrideRefFile?: string;
  overrideRefKind?: "image" | "video";
  updatedAt: string;
}

export interface PipelineStateFile {
  folder: string;
  scenes: Record<number, PipelineSceneState>;
  updatedAt: string;
}

export interface CaptionTheme {
  name: string;
  fill: string;
  box: string;
  bold: boolean;
}

export interface CaptionCue {
  text: string;
  startSec: number;
  endSec: number;
  fadeSec: number;
  themeIndex: number;
  styleIndex: number;
  motionIndex: number;
}

export interface CsvSceneRow {
  scene: number;
  title: string;
  captions: string;
  voiceTextHindi: string;
}

export interface SceneManifest {
  scene: number;
  sceneIndex: number;
  title: string;
  rawCaptions: string;
  voiceTextHindi: string;
  clipFile: string | null;
  clipUrl: string | null;
  clipKind?: "video" | "image";
  clipDurationSec: number;
  voiceFile: string | null;
  voiceUrl: string | null;
  voiceDurationSec: number | null;
  origDurationSec: number;
  durationSec: number;
  startSec: number;
  titleStyleIndex: number;
  captionStyleIndex: number;
  motionStyleIndex: number;
  captionColumnUsed: Exclude<CaptionSourceColumn, "auto">;
  cues: CaptionCue[];
  warnings: string[];
}

export interface SkippedScene {
  scene: number;
  title: string;
  reason: string;
}

export interface RenderOptions {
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
  clipAudioMode?: ClipAudioMode;
  qualityPreset?: QualityPreset;
  stylePackId?: string;
  includeScenes?: number[];
}

export interface ActivePackPalette {
  id: string;
  name: string;
  primary: string;
  secondary: string;
  tertiary: string;
  cream: string;
  cardBg: string;
  titleAccents: Array<{ primary: string; badge: string; bg: string }>;
}

export interface VideoProjectManifest {
  folder: string;
  folderPath: string;
  width: number;
  height: number;
  fps: number;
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
  activePack?: ActivePackPalette;
  musicFile: string | null;
  musicUrl: string | null;
  filesInFolder: string[];
  totalDurationSec: number;
  totalFrames: number;
  scenes: SceneManifest[];
  allRows: Array<{
    scene: number;
    title: string;
    captions: string;
    voiceTextHindi: string;
    clipFile: string | null;
    clipKind?: "video" | "image";
    voiceFile: string | null;
    status: "ready" | "missing_clip";
    durationSec: number | null;
  }>;
  skippedScenes: SkippedScene[];
  warnings: string[];
}

export type RenderJobState =
  | "idle"
  | "queued"
  | "bundling"
  | "rendering"
  | "done"
  | "error";

export interface RenderStatusInfo {
  folder: string;
  status: RenderJobState;
  progress: number;
  stage: string;
  currentFrame: number;
  totalFrames: number;
  pid: number | null;
  startedAt: string | null;
  updatedAt: string | null;
  outputPath: string | null;
  downloadUrl: string | null;
  error: string | null;
  hasExistingOutput: boolean;
  existingOutputSizeMB: number | null;
  existingOutputUpdatedAt: string | null;
  sizeWarning?: string | null;
}
