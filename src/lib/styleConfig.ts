import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { resolveProjectFolder } from "./project";
import {
  DEFAULT_CAPTION_FONT_SCALE,
  DEFAULT_STYLE_SEED,
  DEFAULT_TITLE_FONT_SCALE,
} from "./themes";
import type { SavedStyleConfig } from "./types";

const STYLE_CONFIG_NAME = ".style-config.json";

export function getStyleConfigPath(folder: string): string {
  return path.join(resolveProjectFolder(folder), STYLE_CONFIG_NAME);
}

export async function readSavedStyleConfig(
  folder: string
): Promise<SavedStyleConfig | null> {
  try {
    const filePath = getStyleConfigPath(folder);
    if (!fs.existsSync(/*turbopackIgnore: true*/ filePath)) return null;
    const raw = await fsp.readFile(/*turbopackIgnore: true*/ filePath, "utf-8");
    const parsed = JSON.parse(raw) as Partial<SavedStyleConfig>;
    if (!parsed || typeof parsed !== "object") return null;
    if (!parsed.captionStyle || !parsed.titleStyle || !parsed.motionStyle || !parsed.captionColumn) {
      return null;
    }
    return {
      captionStyle: parsed.captionStyle,
      titleStyle: parsed.titleStyle,
      motionStyle: parsed.motionStyle,
      captionColumn: parsed.captionColumn,
      titleFontScale:
        typeof parsed.titleFontScale === "number"
          ? parsed.titleFontScale
          : DEFAULT_TITLE_FONT_SCALE,
      captionFontScale:
        typeof parsed.captionFontScale === "number"
          ? parsed.captionFontScale
          : DEFAULT_CAPTION_FONT_SCALE,
      styleSeed:
        typeof parsed.styleSeed === "number"
          ? parsed.styleSeed
          : DEFAULT_STYLE_SEED,
      slowMo: typeof parsed.slowMo === "number" ? parsed.slowMo : 1.25,
      musicVolume: typeof parsed.musicVolume === "number" ? parsed.musicVolume : 0.1,
      clipAudioMode: parsed.clipAudioMode,
      qualityPreset: parsed.qualityPreset,
      stylePackId: parsed.stylePackId,
      savedAt: parsed.savedAt ?? new Date().toISOString(),
    };
  } catch {
    return null;
  }
}

export async function saveStyleConfig(
  folder: string,
  config: Omit<SavedStyleConfig, "savedAt">
): Promise<SavedStyleConfig> {
  const dir = resolveProjectFolder(folder);
  await fsp.mkdir(/*turbopackIgnore: true*/ dir, { recursive: true });
  const next: SavedStyleConfig = {
    ...config,
    savedAt: new Date().toISOString(),
  };
  await fsp.writeFile(
    /*turbopackIgnore: true*/ path.join(dir, STYLE_CONFIG_NAME),
    JSON.stringify(next, null, 2),
    "utf-8"
  );
  return next;
}
