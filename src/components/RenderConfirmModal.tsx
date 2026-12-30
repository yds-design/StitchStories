"use client";

import React, { useState } from "react";
import { Check, Film, ShieldAlert, Shuffle, Sparkles, X } from "lucide-react";
import {
  CAPTION_STYLE_OPTIONS,
  MAX_FONT_SCALE,
  MIN_FONT_SCALE,
  MOTION_STYLE_OPTIONS,
  TITLE_STYLE_OPTIONS,
} from "@/lib/themes";
import type {
  CaptionSourceColumn,
  CaptionStylePreset,
  ClipAudioMode,
  MotionStylePreset,
  QualityPreset,
  SavedStyleConfig,
  TitleStylePreset,
  VideoProjectManifest,
} from "@/lib/types";
import { StylePreviewCard } from "./StylePreviewCard";

export interface StyleChoice {
  captionStyle: CaptionStylePreset;
  titleStyle: TitleStylePreset;
  motionStyle: MotionStylePreset;
  captionColumn: CaptionSourceColumn;
  titleFontScale: number;
  captionFontScale: number;
  styleSeed: number;
  clipAudioMode: ClipAudioMode;
  qualityPreset: QualityPreset;
}

interface RenderConfirmModalProps {
  open: boolean;
  folder: string;
  manifest: VideoProjectManifest;
  savedConfig: SavedStyleConfig | null;
  hasExistingOutput: boolean;
  currentConfig: StyleChoice;
  onClose: () => void;
  onConfirm: (chosen: StyleChoice & { mode: "keep" | "new" }) => void;
}

function getCaptionLabel(v: CaptionStylePreset) {
  return CAPTION_STYLE_OPTIONS.find((o) => o.value === v)?.label ?? v;
}

function getTitleLabel(v: TitleStylePreset) {
  return TITLE_STYLE_OPTIONS.find((o) => o.value === v)?.label ?? v;
}

function getMotionLabel(v: MotionStylePreset) {
  return MOTION_STYLE_OPTIONS.find((o) => o.value === v)?.label ?? v;
}

function getColumnLabel(v: CaptionSourceColumn) {
  if (v === "auto") return "Auto Mix (Hinglish ↔ Hindi)";
  if (v === "voice_text_hindi") return "voice_text_hindi (Devanagari)";
  if (v === "title") return "title (Colab behavior)";
  return "captions (Hinglish)";
}

function clamp(v: number) {
  return Number(Math.min(MAX_FONT_SCALE, Math.max(MIN_FONT_SCALE, v)).toFixed(2));
}

