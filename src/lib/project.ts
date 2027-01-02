import { execFile } from "node:child_process";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";
import { readAppSettings } from "./appSettings";
import { parseCaptionsCsv } from "./csv";
import { readDesignMd } from "./designMd";
import { readStoryboardScenes } from "./projectConfig";
import { readOrInitStyleLibrary } from "./styleLibrary";
import {
  CAPTION_STYLE,
  CAPTION_THEMES,
  DEFAULT_CAPTION_FONT_SCALE,
  DEFAULT_CAPTION_STYLE,
  DEFAULT_MOTION_STYLE,
  DEFAULT_MUSIC_VOLUME,
  DEFAULT_SLOW_MO,
  DEFAULT_STYLE_SEED,
  DEFAULT_TITLE_FONT_SCALE,
  DEFAULT_TITLE_STYLE,
  MAX_FONT_SCALE,
  MIN_FONT_SCALE,
  VIDEO_FPS,
  VIDEO_HEIGHT,
  VIDEO_WIDTH,
} from "./themes";
import type {
  ActivePackPalette,
  CaptionCue,
  CaptionSourceColumn,
  CaptionStylePreset,
  ClipAudioMode,
  MotionStylePreset,
  QualityPreset,
  RenderOptions,
  SceneManifest,
  SkippedScene,
  TitleStylePreset,
  VideoProjectManifest,
} from "./types";

const execFileAsync = promisify(execFile);

const VIDEO_EXTS = [".mp4", ".mov", ".webm", ".mkv", ".m4v"];
const IMAGE_EXTS = [".png", ".jpg", ".jpeg", ".webp"];
const VISUAL_EXTS = [...VIDEO_EXTS, ...IMAGE_EXTS];
const AUDIO_EXTS = [".m4a", ".mp3", ".wav", ".aac", ".ogg", ".flac"];

export function clampFontScale(val: number | undefined, fallback = 1): number {
  if (typeof val !== "number" || !Number.isFinite(val)) return fallback;
  return Number(Math.min(MAX_FONT_SCALE, Math.max(MIN_FONT_SCALE, val)).toFixed(2));
}

/**
 * Deterministic seeded pseudo-random sequence (Mulberry32) that guarantees
 * adjacent scenes never pick the same index when poolSize > 1.
 */
export function pickNonRepeatingSequence(
  length: number,
  poolSize: number,
  seed: number,
  salt: number
): number[] {
  if (length <= 0 || poolSize <= 0) return [];
  let state = ((seed * 2654435761) ^ (salt * 1597334677)) >>> 0;
  const nextRand = () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  const result: number[] = [];
  for (let i = 0; i < length; i++) {
    let idx = Math.floor(nextRand() * poolSize);
    if (poolSize > 1 && i > 0 && idx === result[i - 1]) {
      idx = (idx + 1 + Math.floor(nextRand() * (poolSize - 1))) % poolSize;
    }
    result.push(idx);
  }
  return result;
}

export function getContentRoot(): string {
  return path.resolve(process.cwd(), "content");
}

export function getOutRoot(): string {
  return path.resolve(process.cwd(), "out");
}

/**
 * Ensures folder name cannot escape content/.
 */
