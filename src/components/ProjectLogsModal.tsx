"use client";

import React, { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  Copy,
  Download,
  FileText,
  Loader2,
  RefreshCw,
  ScrollText,
  X,
} from "lucide-react";
import { loadActiveFolder } from "@/lib/uiPersistence";

interface LogEntry {
  folder: string;
  fileName: string;
  downloadUrl: string;
  createdAt: string;
  sizeBytes: number;
}

interface ProjectLogsModalProps {
  open: boolean;
  onClose: () => void;
  defaultFolder?: string;
  initialFile?: string | null;
}

export function ProjectLogsModal({
  open,
  onClose,
  defaultFolder,
  initialFile,
}: ProjectLogsModalProps) {
  const [folders, setFolders] = useState<string[]>([]);
  const [selectedFolder, setSelectedFolder] = useState<string>("");
  const [logs, setLogs] = useState<LogEntry[]>([]);
  const [selectedFile, setSelectedFile] = useState<string | null>(null);
  const [content, setContent] = useState<string>("");
  const [loadingList, setLoadingList] = useState(false);
  const [loadingFile, setLoadingFile] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const loadLogContent = useCallback(async (folder: string, fileName: string) => {
    setSelectedFile(fileName);
    setLoadingFile(true);
    setError(null);
    try {
      const res = await fetch(
        `/api/logs?folder=${encodeURIComponent(folder)}&file=${encodeURIComponent(fileName)}`,
        { cache: "no-store" }
      );
      const text = await res.text();
      if (!res.ok) {
        throw new Error(text || `HTTP ${res.status}`);
      }
      setContent(text);
    } catch (err) {
      setContent("");
      setError(err instanceof Error ? err.message : "Failed to load log content.");
    } finally {
      setLoadingFile(false);
    }
  }, []);

  const loadLogList = useCallback(
    async (folder: string, preferredFile?: string | null) => {
      if (!folder) {
        setLogs([]);
        setSelectedFile(null);
        setContent("");
        return;
      }
      setLoadingList(true);
      setError(null);
      try {
        const res = await fetch(`/api/logs?folder=${encodeURIComponent(folder)}`, {
          cache: "no-store",
        });
        const data = (await res.json()) as { logs?: LogEntry[]; error?: string };
        if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
        const list = Array.isArray(data.logs) ? data.logs : [];
        setLogs(list);
        const match =
          (preferredFile && list.find((l) => l.fileName === preferredFile)) ||
          list[0] ||
          null;
        if (match) {
          await loadLogContent(folder, match.fileName);
        } else {
          setSelectedFile(null);
          setContent("");
        }
      } catch (err) {
        setLogs([]);
        setSelectedFile(null);
        setContent("");
        setError(err instanceof Error ? err.message : "Failed to list logs.");
      } finally {
        setLoadingList(false);
      }
    },
    [loadLogContent]
  );

  useEffect(() => {
    if (!open) return;
    const initFolder = (defaultFolder || loadActiveFolder() || "").trim();
    void (async () => {
      let available: string[] = [];
      try {
        const res = await fetch("/api/folders", { cache: "no-store" });
        if (res.ok) {
          const data = (await res.json()) as { folders?: string[] };
          available = data.folders ?? [];
          setFolders(available);
        }
      } catch {
        // ignore folder list error
      }
      const resolved =
        initFolder && available.includes(initFolder)
          ? initFolder
          : initFolder || available[0] || "general";
      setSelectedFolder(resolved);
      await loadLogList(resolved, initialFile);
    })();
  }, [open, defaultFolder, initialFile, loadLogList]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open || typeof document === "undefined") return null;

  const activeEntry = logs.find((l) => l.fileName === selectedFile) ?? null;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Project Diagnostic Logs"
        className="flex max-h-[85vh] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-slate-50 px-5 py-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white">
              <ScrollText className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Diagnostic Logs Viewer
              </h2>
              <p className="text-[11px] text-slate-500">
                Inspect saved error &amp; provider logs from{" "}
                <code className="font-mono text-slate-700">
                  content/{selectedFolder || "…"}/logs/
                </code>
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <select
              value={selectedFolder}
              onChange={(e) => {
                const next = e.target.value;
                setSelectedFolder(next);
                void loadLogList(next, null);
              }}
              className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 outline-none focus:border-rose-500"
              title="Switch project folder"
            >
              {selectedFolder && !folders.includes(selectedFolder) ? (
                <option value={selectedFolder}>{selectedFolder}</option>
              ) : null}
              {folders.map((f) => (
                <option key={f} value={f}>
                  content/{f}
                </option>
              ))}
              {!folders.includes("general") ? (
                <option value="general">content/general</option>
              ) : null}
            </select>

            <button
              type="button"
              onClick={() => void loadLogList(selectedFolder, selectedFile)}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              title="Refresh logs list"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingList ? "animate-spin" : ""}`} />
              Refresh
            </button>

            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-500 hover:bg-slate-200 hover:text-slate-900"
              title="Close (Esc)"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body: 2-pane file list + log viewer */}
        <div className="grid min-h-[420px] flex-1 overflow-hidden md:grid-cols-[270px_minmax(0,1fr)]">
          {/* Left: File List */}
          <aside className="overflow-y-auto border-b border-slate-200 bg-slate-50/70 p-2.5 md:border-r md:border-b-0">
            {loadingList ? (
              <div className="flex items-center justify-center gap-2 py-8 text-xs text-slate-500">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading logs…
              </div>
            ) : logs.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-300 bg-white p-4 text-center text-xs text-slate-500">
                No diagnostic logs found in{" "}
                <code className="font-mono text-slate-700">
                  content/{selectedFolder}/logs/
                </code>
                .
              </div>
            ) : (
              <div className="space-y-1">
                {logs.map((entry) => {
                  const active = entry.fileName === selectedFile;
                  return (
                    <button
                      key={entry.fileName}
                      type="button"
                      onClick={() => void loadLogContent(selectedFolder, entry.fileName)}
                      className={`w-full rounded-xl border px-3 py-2 text-left transition ${
                        active
                          ? "border-rose-300 bg-rose-50 text-rose-900 shadow-xs"
                          : "border-transparent bg-white text-slate-700 hover:border-slate-200 hover:bg-slate-100"
                      }`}
                    >
                      <div className="flex items-center gap-1.5 text-[11px] font-semibold">
                        <FileText className="h-3.5 w-3.5 shrink-0 text-rose-500" />
                        <span className="truncate">{entry.fileName}</span>
                      </div>
                      <div className="mt-0.5 flex items-center justify-between text-[10px] text-slate-500">
                        <span>{new Date(entry.createdAt).toLocaleString()}</span>
                        <span>{Math.max(1, Math.round(entry.sizeBytes / 1024))} KB</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </aside>

          {/* Right: Log Text */}
          <section className="flex min-w-0 flex-1 flex-col overflow-hidden bg-white">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-2 text-xs">
              <span className="truncate font-mono font-semibold text-slate-800">
                {selectedFile || "Select a log file"}
              </span>
              {selectedFile ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={!content}
                    onClick={() => {
                      void navigator.clipboard?.writeText(content);
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1800);
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                  >
                    <Copy className="h-3 w-3" />
                    {copied ? "Copied" : "Copy"}
                  </button>
                  {activeEntry ? (
                    <a
                      href={activeEntry.downloadUrl}
                      download={activeEntry.fileName}
                      className="inline-flex items-center gap-1 rounded-lg bg-slate-900 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-slate-700"
                    >
                      <Download className="h-3 w-3" />
                      Download
                    </a>
                  ) : null}
                </div>
              ) : null}
            </div>

            <div className="min-h-0 flex-1 overflow-auto bg-slate-50 p-4">
              {error ? (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-700">
                  {error}
                </div>
              ) : loadingFile ? (
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Reading log file…
                </div>
              ) : content ? (
                <pre className="whitespace-pre-wrap break-words font-mono text-[11px] leading-relaxed text-slate-800">
                  {content}
                </pre>
              ) : (
                <p className="text-xs text-slate-400">
                  No log content to display.
                </p>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>,
    document.body
  );
}
