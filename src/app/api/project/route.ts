import { NextRequest, NextResponse } from "next/server";
import { readAppSettings } from "@/lib/appSettings";
import { buildProjectManifest, clampFontScale } from "@/lib/project";
import {
  DEFAULT_CAPTION_FONT_SCALE,
  DEFAULT_CAPTION_STYLE,
  DEFAULT_FOLDER,
  DEFAULT_MOTION_STYLE,
  DEFAULT_MUSIC_VOLUME,
  DEFAULT_SLOW_MO,
  DEFAULT_STYLE_SEED,
  DEFAULT_TITLE_FONT_SCALE,
  DEFAULT_TITLE_STYLE,
} from "@/lib/themes";
import type {
  CaptionSourceColumn,
  CaptionStylePreset,
  ClipAudioMode,
  MotionStylePreset,
  QualityPreset,
  TitleStylePreset,
} from "@/lib/types";
import { calculateSceneBudget } from "@/lib/validators";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  try {
    const settings = await readAppSettings();
    const sp = req.nextUrl.searchParams;
    const folder = sp.get("folder") || DEFAULT_FOLDER;
    const slowMoRaw = Number.parseFloat(sp.get("slowMo") ?? String(DEFAULT_SLOW_MO));
    const musicVolRaw = Number.parseFloat(
      sp.get("musicVolume") ?? String(DEFAULT_MUSIC_VOLUME)
    );
    const colRaw = sp.get("captionColumn");
    const captionColumn: CaptionSourceColumn =
      colRaw === "auto" || colRaw === "voice_text_hindi" || colRaw === "title"
        ? colRaw
        : "captions";

    const styleRaw = sp.get("captionStyle");
    const captionStyle: CaptionStylePreset =
      styleRaw === "editorial" ||
      styleRaw === "neon_pop" ||
      styleRaw === "handwritten" ||
      styleRaw === "glass"
        ? styleRaw
        : DEFAULT_CAPTION_STYLE;

    const titleRaw = sp.get("titleStyle");
    const titleStyle: TitleStylePreset =
      titleRaw === "editorial_stamp" ||
      titleRaw === "postcard_ribbon" ||
      titleRaw === "poster_stack" ||
      titleRaw === "glass_capsule"
        ? titleRaw
        : DEFAULT_TITLE_STYLE;

    const motionRaw = sp.get("motionStyle");
    const motionStyle: MotionStylePreset =
      motionRaw === "fade_in_out" ||
      motionRaw === "slice_in_out" ||
      motionRaw === "rise_fade" ||
      motionRaw === "pop_bounce" ||
      motionRaw === "slide_sweep" ||
      motionRaw === "stamp_drop" ||
      motionRaw === "wipe_reveal" ||
      motionRaw === "split_curtain"
        ? motionRaw
        : DEFAULT_MOTION_STYLE;

    const clipAudioRaw = sp.get("clipAudioMode");
    const clipAudioMode: ClipAudioMode =
      clipAudioRaw === "duck" || clipAudioRaw === "keep" ? clipAudioRaw : "mute";

    const qualityRaw = sp.get("qualityPreset");
    const qualityPreset: QualityPreset =
      qualityRaw === "compact" || qualityRaw === "balanced" || qualityRaw === "high"
        ? qualityRaw
        : settings.qualityPreset;

    const titleFontScale = clampFontScale(
      Number.parseFloat(sp.get("titleFontScale") ?? String(DEFAULT_TITLE_FONT_SCALE)),
      DEFAULT_TITLE_FONT_SCALE
    );
    const captionFontScale = clampFontScale(
      Number.parseFloat(sp.get("captionFontScale") ?? String(DEFAULT_CAPTION_FONT_SCALE)),
      DEFAULT_CAPTION_FONT_SCALE
    );
    const seedRaw = Number.parseInt(sp.get("styleSeed") ?? String(DEFAULT_STYLE_SEED), 10);
    const styleSeed = Number.isFinite(seedRaw) ? seedRaw : DEFAULT_STYLE_SEED;

    const includeRaw = sp.get("includeScenes");
    const includeScenes = includeRaw
      ? includeRaw
          .split(",")
          .map((n) => Number.parseInt(n.trim(), 10))
          .filter((n) => Number.isFinite(n))
      : undefined;

    const manifest = await buildProjectManifest({
      folder,
      slowMo: Number.isFinite(slowMoRaw) && slowMoRaw > 0 ? slowMoRaw : DEFAULT_SLOW_MO,
      musicVolume:
        Number.isFinite(musicVolRaw) && musicVolRaw >= 0
          ? Math.min(1, musicVolRaw)
          : DEFAULT_MUSIC_VOLUME,
      captionColumn,
      captionStyle,
      titleStyle,
      motionStyle,
      titleFontScale,
      captionFontScale,
      styleSeed,
      clipAudioMode,
      qualityPreset,
      stylePackId: sp.get("stylePackId") || undefined,
      includeScenes,
    });

    const avgDur =
      manifest.scenes.length > 0
        ? manifest.totalDurationSec / manifest.scenes.length
        : settings.avgSceneDurationSec;
    const budget = calculateSceneBudget(
      { ...settings, qualityPreset },
      manifest.scenes.length,
      avgDur
    );

    return NextResponse.json({ ...manifest, budget });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load project" },
      { status: 400 }
    );
  }
}
