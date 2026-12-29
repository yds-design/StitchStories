"use client";

import React, { useMemo } from "react";
import { Thumbnail } from "@remotion/player";
import {
  CAPTION_STYLE,
  CAPTION_THEMES,
  VIDEO_FPS,
  VIDEO_HEIGHT,
  VIDEO_WIDTH,
} from "@/lib/themes";
import type {
  CaptionCue,
  CaptionSourceColumn,
  CaptionStylePreset,
  MotionStylePreset,
  TitleStylePreset,
  VideoProjectManifest,
} from "@/lib/types";
import { CityVideo } from "@/remotion/CityVideo";

interface StylePreviewCardProps {
  manifest: VideoProjectManifest;
  captionStyle: CaptionStylePreset;
  titleStyle: TitleStylePreset;
  motionStyle: MotionStylePreset;
  titleFontScale: number;
  captionFontScale: number;
  captionColumn?: CaptionSourceColumn;
  sceneIndex?: number;
  label?: string;
  compact?: boolean;
}

function buildQuickPreviewCues(
  text: string,
  sceneIndex: number,
  durationSec: number,
  baseStyleIdx: number,
  baseMotionIdx: number
): CaptionCue[] {
  const lines = text
    .split("|")
    .map((l) => l.trim())
    .filter(Boolean);
  if (lines.length === 0) return [];
  const totalChars = lines.reduce((sum, l) => sum + l.length, 0) || 1;
  const span = Math.max(2, durationSec - 0.8);
  let cursor: number = CAPTION_STYLE.startDelaySec;
  return lines.map((line, i) => {
    const end = cursor + (span * line.length) / totalChars;
    const dur = Math.max(0.2, end - cursor);
    const cue: CaptionCue = {
      text: line,
      startSec: cursor,
      endSec: end,
      fadeSec: Math.min(0.35, dur / 3.0),
      themeIndex: (sceneIndex + i) % CAPTION_THEMES.length,
      styleIndex: (baseStyleIdx + i) % 4,
      motionIndex: (baseMotionIdx + i) % 4,
    };
    cursor = end;
    return cue;
  });
}

/**
 * Renders a live, instant 9:16 snapshot of the ACTUAL Remotion composition
 * showing chosen Caption Style, Title Style, Font Sizes, and Bottom Column.
 */
export function StylePreviewCard({
  manifest,
  captionStyle,
  titleStyle,
  motionStyle,
  titleFontScale,
  captionFontScale,
  captionColumn,
  sceneIndex = 0,
  label,
  compact = false,
}: StylePreviewCardProps) {
  const safeIdx = Math.min(
    Math.max(0, sceneIndex),
    Math.max(0, manifest.scenes.length - 1)
  );

  const previewManifest = useMemo<VideoProjectManifest>(() => {
    const scenes =
      captionColumn && captionColumn !== manifest.captionColumn
        ? manifest.scenes.map((s) => {
            const colToUse: Exclude<CaptionSourceColumn, "auto"> =
              captionColumn === "auto"
                ? s.captionColumnUsed
                : captionColumn;
            const raw =
              colToUse === "voice_text_hindi"
                ? s.voiceTextHindi
                : colToUse === "title"
                ? s.title
                : s.rawCaptions;
            return {
              ...s,
              cues: buildQuickPreviewCues(
                raw,
                s.sceneIndex,
                s.durationSec,
                s.captionStyleIndex,
                s.motionStyleIndex
              ),
            };
          })
        : manifest.scenes;

    return {
      ...manifest,
      captionColumn: captionColumn ?? manifest.captionColumn,
      captionStyle,
      titleStyle,
      motionStyle,
      titleFontScale,
      captionFontScale,
      scenes,
    };
  }, [
    manifest,
    captionStyle,
    titleStyle,
    motionStyle,
    titleFontScale,
    captionFontScale,
    captionColumn,
  ]);

  const activeScene = previewManifest.scenes[safeIdx];

  const frameToDisplay = useMemo(() => {
    if (!activeScene) return 0;
    const firstCue = activeScene.cues[0];
    const cueMid = firstCue
      ? Math.min(
          Math.max(firstCue.startSec + 0.75, 1.15),
          Math.min(firstCue.endSec - 0.15, 2.8)
        )
      : 1.5;
    return Math.max(0, Math.round((activeScene.startSec + cueMid) * VIDEO_FPS));
  }, [activeScene]);

  const durationInFrames = Math.max(1, manifest.totalFrames);

  return (
    <div className="flex flex-col items-center">
      {label ? (
        <span className="mb-1.5 text-[11px] font-medium text-slate-400">
          {label}
        </span>
      ) : null}
      <div
        className={`overflow-hidden rounded-xl border border-slate-700/80 bg-black shadow-lg ${
          compact ? "w-[138px]" : "w-[180px]"
        }`}
        style={{ aspectRatio: "9 / 16" }}
      >
        <Thumbnail
          component={CityVideo}
          inputProps={{ manifest: previewManifest }}
          compositionWidth={VIDEO_WIDTH}
          compositionHeight={VIDEO_HEIGHT}
          durationInFrames={durationInFrames}
          frameToDisplay={frameToDisplay}
          fps={VIDEO_FPS}
          style={{
            width: "100%",
            height: "100%",
          }}
        />
      </div>
    </div>
  );
}