export function resolveProjectFolder(folder: string): string {
  const cleaned = folder.trim();
  if (!cleaned || cleaned.includes("..") || /[\\/:*?"<>|]/.test(cleaned)) {
    throw new Error(`Invalid folder name: "${folder}"`);
  }
  const root = getContentRoot();
  const resolved = path.resolve(root, cleaned);
  if (!resolved.startsWith(root + path.sep)) {
    throw new Error(`Folder path escapes content/: "${folder}"`);
  }
  return resolved;
}

export function resolveSafeMediaPath(folder: string, fileName: string): string {
  const dir = resolveProjectFolder(folder);
  const base = path.basename(fileName);
  if (base !== fileName || !base || base.includes("..")) {
    throw new Error(`Invalid file name: "${fileName}"`);
  }
  const resolved = path.resolve(dir, base);
  if (!resolved.startsWith(dir + path.sep)) {
    throw new Error(`Media path escapes folder: "${fileName}"`);
  }
  return resolved;
}

function findBundledFfprobe(): string {
  const candidates = [
    path.join(process.cwd(), "node_modules", "@remotion", "compositor-win32-x64-msvc", "ffprobe.exe"),
    path.join(process.cwd(), "node_modules", "@remotion", "compositor-darwin-arm64", "ffprobe"),
    path.join(process.cwd(), "node_modules", "@remotion", "compositor-darwin-x64", "ffprobe"),
    path.join(process.cwd(), "node_modules", "@remotion", "compositor-linux-x64-gnu", "ffprobe"),
    path.join(process.cwd(), "node_modules", "@remotion", "compositor-linux-x64-musl", "ffprobe"),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(/*turbopackIgnore: true*/ candidate)) {
      return candidate;
    }
  }
  return "ffprobe";
}

export async function probeDurationSeconds(filePath: string): Promise<number> {
  const ffprobe = findBundledFfprobe();
  const { stdout } = await execFileAsync(ffprobe, [
    "-v",
    "error",
    "-show_entries",
    "format=duration",
    "-of",
    "csv=p=0",
    filePath,
  ]);
  const parsed = Number.parseFloat(stdout.trim());
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`Could not determine duration for ${path.basename(filePath)}`);
  }
  return parsed;
}

function findByStem(files: string[], stem: string, preferredExts: string[]): string | null {
  const lowerStem = stem.toLowerCase();
  const matches = files.filter((f) => {
    const ext = path.extname(f).toLowerCase();
    const base = path.basename(f, path.extname(f)).toLowerCase();
    return base === lowerStem && preferredExts.includes(ext);
  });
  if (matches.length === 0) return null;
  matches.sort((a, b) => {
    const ia = preferredExts.indexOf(path.extname(a).toLowerCase());
    const ib = preferredExts.indexOf(path.extname(b).toLowerCase());
    if (ia !== ib) return ia - ib;
    return a.localeCompare(b);
  });
  return matches[0];
}

export async function listContentFolders(): Promise<string[]> {
  const root = getContentRoot();
  if (!fs.existsSync(root)) return [];
  const entries = await fsp.readdir(root, { withFileTypes: true });
  return entries
    .filter((e) => e.isDirectory())
    .map((e) => e.name)
    .sort((a, b) => a.localeCompare(b));
}

function getCaptionTextForColumn(
  row: { title: string; captions: string; voiceTextHindi: string },
  col: Exclude<CaptionSourceColumn, "auto">
): string {
  if (col === "voice_text_hindi") return row.voiceTextHindi;
  if (col === "title") return row.title;
  return row.captions;
}

function buildCaptionCues(
  text: string,
  sceneIndex: number,
  voiceDurationSec: number | null,
  origDurationSec: number,
  slowMo: number,
  baseStyleIdx: number,
  baseMotionIdx: number,
  themeSeqOffset: number
): CaptionCue[] {
  const lines = text
    .split("|")
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];

  const totalChars = lines.reduce((sum, l) => sum + l.length, 0);
  if (totalChars <= 0) return [];

  const baseSpan = voiceDurationSec !== null ? voiceDurationSec : Math.max(0.5, origDurationSec - 0.5);
  const span = baseSpan * slowMo;

  let cursor: number = CAPTION_STYLE.startDelaySec;
  const cues: CaptionCue[] = [];

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const end = cursor + (span * line.length) / totalChars;
    const dur = Math.max(0.1, end - cursor);
    const fadeSec = Math.min(0.35, dur / 3.0);
    cues.push({
      text: line,
      startSec: cursor,
      endSec: end,
      fadeSec,
      themeIndex: (themeSeqOffset + sceneIndex + i) % CAPTION_THEMES.length,
      styleIndex: (baseStyleIdx + i) % 4,
      motionIndex: (baseMotionIdx + i) % 8,
    });
    cursor = end;
  }

  return cues;
}

