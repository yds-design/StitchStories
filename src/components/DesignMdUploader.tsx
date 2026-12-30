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
        `Saved ${scope === "project" ? `content/${folder}/design.md` : "config/design.md"} (${data.design.colors.length} color(s), ${data.design.fontMentions.length} font(s)).`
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
    <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="flex items-center gap-1.5 text-xs font-bold text-slate-900">
            <FileText className="h-4 w-4 shrink-0 text-amber-600" />
            {scope === "project" && folder
              ? `Project design.md (${folder})`
              : "Global design.md"}
          </h3>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Hex colors, fonts &amp; rules for AI storyboards and custom palette.
          </p>
        </div>

        <div className="flex items-center gap-1.5">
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
            className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700 disabled:opacity-50"
          >
            <Upload className="h-3.5 w-3.5" />
            {uploading ? "Uploading…" : design ? "Replace" : "Upload .md"}
          </button>
          {design && design.source === scope ? (
            <button
              type="button"
              onClick={() => void handleDelete()}
              className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-500 hover:border-red-200 hover:bg-red-50 hover:text-red-600"
              title="Remove design.md"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>
      </div>

      {error ? (
        <p className="mt-2 rounded-lg bg-red-50 px-2.5 py-1.5 text-[11px] font-medium text-red-700">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="mt-2 flex items-center gap-1 text-[11px] font-medium text-emerald-700">
          <CheckCircle2 className="h-3.5 w-3.5" />
          {notice}
        </p>
      ) : null}

      {design ? (
        <div className="mt-2.5 space-y-2 border-t border-slate-200 pt-2.5">
          <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
            <span className="rounded bg-white px-2 py-0.5 border border-slate-200 text-slate-600">
              Source: <strong className="text-slate-900">{design.source}</strong>
            </span>
            {design.colors.length > 0 ? (
              <div className="flex items-center gap-1">
                {design.colors.slice(0, 6).map((hex) => (
                  <span
                    key={hex}
                    title={hex}
                    className="h-4 w-4 rounded-full border border-slate-300"
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
            ) : null}
            {design.fontMentions.map((f) => (
              <span
                key={f}
                className="rounded border border-indigo-200 bg-indigo-50 px-2 py-0.5 text-indigo-700"
              >
                {f}
              </span>
            ))}
          </div>

          {!compact ? (
            <pre className="max-h-28 overflow-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-2.5 font-mono text-[11px] text-slate-700">
              {design.content.slice(0, 800)}
              {design.content.length > 800 ? "\n…" : ""}
            </pre>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
