"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  Download,
  ExternalLink,
  Loader2,
  Save,
  ShieldCheck,
  Sparkles,
  Upload,
  X,
} from "lucide-react";

import { YouTubeGrowthPanel } from "./YouTubeGrowthPanel";

interface QuotaSnapshot {
  dateIst: string;
  uploads: number;
  uploadCap: number;
  sharedUnits: number;
  sharedCap: number;
}

interface DraftState {
  title: string;
  description: string;
  tags: string;
  madeForKids: "unset" | "true" | "false";
  privacy: "private" | "unlisted" | "public";
  scheduleLocal: string;
  categoryId: string;
  language: "hi" | "en";
  playlistId: string;
}

interface YouTubeStatus {
  folder: string;
  expectedHandle: string;
  clientSecretExists: boolean;
  tokenExists: boolean;
  finalVideoExists: boolean;
  finalVideoSizeMB: number | null;
  finalVideoRelPath: string;
  statsCsvExists: boolean;
  quota: QuotaSnapshot;
  draft: DraftState;
}

interface YouTubePublishTabProps {
  folder: string;
  sceneTitles?: string[];
}

const EMPTY_DRAFT: DraftState = {
  title: "",
  description: "",
  tags: "IndianTravelTots,Shorts",
  madeForKids: "unset",
  privacy: "private",
  scheduleLocal: "",
  categoryId: "22",
  language: "hi",
  playlistId: "",
};

