"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  Check,
  ChevronDown,
  ChevronUp,
  Copy,
  Film,
  Lock,
  Sparkles,
  SunMoon,
} from "lucide-react";
import type { MasterPlanData, StoryboardScene } from "@/lib/types";

interface MasterPlanCardProps {
  folder: string;
  masterPlan: MasterPlanData;
  scenes: StoryboardScene[];
  primaryRefFile: string | null;
  primaryRefKind: "image" | "video" | null;
  refBust: number;
  onUpdateCharacterLock: (nextText: string) => void;
  onApplyLockToAllScenes: (lockText: string) => void;
  onCopyAllScenePrompts: () => void;
  onCopyUnifiedPrompt: () => void;
}

export function MasterPlanCard({
  folder,
  masterPlan,
  scenes,
  primaryRefFile,
  primaryRefKind,
  refBust,
  onUpdateCharacterLock,
  onApplyLockToAllScenes,
  onCopyAllScenePrompts,
  onCopyUnifiedPrompt,
}: MasterPlanCardProps) {
  const [expanded, setExpanded] = useState(true);
  const [copiedUnified, setCopiedUnified] = useState(false);
  const [copiedShots, setCopiedShots] = useState(false);

  const refUrl = primaryRefFile
    ? `/api/media?folder=${encodeURIComponent(folder)}&file=${encodeURIComponent(primaryRefFile)}&v=${refBust}`
    : null;

  const avgSec =
    scenes.length > 0
      ? Math.round(masterPlan.totalDurationSec / scenes.length)
      : 5;

  return (
    <section className="overflow-hidden rounded-2xl border border-indigo-200 bg-white shadow-xs">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-indigo-100 bg-gradient-to-r from-indigo-50 via-white to-rose-50 px-5 py-3">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="flex items-center gap-2 text-left"
        >
          <Sparkles className="h-4 w-4 text-indigo-600" />
          <span className="text-sm font-bold text-slate-900">
            Master Plan &amp; Character Lock
          </span>
          <span className="rounded-full border border-indigo-200 bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-800">
            {masterPlan.totalDurationSec}s · {scenes.length} × {avgSec}s · 9:16
          </span>
          {masterPlan.analyzedRefFile ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700">
              <Lock className="h-2.5 w-2.5" />
              Vision-Verified from {masterPlan.analyzedRefFile}
            </span>
          ) : null}
          {expanded ? (
            <ChevronUp className="h-4 w-4 text-slate-500" />
          ) : (
            <ChevronDown className="h-4 w-4 text-slate-500" />
          )}
        </button>

        {/* External Prompt Export Buttons (for Veo / Kling / Runway / Gemini Web) */}
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              onCopyUnifiedPrompt();
              setCopiedUnified(true);
              setTimeout(() => setCopiedUnified(false), 2000);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
          >
            {copiedUnified ? (
              <Check className="h-3.5 w-3.5 text-emerald-600" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            {copiedUnified ? "Copied Master Prompt" : "Copy Unified Master Prompt"}
          </button>
          <button
            type="button"
            onClick={() => {
              onCopyAllScenePrompts();
              setCopiedShots(true);
              setTimeout(() => setCopiedShots(false), 2000);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-slate-700"
          >
            {copiedShots ? (
              <Check className="h-3.5 w-3.5 text-emerald-400" />
            ) : (
              <Copy className="h-3.5 w-3.5" />
            )}
            {copiedShots
              ? `Copied ${scenes.length}×${avgSec}s Prompts!`
              : `Copy All ${scenes.length}×${avgSec}s Prompts`}
          </button>
        </div>
      </div>

      {expanded ? (
        <div className="space-y-4 p-5">
          {/* Conflict Alert Strip (text vs attached reference photo!) */}
          {masterPlan.conflictsFound && masterPlan.conflictsFound.length > 0 ? (
            <div className="rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-xs text-amber-950">
              <div className="flex items-center gap-2 font-bold text-amber-900">
                <AlertTriangle className="h-4 w-4 text-amber-600" />
                Reference vs. Text Conflict Detected — Locked to Attached Reference
              </div>
              <ul className="mt-1.5 list-disc space-y-1 pl-5 text-[11px] text-amber-900">
                {masterPlan.conflictsFound.map((c, i) => (
                  <li key={i}>{c}</li>
                ))}
              </ul>
              <p className="mt-1.5 text-[10px] text-amber-800">
                All shot prompts below follow the locked Character Lock sheet. Edit it below and click <strong>Apply to All Prompts</strong> if you prefer different colors.
              </p>
            </div>
          ) : null}

          <div className="grid gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
            {/* Character Lock Sheet (with reference thumbnail) */}
            <div className="flex gap-3 rounded-xl border border-indigo-200 bg-indigo-50/40 p-3.5">
              {refUrl ? (
                <div className="h-24 w-16 shrink-0 overflow-hidden rounded-lg border border-indigo-200 bg-slate-900 shadow-xs">
                  {primaryRefKind === "video" ? (
                    <video
                      src={refUrl}
                      muted
                      playsInline
                      loop
                      autoPlay
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <img
                      src={refUrl}
                      alt="Locked primary character"
                      className="h-full w-full object-cover"
                    />
                  )}
                </div>
              ) : null}
              <div className="min-w-0 flex-1 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-xs font-bold text-indigo-950">
                    <Lock className="h-3.5 w-3.5 text-indigo-600" />
                    Character Lock (Applied to Every Scene)
                  </span>
                  <button
                    type="button"
                    onClick={() =>
                      onApplyLockToAllScenes(masterPlan.characterLockDetected)
                    }
                    className="rounded-md border border-indigo-300 bg-white px-2 py-0.5 text-[10px] font-semibold text-indigo-700 hover:bg-indigo-100"
                  >
                    Stamp to All Scene Prompts
                  </button>
                </div>
                <textarea
                  rows={3}
                  value={masterPlan.characterLockDetected}
                  onChange={(e) => onUpdateCharacterLock(e.target.value)}
                  className="w-full rounded-lg border border-indigo-200 bg-white px-2.5 py-1.5 text-xs leading-relaxed text-slate-900 outline-none focus:border-indigo-500"
                />
              </div>
            </div>

            {/* Global Style & Lighting Arc */}
            <div className="space-y-2.5 rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 text-xs">
              <div>
                <div className="flex items-center gap-1.5 font-bold text-slate-800">
                  <Film className="h-3.5 w-3.5 text-rose-600" />
                  Global Format &amp; Art Style
                </div>
                <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">
                  {masterPlan.formatAndStyle || "9:16 vertical cinematic sequence"}
                </p>
              </div>
              {masterPlan.lightingProgression ? (
                <div>
                  <div className="flex items-center gap-1.5 font-bold text-slate-800">
                    <SunMoon className="h-3.5 w-3.5 text-amber-600" />
                    Lighting &amp; Atmosphere Progression
                  </div>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-slate-600">
                    {masterPlan.lightingProgression}
                  </p>
                </div>
              ) : null}
              {masterPlan.animationCues ? (
                <div className="border-t border-slate-200 pt-2 text-[10px] text-slate-500">
                  <strong>Animation &amp; Consistency Cues:</strong> {masterPlan.animationCues}
                </div>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </section>
  );
}