export async function buildProjectManifest(
  options: Partial<RenderOptions> & { folder: string },
  mediaBaseUrl = "/api/media"
): Promise<VideoProjectManifest> {
  const folder = options.folder.trim();
  const slowMo =
    Number.isFinite(options.slowMo) && (options.slowMo as number) > 0
      ? (options.slowMo as number)
      : DEFAULT_SLOW_MO;
  const musicVolume =
    Number.isFinite(options.musicVolume) && (options.musicVolume as number) >= 0
      ? Math.min(1, options.musicVolume as number)
      : DEFAULT_MUSIC_VOLUME;
  const captionColumn: CaptionSourceColumn =
    options.captionColumn === "auto" ||
    options.captionColumn === "voice_text_hindi" ||
    options.captionColumn === "title"
      ? options.captionColumn
      : "captions";
  const captionStyle: CaptionStylePreset =
    options.captionStyle === "editorial" ||
    options.captionStyle === "neon_pop" ||
    options.captionStyle === "handwritten" ||
    options.captionStyle === "glass"
      ? options.captionStyle
      : DEFAULT_CAPTION_STYLE;
  const titleStyle: TitleStylePreset =
    options.titleStyle === "editorial_stamp" ||
    options.titleStyle === "postcard_ribbon" ||
    options.titleStyle === "poster_stack" ||
    options.titleStyle === "glass_capsule"
      ? options.titleStyle
      : DEFAULT_TITLE_STYLE;
  const motionStyle: MotionStylePreset =
    options.motionStyle === "fade_in_out" ||
    options.motionStyle === "slice_in_out" ||
    options.motionStyle === "rise_fade" ||
    options.motionStyle === "pop_bounce" ||
    options.motionStyle === "slide_sweep" ||
    options.motionStyle === "stamp_drop" ||
    options.motionStyle === "wipe_reveal" ||
    options.motionStyle === "split_curtain"
      ? options.motionStyle
      : DEFAULT_MOTION_STYLE;
  const clipAudioMode: ClipAudioMode =
    options.clipAudioMode === "duck" || options.clipAudioMode === "keep"
      ? options.clipAudioMode
      : "mute";
  const settings = await readAppSettings();
  const qualityPreset: QualityPreset =
    options.qualityPreset === "compact" ||
    options.qualityPreset === "balanced" ||
    options.qualityPreset === "high"
      ? options.qualityPreset
      : settings.qualityPreset;
  const lib = await readOrInitStyleLibrary(settings.styleRefreshIntervalDays);
  let activePack: ActivePackPalette;
  if (options.stylePackId === "design-md-custom") {
    const dmd = await readDesignMd(folder);
    activePack = dmd?.palette ?? {
      id: lib.activePack.id,
      name: lib.activePack.name,
      primary: lib.activePack.palette.primary,
      secondary: lib.activePack.palette.secondary,
      tertiary: lib.activePack.palette.tertiary,
      cream: lib.activePack.palette.cream,
      cardBg: lib.activePack.palette.cardBg,
      titleAccents: lib.activePack.titleAccents,
    };
  } else {
    const chosenPack = options.stylePackId
      ? lib.state.packs.find((p) => p.id === options.stylePackId) ?? lib.activePack
      : lib.activePack;
    activePack = {
      id: chosenPack.id,
      name: chosenPack.name,
      primary: chosenPack.palette.primary,
      secondary: chosenPack.palette.secondary,
      tertiary: chosenPack.palette.tertiary,
      cream: chosenPack.palette.cream,
      cardBg: chosenPack.palette.cardBg,
      titleAccents: chosenPack.titleAccents,
    };
  }
  const titleFontScale = clampFontScale(options.titleFontScale, DEFAULT_TITLE_FONT_SCALE);
  const captionFontScale = clampFontScale(options.captionFontScale, DEFAULT_CAPTION_FONT_SCALE);
  const styleSeed =
    typeof options.styleSeed === "number" && Number.isFinite(options.styleSeed)
      ? Math.floor(options.styleSeed)
      : DEFAULT_STYLE_SEED;

  const folderPath = resolveProjectFolder(folder);
  const warnings: string[] = [];

  if (!fs.existsSync(folderPath)) {
    throw new Error(`Folder not found: content/${folder}`);
  }

  const filesInFolder = (await fsp.readdir(folderPath)).sort((a, b) => a.localeCompare(b));
  const csvPath = path.join(folderPath, "captions.csv");
  if (!fs.existsSync(csvPath)) {
    throw new Error(`captions.csv not found in content/${folder}`);
  }

  const csvContent = await fsp.readFile(csvPath, "utf-8");
  const rawCsvRows = parseCaptionsCsv(csvContent);
  const storyboardScenes = await readStoryboardScenes(folder).catch(() => []);
  const storyboardDurationMap = new Map<number, number>(
    storyboardScenes.map((s) => [s.scene, s.durationSec])
  );

  // Respect user-selected subset and custom sequence order when provided
  let csvRows = rawCsvRows;
  if (Array.isArray(options.includeScenes) && options.includeScenes.length > 0) {
    const byScene = new Map(rawCsvRows.map((r) => [r.scene, r]));
    const ordered: typeof rawCsvRows = [];
    for (const num of options.includeScenes) {
      const row = byScene.get(num);
      if (row && !ordered.some((o) => o.scene === row.scene)) {
        ordered.push(row);
      }
    }
    csvRows = ordered;
  }

  // Deterministic non-repeating random sequences for every adjacent scene
  const titleStyleSeq = pickNonRepeatingSequence(csvRows.length, 4, styleSeed, 11);
  const captionStyleSeq = pickNonRepeatingSequence(csvRows.length, 4, styleSeed, 23);
  const motionStyleSeq = pickNonRepeatingSequence(csvRows.length, 8, styleSeed, 37);
  const themeSeq = pickNonRepeatingSequence(csvRows.length, CAPTION_THEMES.length, styleSeed, 53);
  const autoColFlip = pickNonRepeatingSequence(csvRows.length, 2, styleSeed, 71);

  const musicFile = findByStem(filesInFolder, "music", AUDIO_EXTS);
  const buildMediaUrl = (file: string) =>
    mediaBaseUrl.startsWith("http")
      ? `${mediaBaseUrl}/${encodeURIComponent(file)}`
      : `${mediaBaseUrl}?folder=${encodeURIComponent(folder)}&file=${encodeURIComponent(file)}`;

  const scenes: SceneManifest[] = [];
  const skippedScenes: SkippedScene[] = [];
  const allRows: VideoProjectManifest["allRows"] = [];
  let timelineCursor = 0;

  for (let i = 0; i < csvRows.length; i++) {
    const row = csvRows[i];
    const pad = String(row.scene).padStart(2, "0");
    const clipFile = findByStem(filesInFolder, `clip${pad}`, VISUAL_EXTS);
    const voiceFile = findByStem(filesInFolder, `voice${pad}`, AUDIO_EXTS);

    if (!clipFile) {
      skippedScenes.push({
        scene: row.scene,
        title: row.title,
        reason: `clip${pad}.* not found`,
      });
      allRows.push({
        scene: row.scene,
        title: row.title,
        captions: row.captions,
        voiceTextHindi: row.voiceTextHindi,
        clipFile: null,
        voiceFile,
        status: "missing_clip",
        durationSec: null,
      });
      continue;
    }

    const sceneWarnings: string[] = [];
    const clipPath = path.join(folderPath, clipFile);
    const clipExt = path.extname(clipFile).toLowerCase();
    const clipKind: "video" | "image" = IMAGE_EXTS.includes(clipExt)
      ? "image"
      : "video";

    let voiceDurationSec: number | null = null;
    if (voiceFile) {
      voiceDurationSec = await probeDurationSeconds(path.join(folderPath, voiceFile));
    } else {
      sceneWarnings.push(`No voice${pad}.* file found — scene will be silent.`);
    }

    const fallbackImageDur = storyboardDurationMap.get(row.scene) ?? 8;
    const clipDurationSec =
      clipKind === "image"
        ? Math.max(3, fallbackImageDur)
        : await probeDurationSeconds(clipPath);

    const origDurationSec = Math.max(
      clipDurationSec,
      voiceDurationSec !== null ? voiceDurationSec + 0.6 : 0
    );
    const durationSec = origDurationSec * slowMo;

    const sceneIdx = scenes.length;
    let colUsed: Exclude<CaptionSourceColumn, "auto">;
    if (captionColumn === "auto") {
      // Auto mix alternates non-empty Hinglish (captions) and Hindi (voice_text_hindi)
      const hasHinglish = Boolean(row.captions.trim());
      const hasHindi = Boolean(row.voiceTextHindi.trim());
      if (hasHinglish && hasHindi) {
        colUsed = autoColFlip[sceneIdx] === 0 ? "captions" : "voice_text_hindi";
      } else if (hasHinglish) {
        colUsed = "captions";
      } else if (hasHindi) {
        colUsed = "voice_text_hindi";
      } else {
        colUsed = "title";
      }
    } else {
      colUsed = captionColumn;
    }

    const captionText = getCaptionTextForColumn(row, colUsed);
    const titleStyleIndex = titleStyleSeq[sceneIdx] ?? sceneIdx % 4;
    const captionStyleIndex = captionStyleSeq[sceneIdx] ?? sceneIdx % 4;
    const motionStyleIndex = motionStyleSeq[sceneIdx] ?? sceneIdx % 4;
    const themeOffset = themeSeq[sceneIdx] ?? sceneIdx;

    const cues = buildCaptionCues(
      captionText,
      sceneIdx,
      voiceDurationSec,
      origDurationSec,
      slowMo,
      captionStyleIndex,
      motionStyleIndex,
      themeOffset
    );

    scenes.push({
      scene: row.scene,
      sceneIndex: sceneIdx,
      title: row.title,
      rawCaptions: row.captions,
      voiceTextHindi: row.voiceTextHindi,
      clipFile,
      clipUrl: buildMediaUrl(clipFile),
      clipKind,
      clipDurationSec,
      voiceFile,
      voiceUrl: voiceFile ? buildMediaUrl(voiceFile) : null,
      voiceDurationSec,
      origDurationSec,
      durationSec,
      startSec: timelineCursor,
      titleStyleIndex,
      captionStyleIndex,
      motionStyleIndex,
      captionColumnUsed: colUsed,
      cues,
      warnings: sceneWarnings,
    });

    allRows.push({
      scene: row.scene,
      title: row.title,
      captions: row.captions,
      voiceTextHindi: row.voiceTextHindi,
      clipFile,
      clipKind,
      voiceFile,
      status: "ready",
      durationSec,
    });

    timelineCursor += durationSec;
  }

  if (scenes.length === 0) {
    warnings.push(
      `No matching clipXX.* files found in content/${folder}. Upload clip01.mp4, clip02.mp4, ... to preview and render.`
    );
  }

  const totalDurationSec = timelineCursor;
  const totalFrames = Math.max(1, Math.round(totalDurationSec * VIDEO_FPS));

  return {
    folder,
    folderPath,
    width: VIDEO_WIDTH,
    height: VIDEO_HEIGHT,
    fps: VIDEO_FPS,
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
    activePack,
    musicFile,
    musicUrl: musicFile ? buildMediaUrl(musicFile) : null,
    filesInFolder,
    totalDurationSec,
    totalFrames,
    scenes,
    allRows,
    skippedScenes,
    warnings,
  };
}
