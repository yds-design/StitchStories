"use client";

import React, { useRef } from "react";
import {
  Check,
  Image as ImageIcon,
  Loader2,
  Lock,
  Save,
  Upload,
  UserCheck,
  Video,
  X,
} from "lucide-react";

interface CharacterRefCardProps {
  folder: string;
  primaryRefFile: string | null;
  primaryRefKind: "image" | "video" | null;
  characterLockNote: string;
  onChangeNote: (val: string) => void;
  onSaveNote: () => void;
  savingNote: boolean;
  noteSaved: boolean;
  uploading: boolean;
  onUploadPrimary: (file: File) => void;
  onRemovePrimary: () => void;
  mediaBust: number;
  aiSceneCount: number;
  overrideCount: number;
}

export function CharacterRefCard({
  folder,
  primaryRefFile,
  primaryRefKind,
  characterLockNote,
  onChangeNote,
  onSaveNote,
  savingNote,
  noteSaved,
  uploading,
  onUploadPrimary,
  onRemovePrimary,
  mediaBust,
  aiSceneCount,
  overrideCount,
}: CharacterRefCardProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const usingPrimaryCount = Math.max(0, aiSceneCount - overrideCount);
  const mediaUrl = primaryRefFile
    ? `/api/media?folder=${encodeURIComponent(folder)}&file=${encodeURIComponent(primaryRefFile)}&v=${mediaBust}`
    : null;

  return (
    <div className="space-y-3 rounded-2xl border border-indigo-200 bg-gradient-to-b from-indigo-50/60 to-white p-4 shadow-xs">
      <input
        ref={inputRef}
        type="file"
        accept="image/*,video/*,.png,.jpg,.jpeg,.webp,.mp4,.mov,.webm,.mkv,.m4v"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onUploadPrimary(f);
          if (inputRef.current) inputRef.current.value = "";
        }}
      />

      <div className="flex items-start justify-between gap-2">
        <div>
          <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
            <UserCheck className="h-4 w-4 text-indigo-600" />
            Primary Character Reference
          </h3>
          <p className="mt-0.5 text-[11px] leading-snug text-slate-600">
            Source of truth for all AI scenes — face, body, outfit &amp; lighting stay consistent unless overridden per scene.
          </p>
        </div>
        {primaryRefFile ? (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full border border-indigo-200 bg-indigo-100 px-2 py-0.5 text-[10px] font-bold text-indigo-800">
            <Lock className="h-2.5 w-2.5" />
            Locked
          </span>
        ) : (
          <span className="shrink-0 rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-500">
            Optional
          </span>
        )}
      </div>

      {primaryRefFile && mediaUrl ? (
        <div className="flex items-center gap-3 rounded-xl border border-indigo-200 bg-white p-2.5">
          <div className="relative h-20 w-14 shrink-0 overflow-hidden rounded-lg border border-slate-200 bg-slate-900">
            {primaryRefKind === "video" ? (
              <video
                src={mediaUrl}
                muted
                playsInline
                autoPlay
                loop
                className="h-full w-full object-cover"
              />
            ) : (
              <img
                src={mediaUrl}
                alt="Primary character reference"
                className="h-full w-full object-cover"
              />
            )}
          </div>

          <div className="min-w-0 flex-1 space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-slate-900">
              {primaryRefKind === "video" ? (
                <Video className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
              ) : (
                <ImageIcon className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
              )}
              <span className="truncate">{primaryRefFile}</span>
            </div>

            {aiSceneCount > 0 ? (
              <div className="flex flex-wrap gap-1 text-[10px] font-medium">
                <span className="rounded bg-indigo-50 px-1.5 py-0.5 text-indigo-700 border border-indigo-200">
                  {usingPrimaryCount} using Primary
                </span>
                {overrideCount > 0 ? (
                  <span className="rounded bg-amber-50 px-1.5 py-0.5 text-amber-800 border border-amber-200">
                    {overrideCount} overridden
                  </span>
                ) : null}
              </div>
            ) : (
              <p className="text-[10px] text-slate-500">
                {primaryRefKind === "video"
                  ? "Video ref: sends clip for AI Video & auto-extracts 1 keyframe for AI Image."
                  : "Applied automatically to every AI Image & AI Video scene."}
              </p>
            )}

            <div className="flex items-center gap-1.5 pt-0.5">
              <button
                type="button"
                disabled={uploading}
                onClick={() => inputRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-2 py-1 text-[10px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                {uploading ? (
                  <Loader2 className="h-2.5 w-2.5 animate-spin" />
                ) : (
                  <Upload className="h-2.5 w-2.5" />
                )}
                Replace
              </button>
              <button
                type="button"
                disabled={uploading}
                onClick={onRemovePrimary}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[10px] font-medium text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
              >
                <X className="h-2.5 w-2.5" />
                Remove
              </button>
            </div>
          </div>
        </div>
      ) : (
        <button
          type="button"
          disabled={uploading}
          onClick={() => inputRef.current?.click()}
          className="flex w-full flex-col items-center justify-center gap-1.5 rounded-xl border-2 border-dashed border-indigo-300 bg-white px-3 py-4 text-center transition hover:border-indigo-500 hover:bg-indigo-50/40 disabled:opacity-50"
        >
          {uploading ? (
            <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
          ) : (
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-100 text-indigo-600">
              <Upload className="h-4 w-4" />
            </div>
          )}
          <span className="text-xs font-semibold text-slate-800">
            {uploading ? "Uploading reference…" : "Upload Primary Image or Video"}
          </span>
          <span className="text-[10px] text-slate-500">
            .png · .jpg · .webp · .mp4 · .mov — auto-locked for all scenes
          </span>
        </button>
      )}

      {/* Compact Character & Art Direction Lock Note */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-medium text-slate-700">
            Character &amp; Style Lock Note
          </span>
          <span className="font-mono text-[10px] text-slate-400">
            {characterLockNote.length}/180
          </span>
        </div>
        <div className="flex gap-1.5">
          <input
            type="text"
            maxLength={180}
            value={characterLockNote}
            onChange={(e) => onChangeNote(e.target.value)}
            onBlur={onSaveNote}
            placeholder="e.g. Same 5yr girl in yellow kurta, warm sunlight, soft 3D"
            className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] text-slate-900 outline-none focus:border-indigo-500"
          />
          <button
            type="button"
            disabled={savingNote}
            onClick={onSaveNote}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
            title="Save character lock note"
          >
            {savingNote ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : noteSaved ? (
              <Check className="h-3 w-3 text-emerald-600" />
            ) : (
              <Save className="h-3 w-3" />
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
