"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2, FileText, Trash2, Upload } from "lucide-react";
import type { ParsedDesignMd } from "@/lib/designMd";

interface DesignMdUploaderProps {
  scope: "global" | "project";
  folder?: string;
  compact?: boolean;
  onChanged?: (design: ParsedDesignMd | null) => void;
}

export function DesignMdUploader({
  scope,
  folder,
  compact = false,
  onChanged,
}: DesignMdUploaderProps) {
  const [design, setDesign] = useState<ParsedDesignMd | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const load = useCallback(async () => {
    const query =
      scope === "project" && folder
        ? `?folder=${encodeURIComponent(folder)}`
        : "";
    try {
      const res = await fetch(`/api/design-md${query}`, { cache: "no-store" });
      if (!res.ok) return;
      const data = (await res.json()) as { design: ParsedDesignMd | null };
      setDesign(data.design);
      onChanged?.(data.design);
    } catch {
      // ignore
    }
  }, [scope, folder, onChanged]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleUpload = async (file: File) => {
    setError(null);
    setNotice(null);
    if (!file.name.toLowerCase().endsWith(".md")) {
      setError("Please upload a .md file (e.g. design.md).");
      return;
    }

    setUploading(true);
    try {
      const fd = new FormData();
      fd.append("scope", scope);
      if (scope === "project" && folder) fd.append("folder", folder);
      fd.append("file", file);

      const res = await fetch("/api/design-md", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed");

      setDesign(data.design as ParsedDesignMd);
      onChanged?.(data.design as ParsedDesignMd);
      setNotice(
        `Saved ${scope === "project" ? `content/${folder}/design.md` : "config/design.md"} (${data.design.colors.length} color(s), ${data.design.fontMentions.length} font(s) detected).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const handleDelete = async () => {
    const params = new URLSearchParams({ scope });
    if (scope === "project" && folder) params.set("folder", folder);
    const res = await fetch(`/api/design-md?${params.toString()}`, {
      method: "DELETE",
    });
    if (res.ok) {
      setDesign(null);
      onChanged?.(null);
      setNotice("Removed design.md.");
    }
  };

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="flex items-center gap-2 text-xs font-semibold text-white">
            <FileText className="h-4 w-4 text-amber-300" />
            {scope === "project" && folder
              ? `Project design.md (${folder})`
              : "Global design.md (Default Brand System)"}
          </h3>
          <p className="mt-0.5 text-[11px] text-slate-400">
            Upload a <code>design.md</code> with hex colors, fonts &amp; visual rules — used by AI storyboard prompts and optionally as your active caption palette.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <input
            ref={inputRef}
            type="file"
            accept=".md,text/markdown"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleUpload(f);
            }}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-950 hover:bg-white disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" />
            {uploading ? "Uploading…" : design ? "Replace design.md" : "Upload design.md"}
          </button>
          {design && design.source === scope ? (
            <button
              type="button"
              onClick={() => void handleDelete()}
              className="rounded-lg border border-slate-700 p-1.5 text-slate-400 hover:bg-red-950/60 hover:text-red-300"
              title="Remove design.md"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
      </div>

      {error ? <p className="mt-2 text-[11px] text-red-300">{error}</p> : null}
      {notice ? (
        <p className="mt-2 flex items-center gap-1 text-[11px] text-emerald-300">
          <CheckCircle2 className="h-3.5 w-3.5" />
          {notice}
        </p>
      ) : null}

      {design ? (
        <div className="mt-3 space-y-2 border-t border-slate-800/80 pt-3">
          <div className="flex flex-wrap items-center gap-2 text-[11px]">
            <span className="rounded bg-slate-800 px-2 py-0.5 text-slate-300">
              Active source: <strong className="text-amber-300">{design.source}</strong>
            </span>
            {design.colors.length > 0 ? (
              <div className="flex items-center gap-1">
                {design.colors.slice(0, 6).map((hex) => (
                  <span
                    key={hex}
                    title={hex}
                    className="h-4 w-4 rounded-full border border-white/25"
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            ) : null}
            {design.fontMentions.map((f) => (
              <span
                key={f}
                className="rounded bg-indigo-950/70 px-2 py-0.5 text-indigo-200"
              >
                {f}
              </span>
            ))}
          </div>

          {!compact ? (
            <pre className="max-h-28 overflow-auto whitespace-pre-wrap rounded-lg bg-slate-900 p-2.5 font-mono text-[11px] text-slate-300">
              {design.content.slice(0, 800)}
              {design.content.length > 800 ? "\n…" : ""}
            </pre>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
