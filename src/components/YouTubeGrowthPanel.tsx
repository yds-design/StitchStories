"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  BarChart3,
  CheckCircle2,
  ExternalLink,
  Loader2,
  MessageSquare,
  Pencil,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";

interface ChannelVideoRow {
  video_id: string;
  title: string;
  published_at: string;
  privacy_status: string;
  made_for_kids: string;
  duration: string;
  views: number;
  likes: number;
  comments: number;
}

interface CommentThread {
  thread_id: string;
  parent_id: string;
  video_id: string;
  author: string;
  text: string;
  like_count: number;
  published_at: string;
  reply_count: number;
}

function formatIsoDuration(iso: string): string {
  const m = iso.match(/PT(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return iso || "—";
  const mins = Number(m[1] || 0);
  const secs = Number(m[2] || 0);
  return mins > 0 ? `${mins}m ${secs}s` : `${secs}s`;
}

function suggestCtrTitles(currentTitle: string): string[] {
  const base = currentTitle.trim();
  const isDateOnly = /^\d{1,2}\s+[A-Za-z]+\s+\d{4}$/.test(base);
  if (isDateOnly) {
    return [
      "Little Explorers Big Day Out! #Shorts",
      "Wait Until the End! Cozy Day Walk #Shorts",
      "Cutest Travel Moment of the Day! #Shorts",
    ];
  }
  return [
    `${base} — Wait Till the End!`.slice(0, 60),
    `Have You Seen ${base}? #Shorts`.slice(0, 60),
    `${base} in 60 Seconds!`.slice(0, 60),
  ];
}

export function YouTubeGrowthPanel() {
  const [rows, setRows] = useState<ChannelVideoRow[]>([]);
  const [totalViews, setTotalViews] = useState(0);
  const [totalLikes, setTotalLikes] = useState(0);
  const [totalComments, setTotalComments] = useState(0);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const [editingVideo, setEditingVideo] = useState<ChannelVideoRow | null>(null);
  const [newTitle, setNewTitle] = useState("");
  const [titleConfirmText, setTitleConfirmText] = useState("");
  const [titleBusy, setTitleBusy] = useState<"dry_run" | "live" | null>(null);

  const [comments, setComments] = useState<CommentThread[]>([]);
  const [commentsLoaded, setCommentsLoaded] = useState(false);
  const [commentsDisabled, setCommentsDisabled] = useState(false);
  const [loadingComments, setLoadingComments] = useState(false);
  const [replyDrafts, setReplyDrafts] = useState<Record<string, string>>({});
  const [replyConfirmId, setReplyConfirmId] = useState<string | null>(null);
  const [replyConfirmText, setReplyConfirmText] = useState("");
  const [replyBusyId, setReplyBusyId] = useState<string | null>(null);

  const [feedback, setFeedback] = useState<{
    ok: boolean;
    title: string;
    output: string;
  } | null>(null);

  const loadStatsFromDisk = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/youtube/growth", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      setRows(data.rows ?? []);
      setTotalViews(data.totalViews ?? 0);
      setTotalLikes(data.totalLikes ?? 0);
      setTotalComments(data.totalComments ?? 0);
      setUpdatedAt(data.updatedAt ?? null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStatsFromDisk();
  }, [loadStatsFromDisk]);

  const handleRefreshStats = async () => {
    setRefreshing(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/youtube/growth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "refresh_stats" }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setFeedback({
          ok: false,
          title: "Stats Refresh Failed",
          output: data.error || data.output || `HTTP ${res.status}`,
        });
      } else {
        setRows(data.rows ?? []);
        setTotalViews(data.totalViews ?? 0);
        setTotalLikes(data.totalLikes ?? 0);
        setTotalComments(data.totalComments ?? 0);
        setUpdatedAt(data.updatedAt ?? null);
        setFeedback({
          ok: true,
          title: "Synced data/channel_stats.csv",
          output: data.output || "Updated.",
        });
      }
    } finally {
      setRefreshing(false);
    }
  };

  const handleTitleAction = async (dryRun: boolean) => {
    if (!editingVideo || !newTitle.trim()) return;
    setTitleBusy(dryRun ? "dry_run" : "live");
    setFeedback(null);
    try {
      const res = await fetch("/api/youtube/growth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "update_title",
          videoId: editingVideo.video_id,
          title: newTitle.trim(),
          dryRun,
          confirmText: dryRun ? undefined : titleConfirmText,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setFeedback({
          ok: false,
          title: dryRun ? "Title Dry-Run Failed" : "Title Update Failed",
          output: data.error || data.output || `HTTP ${res.status}`,
        });
      } else {
        if (!dryRun) {
          setRows(data.rows ?? []);
          setTotalViews(data.totalViews ?? 0);
          setTotalLikes(data.totalLikes ?? 0);
          setTotalComments(data.totalComments ?? 0);
          setUpdatedAt(data.updatedAt ?? null);
          setEditingVideo(null);
          setTitleConfirmText("");
        }
        setFeedback({
          ok: true,
          title: dryRun
            ? "Title Update Dry-Run Passed (0 Writes)"
            : `Updated Title on ${editingVideo.video_id}`,
          output: data.output || "Done.",
        });
      }
    } finally {
      setTitleBusy(null);
    }
  };

  const handleLoadComments = async () => {
    setLoadingComments(true);
    setFeedback(null);
    try {
      const res = await fetch("/api/youtube/growth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "list_comments" }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setFeedback({
          ok: false,
          title: "Comments Fetch Failed",
          output: data.error || data.output || `HTTP ${res.status}`,
        });
      } else {
        setCommentsLoaded(true);
        setCommentsDisabled(Boolean(data.commentsDisabled));
        setComments(data.threads ?? []);
      }
    } finally {
      setLoadingComments(false);
    }
  };

  const handleReplyAction = async (parentId: string, dryRun: boolean) => {
    const text = (replyDrafts[parentId] || "").trim();
    if (!text) return;
    setReplyBusyId(parentId);
    setFeedback(null);
    try {
      const res = await fetch("/api/youtube/growth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "reply_comment",
          parentId,
          text,
          dryRun,
          confirmText: dryRun ? undefined : replyConfirmText,
        }),
      });
      const data = await res.json();
      if (!res.ok || !data.ok) {
        setFeedback({
          ok: false,
          title: dryRun ? "Reply Dry-Run Failed" : "Reply Failed",
          output: data.error || data.output || `HTTP ${res.status}`,
        });
      } else {
        setFeedback({
          ok: true,
          title: dryRun ? "Reply Dry-Run Passed (0 Writes)" : "Reply Posted!",
          output: data.output || "Done.",
        });
        if (!dryRun) {
          setReplyConfirmId(null);
          setReplyConfirmText("");
          setReplyDrafts((p) => ({ ...p, [parentId]: "" }));
        }
      }
    } finally {
      setReplyBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* KPI Summary Cards */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
            Videos
          </div>
          <div className="mt-0.5 text-lg font-extrabold text-slate-900">
            {rows.length}
          </div>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 px-3 py-2.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-emerald-700">
            Total Views
          </div>
          <div className="mt-0.5 text-lg font-extrabold text-emerald-900">
            {totalViews.toLocaleString()}
          </div>
        </div>
        <div className="rounded-xl border border-rose-200 bg-rose-50/70 px-3 py-2.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-rose-700">
            Likes
          </div>
          <div className="mt-0.5 text-lg font-extrabold text-rose-900">
            {totalLikes.toLocaleString()}
          </div>
        </div>
        <div className="rounded-xl border border-sky-200 bg-sky-50/70 px-3 py-2.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-sky-700">
            Comments
          </div>
          <div className="mt-0.5 text-lg font-extrabold text-sky-900">
            {totalComments.toLocaleString()}
          </div>
        </div>
      </div>

      {/* Stats Table Header */}
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3.5 py-2">
          <div className="flex items-center gap-2 text-xs font-bold text-slate-800">
            <BarChart3 className="h-3.5 w-3.5 text-indigo-600" />
            <span>channel_stats.csv (@IndianTravelTots)</span>
            {updatedAt ? (
              <span className="font-normal text-[10px] text-slate-500">
                Updated {new Date(updatedAt).toLocaleString()}
              </span>
            ) : null}
          </div>
          <button
            type="button"
            disabled={refreshing}
            onClick={() => void handleRefreshStats()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            <RefreshCw className={`h-3 w-3 ${refreshing ? "animate-spin" : ""}`} />
            Refresh Live Stats
          </button>
        </div>

        {loading ? (
          <div className="flex items-center gap-2 p-4 text-xs text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading stats…
          </div>
        ) : rows.length === 0 ? (
          <p className="p-4 text-xs text-slate-500">
            No rows in <code>data/channel_stats.csv</code> yet. Click{" "}
            <strong>Refresh Live Stats</strong>.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 bg-slate-50/70 text-[10px] uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-3 py-2">Video Title</th>
                  <th className="px-2 py-2">Len</th>
                  <th className="px-2 py-2">Views</th>
                  <th className="px-2 py-2">Status</th>
                  <th className="px-2 py-2 text-right">CTR Refresh</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rows.map((row) => {
                  const isDateTitle = /^\d{1,2}\s+[A-Za-z]+\s+\d{4}$/.test(
                    row.title.trim()
                  );
                  return (
                    <tr key={row.video_id} className="hover:bg-slate-50/80">
                      <td className="px-3 py-2">
                        <div className="flex items-center gap-1.5">
                          <a
                            href={`https://youtu.be/${row.video_id}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 font-semibold text-slate-900 hover:text-rose-600"
                          >
                            {row.title}
                            <ExternalLink className="h-3 w-3 text-slate-400" />
                          </a>
                          {isDateTitle ? (
                            <span
                              className="rounded bg-amber-100 px-1.5 py-0.5 text-[9px] font-bold text-amber-800"
                              title="Date-only title — great candidate for a hook-based CTR refresh!"
                            >
                              Weak Title
                            </span>
                          ) : null}
                        </div>
                        <div className="font-mono text-[10px] text-slate-400">
                          {row.video_id} · {row.published_at.slice(0, 10)}
                        </div>
                      </td>
                      <td className="px-2 py-2 font-mono text-[11px] text-slate-600">
                        {formatIsoDuration(row.duration)}
                      </td>
                      <td className="px-2 py-2 font-bold text-slate-900">
                        {row.views.toLocaleString()}
                      </td>
                      <td className="px-2 py-2">
                        <span className="rounded-full border border-slate-200 bg-slate-100 px-2 py-0.5 text-[10px] font-medium text-slate-700">
                          {row.privacy_status}
                          {row.made_for_kids === "True"
                            ? " · Kids"
                            : row.made_for_kids === "False"
                            ? " · General"
                            : ""}
                        </span>
                      </td>
                      <td className="px-2 py-2 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingVideo(row);
                            setNewTitle(row.title);
                            setTitleConfirmText("");
                            setFeedback(null);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1 text-[10px] font-semibold text-indigo-800 hover:bg-indigo-100"
                        >
                          <Pencil className="h-2.5 w-2.5" />
                          Refresh Title
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Inline CTR Title Refresh Editor */}
      {editingVideo ? (
        <div className="space-y-2.5 rounded-xl border-2 border-indigo-300 bg-indigo-50/50 p-3.5 text-xs">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="font-bold text-indigo-950">
                CTR Title Refresh · <code>{editingVideo.video_id}</code>
              </div>
              <div className="text-[11px] text-slate-600">
                Current: <strong>{editingVideo.title}</strong> ({editingVideo.views}{" "}
                views)
              </div>
            </div>
            <button
              type="button"
              onClick={() => setEditingVideo(null)}
              className="rounded p-1 text-slate-500 hover:bg-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {suggestCtrTitles(editingVideo.title).map((suggestion) => (
              <button
                key={suggestion}
                type="button"
                onClick={() => setNewTitle(suggestion)}
                className="inline-flex items-center gap-1 rounded-md border border-indigo-200 bg-white px-2 py-1 text-[10px] font-medium text-indigo-800 hover:bg-indigo-100"
              >
                <Sparkles className="h-2.5 w-2.5" />
                {suggestion}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            <input
              type="text"
              maxLength={100}
              value={newTitle}
              onChange={(e) => setNewTitle(e.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-indigo-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-900 outline-none focus:border-indigo-600"
            />
            <span
              className={`shrink-0 rounded-full px-2 py-0.5 font-mono text-[10px] font-bold ${
                newTitle.length > 60
                  ? "bg-amber-100 text-amber-800"
                  : "bg-emerald-100 text-emerald-800"
              }`}
            >
              {newTitle.length}/60 rec
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={titleBusy !== null || !newTitle.trim()}
              onClick={() => void handleTitleAction(true)}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-[11px] font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-50"
            >
              <ShieldCheck className="h-3 w-3" />
              Dry Run
            </button>
            <input
              type="text"
              value={titleConfirmText}
              onChange={(e) => setTitleConfirmText(e.target.value)}
              placeholder="Type YES"
              className="w-24 rounded-lg border border-red-300 bg-white px-2 py-1 font-mono text-[11px] font-bold"
            />
            <button
              type="button"
              disabled={
                titleBusy !== null ||
                !newTitle.trim() ||
                titleConfirmText !== "YES"
              }
              onClick={() => void handleTitleAction(false)}
              className="rounded-lg bg-red-600 px-3 py-1 text-[11px] font-semibold text-white hover:bg-red-700 disabled:opacity-40"
            >
              {titleBusy === "live" ? "Updating…" : "Update Live Title"}
            </button>
          </div>
        </div>
      ) : null}

      {/* Comments Triage (Draft Replies Only — Approval Gated) */}
      <div className="rounded-xl border border-slate-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-3.5 py-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-slate-800">
            <MessageSquare className="h-3.5 w-3.5 text-sky-600" />
            Unanswered Comments (Draft-Only Until YES)
          </div>
          <button
            type="button"
            disabled={loadingComments}
            onClick={() => void handleLoadComments()}
            className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-50"
          >
            {loadingComments ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <RefreshCw className="h-3 w-3" />
            )}
            Load Comments
          </button>
        </div>

        <div className="p-3 text-xs text-slate-600">
          {!commentsLoaded ? (
            <p className="text-[11px] text-slate-500">
              Click <strong>Load Comments</strong> to fetch recent threads (costs 1 shared quota unit).
            </p>
          ) : commentsDisabled ? (
            <p className="text-[11px] text-amber-800">
              Comments are disabled on this channel (typical for Made-for-Kids content).
            </p>
          ) : comments.length === 0 ? (
            <p className="text-[11px] text-slate-500">
              No comments yet on <code>@IndianTravelTots</code> — all caught up!
            </p>
          ) : (
            <div className="space-y-2.5">
              {comments.map((t) => (
                <div
                  key={t.parent_id}
                  className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <span className="font-bold text-slate-900">{t.author}</span>
                    <span className="font-mono text-[10px] text-slate-500">
                      {t.video_id} ·{" "}
                      {t.reply_count > 0 ? `${t.reply_count} replies` : "unanswered"}
                    </span>
                  </div>
                  <p className="text-xs text-slate-800">{t.text}</p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <input
                      type="text"
                      value={replyDrafts[t.parent_id] || ""}
                      onChange={(e) =>
                        setReplyDrafts((p) => ({
                          ...p,
                          [t.parent_id]: e.target.value,
                        }))
                      }
                      placeholder="Draft reply…"
                      className="min-w-[180px] flex-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px]"
                    />
                    <button
                      type="button"
                      disabled={
                        replyBusyId === t.parent_id ||
                        !(replyDrafts[t.parent_id] || "").trim()
                      }
                      onClick={() => void handleReplyAction(t.parent_id, true)}
                      className="rounded-lg border border-emerald-300 bg-emerald-50 px-2 py-1 text-[10px] font-semibold text-emerald-800 hover:bg-emerald-100 disabled:opacity-40"
                    >
                      Dry Run
                    </button>
                    <button
                      type="button"
                      disabled={!(replyDrafts[t.parent_id] || "").trim()}
                      onClick={() => {
                        setReplyConfirmId(t.parent_id);
                        setReplyConfirmText("");
                      }}
                      className="inline-flex items-center gap-1 rounded-lg bg-sky-600 px-2.5 py-1 text-[10px] font-semibold text-white hover:bg-sky-700 disabled:opacity-40"
                    >
                      <Send className="h-2.5 w-2.5" />
                      Reply
                    </button>
                  </div>
                  {replyConfirmId === t.parent_id ? (
                    <div className="flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-2.5 py-1.5">
                      <input
                        type="text"
                        value={replyConfirmText}
                        onChange={(e) => setReplyConfirmText(e.target.value)}
                        placeholder="Type YES"
                        className="w-20 rounded border border-red-300 bg-white px-1.5 py-0.5 font-mono text-[10px] font-bold"
                      />
                      <button
                        type="button"
                        disabled={
                          replyConfirmText !== "YES" ||
                          replyBusyId === t.parent_id
                        }
                        onClick={() => void handleReplyAction(t.parent_id, false)}
                        className="rounded bg-red-600 px-2 py-0.5 text-[10px] font-semibold text-white disabled:opacity-40"
                      >
                        Post Live
                      </button>
                      <button
                        type="button"
                        onClick={() => setReplyConfirmId(null)}
                        className="text-[10px] text-slate-600 hover:underline"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback ? (
        <div
          className={`rounded-xl border p-3 text-xs space-y-1.5 ${
            feedback.ok
              ? "border-emerald-200 bg-emerald-50 text-emerald-900"
              : "border-red-200 bg-red-50 text-red-900"
          }`}
        >
          <div className="flex items-center gap-1.5 font-bold">
            {feedback.ok ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            ) : (
              <AlertTriangle className="h-4 w-4 text-red-600" />
            )}
            <span>{feedback.title}</span>
          </div>
          <pre className="max-h-32 overflow-auto whitespace-pre-wrap rounded border border-black/10 bg-white/80 p-2 font-mono text-[10px] text-slate-800">
            {feedback.output}
          </pre>
        </div>
      ) : null}
    </div>
  );
}