export function YouTubePublishTab({ folder, sceneTitles = [] }: YouTubePublishTabProps) {
  const [subTab, setSubTab] = useState<"publish" | "growth">("publish");
  const [status, setStatus] = useState<YouTubeStatus | null>(null);
  const [draft, setDraft] = useState<DraftState>(EMPTY_DRAFT);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [busyAction, setBusyAction] = useState<
    "verify" | "stats" | "dry_run" | "upload" | null
  >(null);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmInput, setConfirmInput] = useState("");
  const [result, setResult] = useState<{
    ok: boolean;
    label: string;
    output: string;
    videoUrl?: string | null;
    logUrl?: string | null;
    logFile?: string | null;
  } | null>(null);

  const loadStatus = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(
        `/api/youtube/publish?folder=${encodeURIComponent(folder)}`,
        { cache: "no-store" }
      );
      if (!res.ok) return;
      const data = (await res.json()) as YouTubeStatus;
      setStatus(data);
      setDraft({
        ...EMPTY_DRAFT,
        ...(data.draft ?? {}),
      });
    } finally {
      setLoading(false);
    }
  }, [folder]);

  useEffect(() => {
    setResult(null);
    setConfirmOpen(false);
    setConfirmInput("");
    void loadStatus();
  }, [loadStatus]);

  const handleSaveDraft = async () => {
    setSaving(true);
    setResult(null);
    try {
      const res = await fetch("/api/youtube/publish", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ folder, draft }),
      });
      const data = await res.json();
      if (!res.ok) {
        setResult({
          ok: false,
          label: "Save Failed",
          output: data.error || `HTTP ${res.status}`,
        });
      } else {
        setResult({
          ok: true,
          label: "Draft Saved",
          output: `Saved YouTube metadata draft to content/${folder}/youtube-meta.json.`,
        });
      }
    } catch (err) {
      setResult({
        ok: false,
        label: "Save Failed",
        output: err instanceof Error ? err.message : "Network error",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleAction = async (
    action: "verify" | "stats" | "upload",
    mode: "dry_run" | "upload" = "dry_run",
    confirmText?: string
  ) => {
    setBusyAction(action === "upload" ? mode : action);
    setResult(null);
    try {
      const res = await fetch("/api/youtube/publish", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          folder,
          action,
          mode,
          confirmText,
          draft,
        }),
      });
      const data = await res.json();
      if (data.quota) {
        setStatus((prev) => (prev ? { ...prev, quota: data.quota } : prev));
      }
      if (!res.ok || !data.ok) {
        setResult({
          ok: false,
          label:
            action === "verify"
              ? "Channel Verification Failed"
              : action === "stats"
              ? "Stats Export Failed"
              : mode === "dry_run"
              ? "Dry-Run Failed"
              : "Upload Failed",
          output: data.output || data.error || `HTTP ${res.status}`,
          logUrl: data.logUrl ?? null,
          logFile: data.logFile ?? null,
        });
      } else {
        if (action === "stats") {
          setStatus((prev) => (prev ? { ...prev, statsCsvExists: true } : prev));
        }
        setResult({
          ok: true,
          label:
            action === "verify"
              ? "Channel Lock Verified"
              : action === "stats"
              ? "Stats Exported to data/channel_stats.csv"
              : mode === "dry_run"
              ? "Dry-Run Passed (0 YouTube Writes)"
              : "Uploaded to @IndianTravelTots!",
          output: data.output || "Completed.",
          videoUrl: data.videoUrl ?? null,
        });
      }
    } catch (err) {
      setResult({
        ok: false,
        label: "Request Error",
        output: err instanceof Error ? err.message : "Network error",
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleAutoFill = () => {
    const cleanFolder = folder.replace(/[-_]+/g, " ").trim();
    const hook = sceneTitles.slice(0, 3).filter(Boolean).join(" · ");
    const tagSlug = cleanFolder.replace(/[^a-zA-Z0-9]/g, "");
    setDraft((prev) => ({
      ...prev,
      title: prev.title.trim() || `${cleanFolder} Adventure!`.slice(0, 58),
      description:
        prev.description.trim() ||
        `${hook ? `${hook}\n\n` : ""}Watch this fun vertical short from ${cleanFolder}! Created with StitchStories.\n\n#IndianTravelTots #Shorts${
          tagSlug ? ` #${tagSlug}` : ""
        }`,
      tags:
        prev.tags.trim() && prev.tags !== "IndianTravelTots,Shorts"
          ? prev.tags
          : `IndianTravelTots, ${tagSlug || "IndiaTravel"}, KidsShorts, TravelStories, Shorts`,
    }));
  };

  const titleLen = draft.title.length;
  const tagList = draft.tags
    .split(",")
    .map((t) => t.trim())
    .filter(Boolean);
  const canUpload =
    Boolean(status?.tokenExists) &&
    Boolean(status?.finalVideoExists) &&
    Boolean(draft.title.trim()) &&
    titleLen <= 100 &&
    tagList.length <= 15 &&
    (draft.madeForKids === "true" || draft.madeForKids === "false");

  return (
    <div className="space-y-4">
      {/* Sub-view Switcher: Publish & Schedule | Channel Stats & Growth */}
      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 pb-2.5">
        <button
          type="button"
          onClick={() => setSubTab("publish")}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-semibold transition ${
            subTab === "publish"
              ? "bg-rose-600 text-white shadow-xs"
              : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          }`}
        >
          <Upload className="h-3 w-3" />
          Publish &amp; Schedule
        </button>
        <button
          type="button"
          onClick={() => setSubTab("growth")}
          className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-[11px] font-semibold transition ${
            subTab === "growth"
              ? "bg-indigo-600 text-white shadow-xs"
              : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          }`}
        >
          <BarChart3 className="h-3 w-3" />
          Channel Stats &amp; Growth
        </button>
      </div>

      {subTab === "growth" ? (
        <YouTubeGrowthPanel />
      ) : (
        <>
      {/* Status & Channel Lock Strip */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2">
        <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
          <span className="font-bold text-slate-800">@IndianTravelTots</span>
          <span
            className={`rounded-full border px-2 py-0.5 font-medium ${
              status?.clientSecretExists
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : "border-red-200 bg-red-50 text-red-700"
            }`}
          >
            {status?.clientSecretExists ? "✓ client_secret" : "✗ client_secret missing"}
          </span>
          <span
            className={`rounded-full border px-2 py-0.5 font-medium ${
              status?.tokenExists
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : "border-amber-200 bg-amber-50 text-amber-800"
            }`}
          >
            {status?.tokenExists ? "✓ OAuth token" : "Sign-in needed"}
          </span>
          <span
            className={`rounded-full border px-2 py-0.5 font-medium ${
              status?.finalVideoExists
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : "border-amber-200 bg-amber-50 text-amber-800"
            }`}
          >
            {status?.finalVideoExists
              ? `✓ MP4 (${status.finalVideoSizeMB ?? "?"} MB)`
              : "Render MP4 first"}
          </span>
          {status?.quota ? (
            <span className="rounded-full border border-slate-200 bg-white px-2 py-0.5 font-mono text-[10px] text-slate-600">
              Quota: {status.quota.uploads}/{status.quota.uploadCap} up ·{" "}
              {status.quota.sharedUnits}/{status.quota.sharedCap} units
            </span>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            disabled={busyAction !== null || !status?.tokenExists}
            onClick={() => void handleAction("verify")}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            {busyAction === "verify" ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <ShieldCheck className="h-3 w-3 text-emerald-600" />
            )}
            Verify Channel
          </button>
          <button
            type="button"
            disabled={busyAction !== null || !status?.tokenExists}
            onClick={() => void handleAction("stats")}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            {busyAction === "stats" ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <BarChart3 className="h-3 w-3 text-indigo-600" />
            )}
            Export Stats CSV
          </button>
        </div>
      </div>

      {loading ? (
        <div className="flex items-center gap-2 py-4 text-xs text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading YouTube status &amp; draft…
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2">
          {/* Left: Title, Description, Tags */}
          <div className="space-y-2.5">
            <div>
              <div className="mb-1 flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-700">YouTube Title</span>
                <span
                  className={`rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                    titleLen > 100
                      ? "bg-red-100 text-red-700"
                      : titleLen > 60
                      ? "bg-amber-100 text-amber-800"
                      : "bg-emerald-100 text-emerald-800"
                  }`}
                >
                  {titleLen}/60 rec · 100 max
                </span>
              </div>
              <input
                type="text"
                maxLength={100}
                value={draft.title}
                onChange={(e) => setDraft((p) => ({ ...p, title: e.target.value }))}
                placeholder="Catchy hook under 60 chars (e.g. Rainy Day Puddle Walk!)"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/15"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-700">Description</span>
                <span className="font-mono text-[10px] text-slate-400">
                  {draft.description.length}/5000
                </span>
              </div>
              <textarea
                rows={4}
                maxLength={5000}
                value={draft.description}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, description: e.target.value }))
                }
                placeholder="3-second hook summary, credits, hashtags (#IndianTravelTots #Shorts)..."
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs leading-relaxed text-slate-900 outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-500/15"
              />
            </div>

            <div>
              <div className="mb-1 flex items-center justify-between text-[11px]">
                <span className="font-semibold text-slate-700">
                  Tags (comma-separated, 5 targeted recommended)
                </span>
                <span
                  className={`font-mono text-[10px] font-semibold ${
                    tagList.length > 15
                      ? "text-red-600"
                      : tagList.length > 5
                      ? "text-amber-700"
                      : "text-slate-500"
                  }`}
                >
                  {tagList.length}/15
                </span>
              </div>
              <input
                type="text"
                value={draft.tags}
                onChange={(e) => setDraft((p) => ({ ...p, tags: e.target.value }))}
                placeholder="IndianTravelTots, KidsTravel, Mumbai, Shorts"
                className="w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-900 outline-none focus:border-rose-500"
              />
              {tagList.length > 0 ? (
                <div className="mt-1.5 flex flex-wrap gap-1">
                  {tagList.slice(0, 15).map((tag) => (
                    <span
                      key={tag}
                      className="rounded-md border border-slate-200 bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-700"
                    >
                      #{tag}
                    </span>
                  ))}
                </div>
              ) : null}
            </div>
          </div>

          {/* Right: COPPA, Privacy, IST Schedule, Category & Actions */}
          <div className="space-y-2.5">
            <div>
              <span className="text-[11px] font-semibold text-slate-700">
                Audience / COPPA (required)*
              </span>
              <div className="mt-1 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setDraft((p) => ({ ...p, madeForKids: "true" }))}
                  className={`rounded-lg border px-2.5 py-1.5 text-left text-[11px] transition ${
                    draft.madeForKids === "true"
                      ? "border-emerald-500 bg-emerald-50 font-semibold text-emerald-900 ring-1 ring-emerald-500/30"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  Yes · Made for Kids
                </button>
                <button
                  type="button"
                  onClick={() => setDraft((p) => ({ ...p, madeForKids: "false" }))}
                  className={`rounded-lg border px-2.5 py-1.5 text-left text-[11px] transition ${
                    draft.madeForKids === "false"
                      ? "border-indigo-500 bg-indigo-50 font-semibold text-indigo-900 ring-1 ring-indigo-500/30"
                      : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  No · Parents / General
                </button>
              </div>
              {draft.madeForKids === "unset" ? (
                <p className="mt-1 text-[10px] font-medium text-amber-700">
                  Explicitly choose one before uploading.
                </p>
              ) : null}
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <label className="text-[11px] font-semibold text-slate-700">
                Privacy
                <select
                  value={draft.scheduleLocal ? "private" : draft.privacy}
                  disabled={Boolean(draft.scheduleLocal)}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      privacy: e.target.value as DraftState["privacy"],
                    }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 disabled:bg-slate-100"
                >
                  <option value="private">Private (safest)</option>
                  <option value="unlisted">Unlisted</option>
                  <option value="public">Public</option>
                </select>
              </label>

              <label className="text-[11px] font-semibold text-slate-700">
                Schedule (IST +05:30)
                <input
                  type="datetime-local"
                  value={draft.scheduleLocal}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, scheduleLocal: e.target.value }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-[11px] text-slate-800"
                />
              </label>
            </div>

            <div className="grid grid-cols-3 gap-2">
              <label className="col-span-2 text-[11px] font-semibold text-slate-700">
                Category
                <select
                  value={draft.categoryId}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, categoryId: e.target.value }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-800"
                >
                  <option value="22">22 · People &amp; Blogs</option>
                  <option value="19">19 · Travel &amp; Events</option>
                  <option value="1">1 · Film &amp; Animation</option>
                  <option value="24">24 · Entertainment</option>
                </select>
              </label>

              <label className="text-[11px] font-semibold text-slate-700">
                Language
                <select
                  value={draft.language}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      language: e.target.value as "hi" | "en",
                    }))
                  }
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-800"
                >
                  <option value="hi">Hindi (hi)</option>
                  <option value="en">English (en)</option>
                </select>
              </label>
            </div>

            <label className="block text-[11px] font-semibold text-slate-700">
              Playlist ID (optional)
              <input
                type="text"
                value={draft.playlistId}
                onChange={(e) =>
                  setDraft((p) => ({ ...p, playlistId: e.target.value }))
                }
                placeholder="PL..."
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono text-slate-800"
              />
            </label>

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <button
                type="button"
                onClick={handleAutoFill}
                className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-800 hover:bg-indigo-100"
              >
                <Sparkles className="h-3 w-3" />
                Auto-Fill Draft
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveDraft()}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
              >
                {saving ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Save className="h-3 w-3" />
                )}
                Save Draft
              </button>
              <button
                type="button"
                disabled={busyAction !== null || !canUpload}
                onClick={() => void handleAction("upload", "dry_run")}
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
              >
                {busyAction === "dry_run" ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <ShieldCheck className="h-3 w-3" />
                )}
                Dry Run (₹0)
              </button>
              <button
                type="button"
                disabled={busyAction !== null || !canUpload}
                onClick={() => {
                  setConfirmInput("");
                  setConfirmOpen(true);
                }}
                className="inline-flex items-center gap-1 rounded-lg bg-red-600 px-3 py-1.5 text-[11px] font-semibold text-white shadow-xs hover:bg-red-700 disabled:opacity-50"
              >
                {busyAction === "upload" ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Upload className="h-3 w-3" />
                )}
                Upload to YouTube
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Human-in-the-Loop Confirmation Gate */}
      {confirmOpen ? (
        <div className="rounded-xl border-2 border-red-300 bg-red-50 p-3.5 text-xs text-red-950 space-y-2.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <div>
                <div className="font-bold text-red-900">
                  Confirm Live Upload to @IndianTravelTots
                </div>
                <p className="mt-0.5 text-[11px]">
                  File: <code className="font-mono">{status?.finalVideoRelPath}</code> (
                  {status?.finalVideoSizeMB ?? "?"} MB) · Privacy:{" "}
                  <strong>{draft.scheduleLocal ? "private (scheduled IST)" : draft.privacy}</strong> ·
                  Made for Kids: <strong>{draft.madeForKids}</strong>
                  {draft.scheduleLocal ? ` · Schedule: ${draft.scheduleLocal}:00+05:30` : ""}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setConfirmOpen(false)}
              className="rounded p-1 text-red-600 hover:bg-red-100"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={confirmInput}
              onChange={(e) => setConfirmInput(e.target.value)}
              placeholder='Type YES to confirm'
              className="w-44 rounded-lg border border-red-300 bg-white px-2.5 py-1.5 text-xs font-mono font-bold text-slate-900 outline-none focus:border-red-600"
            />
            <button
              type="button"
              disabled={confirmInput !== "YES" || busyAction !== null}
              onClick={() => {
                setConfirmOpen(false);
                void handleAction("upload", "upload", confirmInput);
              }}
              className="rounded-lg bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700 disabled:opacity-40"
            >
              Confirm Live Upload
            </button>
            <button
              type="button"
              onClick={() => setConfirmOpen(false)}
              className="rounded-lg border border-red-200 bg-white px-3 py-1.5 text-xs font-semibold text-red-800 hover:bg-red-100"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      {/* Result Output Box */}
      {result ? (
        <div
          className={`rounded-xl border p-3 text-xs space-y-2 ${
            result.ok
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-900"
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 font-bold">
              {result.ok ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              ) : (
                <AlertTriangle className="h-4 w-4 text-red-600" />
              )}
              <span>{result.label}</span>
            </div>
            <div className="flex items-center gap-2">
              {result.videoUrl ? (
                <a
                  href={result.videoUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 rounded-lg bg-emerald-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-emerald-700"
                >
                  Open on YouTube
                  <ExternalLink className="h-3 w-3" />
                </a>
              ) : null}
              {result.logUrl ? (
                <a
                  href={result.logUrl}
                  download={result.logFile || "youtube-error.log"}
                  className="inline-flex items-center gap-1 rounded-lg bg-red-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-800"
                >
                  <Download className="h-3 w-3" />
                  Download Log
                </a>
              ) : null}
            </div>
          </div>
          <pre className="max-h-40 overflow-auto whitespace-pre-wrap rounded-lg border border-black/10 bg-white/80 p-2 font-mono text-[10px] text-slate-800">
            {result.output}
          </pre>
        </div>
      ) : null}
        </>
      )}
    </div>
  );
}