export function RenderConfirmModal({
  open,
  folder,
  manifest,
  savedConfig,
  hasExistingOutput,
  currentConfig,
  onClose,
  onConfirm,
}: RenderConfirmModalProps) {
  const hasPrevious = Boolean(savedConfig) || hasExistingOutput;
  const [mode, setMode] = useState<"keep" | "new">("new");
  const [newCaptionStyle, setNewCaptionStyle] = useState<CaptionStylePreset>(
    currentConfig.captionStyle
  );
  const [newTitleStyle, setNewTitleStyle] = useState<TitleStylePreset>(
    currentConfig.titleStyle
  );
  const [newMotionStyle, setNewMotionStyle] = useState<MotionStylePreset>(
    currentConfig.motionStyle
  );
  const [newCaptionColumn, setNewCaptionColumn] = useState<CaptionSourceColumn>(
    currentConfig.captionColumn
  );
  const [newTitleFontScale, setNewTitleFontScale] = useState<number>(
    currentConfig.titleFontScale
  );
  const [newCaptionFontScale, setNewCaptionFontScale] = useState<number>(
    currentConfig.captionFontScale
  );
  const [newClipAudioMode, setNewClipAudioMode] = useState<ClipAudioMode>(
    currentConfig.clipAudioMode
  );
  const [newQualityPreset, setNewQualityPreset] = useState<QualityPreset>(
    currentConfig.qualityPreset
  );
  const [newSeed, setNewSeed] = useState<number>(currentConfig.styleSeed);

  const [rightsConfirmed, setRightsConfirmed] = useState<boolean>(false);
  const [ownerAccepted, setOwnerAccepted] = useState<boolean>(false);

  if (!open) return null;

  const prevConfig: StyleChoice = savedConfig
    ? {
        captionStyle: savedConfig.captionStyle,
        titleStyle: savedConfig.titleStyle,
        motionStyle: savedConfig.motionStyle,
        captionColumn: savedConfig.captionColumn,
        titleFontScale: savedConfig.titleFontScale,
        captionFontScale: savedConfig.captionFontScale,
        styleSeed: savedConfig.styleSeed,
        clipAudioMode: savedConfig.clipAudioMode ?? "mute",
        qualityPreset: savedConfig.qualityPreset ?? "balanced",
      }
    : {
        captionStyle: "auto",
        titleStyle: "auto",
        motionStyle: "auto",
        captionColumn: "captions",
        titleFontScale: 1,
        captionFontScale: 1,
        styleSeed: 1,
        clipAudioMode: "mute",
        qualityPreset: "balanced",
      };

  const activeChoice: StyleChoice =
    mode === "keep"
      ? prevConfig
      : {
          captionStyle: newCaptionStyle,
          titleStyle: newTitleStyle,
          motionStyle: newMotionStyle,
          captionColumn: newCaptionColumn,
          titleFontScale: newTitleFontScale,
          captionFontScale: newCaptionFontScale,
          styleSeed: newSeed,
          clipAudioMode: newClipAudioMode,
          qualityPreset: newQualityPreset,
        };

  const canConfirm = rightsConfirmed && ownerAccepted;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs">
      <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 text-slate-900 shadow-2xl">
        <div className="mb-4 flex items-start justify-between gap-4">
          <div>
            <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900">
              <Sparkles className="h-5 w-5 text-amber-500" />
              Confirm Styling &amp; Rights for{" "}
              <span className="text-rose-600">{folder}</span>
            </h2>
            <p className="mt-1 text-xs text-slate-600">
              {hasPrevious
                ? "Previous output/styling detected — choose whether to keep previous styling or apply new caption & title styling before rendering."
                : "Choose your caption styling, animated title card style, font sizes, and audio/quality options before rendering."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {hasPrevious ? (
          <div className="mb-5 grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => setMode("keep")}
              className={`rounded-xl border p-4 text-left transition ${
                mode === "keep"
                  ? "border-teal-500 bg-teal-50 ring-1 ring-teal-500/40"
                  : "border-slate-200 bg-slate-50 hover:border-slate-300"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-900">
                  Keep Previous Styling
                </span>
                {mode === "keep" ? (
                  <Check className="h-4 w-4 text-teal-600" />
                ) : null}
              </div>
              <div className="mt-2 flex flex-wrap gap-1.5 text-[11px] text-slate-700">
                <span className="rounded border border-slate-200 bg-white px-2 py-0.5">
                  Caption: {getCaptionLabel(prevConfig.captionStyle)}
                </span>
                <span className="rounded border border-slate-200 bg-white px-2 py-0.5">
                  Title: {getTitleLabel(prevConfig.titleStyle)}
                </span>
                <span className="rounded border border-slate-200 bg-white px-2 py-0.5">
                  {prevConfig.qualityPreset}
                </span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setMode("new")}
              className={`rounded-xl border p-4 text-left transition ${
                mode === "new"
                  ? "border-amber-500 bg-amber-50 ring-1 ring-amber-500/40"
                  : "border-slate-200 bg-slate-50 hover:border-slate-300"
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-900">
                  Use New Caption / Title Styling
                </span>
                {mode === "new" ? (
                  <Check className="h-4 w-4 text-amber-600" />
                ) : null}
              </div>
              <p className="mt-2 text-[11px] text-slate-600">
                Pick fresh Canva-style fonts, sizes, Fade/Slice animations, audio &amp; quality presets.
              </p>
            </button>
          </div>
        ) : null}

        <div className="grid gap-6 md:grid-cols-[1fr_200px]">
          <div className="space-y-4">
            {mode === "new" ? (
              <>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Caption Styling
                    </label>
                    <select
                      value={newCaptionStyle}
                      onChange={(e) =>
                        setNewCaptionStyle(e.target.value as CaptionStylePreset)
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-rose-500"
                    >
                      {CAPTION_STYLE_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Title Card Styling
                    </label>
                    <select
                      value={newTitleStyle}
                      onChange={(e) =>
                        setNewTitleStyle(e.target.value as TitleStylePreset)
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-rose-500"
                    >
                      {TITLE_STYLE_OPTIONS.map((o) => (
                        <option key={o.value} value={o.value}>
                          {o.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Motion Entry / Exit
                    </label>
                    <select
                      value={newMotionStyle}
                      onChange={(e) =>
                        setNewMotionStyle(e.target.value as MotionStylePreset)
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-rose-500"
                    >
                      {MOTION_STYLE_OPTIONS.map((m) => (
                        <option key={m.value} value={m.value}>
                          {m.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Bottom Caption Column
                    </label>
                    <select
                      value={newCaptionColumn}
                      onChange={(e) =>
                        setNewCaptionColumn(e.target.value as CaptionSourceColumn)
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-rose-500"
                    >
                      <option value="auto">Auto Mix (Hinglish ↔ Hindi)</option>
                      <option value="captions">captions (Hinglish)</option>
                      <option value="voice_text_hindi">
                        voice_text_hindi (Devanagari)
                      </option>
                      <option value="title">title (Colab behavior)</option>
                    </select>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Clip Original Audio
                    </label>
                    <select
                      value={newClipAudioMode}
                      onChange={(e) =>
                        setNewClipAudioMode(e.target.value as ClipAudioMode)
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-rose-500"
                    >
                      <option value="mute">Mute clip audio (voice only)</option>
                      <option value="duck">Duck under voiceover (18%)</option>
                      <option value="keep">Keep full clip audio</option>
                    </select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-700">
                      Output Quality / File Size
                    </label>
                    <select
                      value={newQualityPreset}
                      onChange={(e) =>
                        setNewQualityPreset(e.target.value as QualityPreset)
                      }
                      className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs text-slate-900 outline-none focus:border-rose-500"
                    >
                      <option value="compact">Compact (CRF 28 · smallest)</option>
                      <option value="balanced">Balanced (CRF 22 · recommended)</option>
                      <option value="high">High (CRF 18 · largest)</option>
                    </select>
                  </div>
                </div>

                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <div className="mb-1 flex items-center justify-between text-xs text-slate-700">
                      <span>Title Font Size</span>
                      <span className="font-mono font-semibold text-amber-700">
                        {Math.round(newTitleFontScale * 100)}%
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setNewTitleFontScale((v) => clamp(v - 0.1))}
                        className="rounded border border-slate-300 bg-slate-50 px-2 py-0.5 text-xs text-slate-700 hover:bg-slate-200"
                      >
                        −
                      </button>
                      <input
                        type="range"
                        min={MIN_FONT_SCALE}
                        max={MAX_FONT_SCALE}
                        step="0.05"
                        value={newTitleFontScale}
                        onChange={(e) =>
                          setNewTitleFontScale(Number.parseFloat(e.target.value))
                        }
                        className="w-full accent-amber-500"
                      />
                      <button
                        type="button"
                        onClick={() => setNewTitleFontScale((v) => clamp(v + 0.1))}
                        className="rounded border border-slate-300 bg-slate-50 px-2 py-0.5 text-xs text-slate-700 hover:bg-slate-200"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  <div>
                    <div className="mb-1 flex items-center justify-between text-xs text-slate-700">
                      <span>Caption Font Size</span>
                      <span className="font-mono font-semibold text-teal-700">
                        {Math.round(newCaptionFontScale * 100)}%
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setNewCaptionFontScale((v) => clamp(v - 0.1))}
                        className="rounded border border-slate-300 bg-slate-50 px-2 py-0.5 text-xs text-slate-700 hover:bg-slate-200"
                      >
                        −
                      </button>
                      <input
                        type="range"
                        min={MIN_FONT_SCALE}
                        max={MAX_FONT_SCALE}
                        step="0.05"
                        value={newCaptionFontScale}
                        onChange={(e) =>
                          setNewCaptionFontScale(Number.parseFloat(e.target.value))
                        }
                        className="w-full accent-teal-600"
                      />
                      <button
                        type="button"
                        onClick={() => setNewCaptionFontScale((v) => clamp(v + 0.1))}
                        className="rounded border border-slate-300 bg-slate-50 px-2 py-0.5 text-xs text-slate-700 hover:bg-slate-200"
                      >
                        +
                      </button>
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setNewCaptionStyle("auto");
                    setNewTitleStyle("auto");
                    setNewMotionStyle("auto");
                    setNewCaptionColumn("auto");
                    setNewSeed((s) => s + 1);
                  }}
                  className="inline-flex items-center gap-2 rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 transition hover:bg-amber-100"
                >
                  <Shuffle className="h-3.5 w-3.5" />
                  Randomize All Scenes (Auto Mix every other scene)
                </button>
              </>
            ) : (
              <div className="space-y-2 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-700">
                <p className="font-semibold text-teal-700">
                  Re-using saved styling for {folder}:
                </p>
                <p>• Caption: <strong>{getCaptionLabel(prevConfig.captionStyle)}</strong></p>
                <p>• Title: <strong>{getTitleLabel(prevConfig.titleStyle)}</strong></p>
                <p>• Motion: <strong>{getMotionLabel(prevConfig.motionStyle)}</strong></p>
                <p>• Column: <strong>{getColumnLabel(prevConfig.captionColumn)}</strong></p>
                <p>
                  • Audio: <strong>{prevConfig.clipAudioMode}</strong> · Quality:{" "}
                  <strong>{prevConfig.qualityPreset}</strong>
                </p>
              </div>
            )}
          </div>

          <div className="flex flex-col items-center justify-center rounded-xl border border-slate-200 bg-slate-50 p-3">
            <StylePreviewCard
              manifest={manifest}
              captionStyle={activeChoice.captionStyle}
              titleStyle={activeChoice.titleStyle}
              motionStyle={activeChoice.motionStyle}
              titleFontScale={activeChoice.titleFontScale}
              captionFontScale={activeChoice.captionFontScale}
              captionColumn={activeChoice.captionColumn}
              label="Live Render Snapshot"
            />
          </div>
        </div>

        {/* Mandatory Ownership & Rights Gate */}
        <div className="mt-5 space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950">
          <div className="flex items-center gap-2 font-semibold text-amber-800">
            <ShieldAlert className="h-4 w-4" />
            Required Owner Consent (logged to .consent-log.json)
          </div>
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              checked={rightsConfirmed}
              onChange={(e) => setRightsConfirmed(e.target.checked)}
              className="mt-0.5 accent-amber-600"
            />
            <span>
              I confirm I own or hold valid rights/licenses to all clips, narration, scripts, images, and music in this project.
            </span>
          </label>
          <label className="flex items-start gap-2">
            <input
              type="checkbox"
              checked={ownerAccepted}
              onChange={(e) => setOwnerAccepted(e.target.checked)}
              className="mt-0.5 accent-amber-600"
            />
            <span>
              I accept sole responsibility for this video and any copyright, likeness, or platform-policy violations.
            </span>
          </label>
        </div>

        <div className="mt-5 flex items-center justify-end gap-3 border-t border-slate-200 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!canConfirm}
            onClick={() =>
              onConfirm({
                ...activeChoice,
                mode,
              })
            }
            className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-rose-600 to-amber-500 px-5 py-2 text-sm font-semibold text-white shadow-md transition hover:from-rose-700 hover:to-amber-600 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Film className="h-4 w-4" />
            {mode === "keep"
              ? "Render with Previous Styling"
              : "Apply New Styling & Render"}
          </button>
        </div>
      </div>
    </div>
  );
}
