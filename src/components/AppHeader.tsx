"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  Check,
  Film,
  Palette,
  ScrollText,
  Settings,
  Sparkles,
  Wand2,
  X,
} from "lucide-react";
import { ProjectLogsModal } from "@/components/ProjectLogsModal";
import type { StyleLibraryState, StylePack } from "@/lib/styleLibrary";
import { loadSeenStyleRefreshAt, saveSeenStyleRefreshAt } from "@/lib/uiPersistence";

const WORKFLOW_STEPS = [
  {
    step: 1,
    href: "/settings",
    phase: "PHASE 1",
    label: "Setup & Keys",
    icon: Settings,
  },
  {
    step: 2,
    href: "/create",
    phase: "PHASE 2",
    label: "Script, Ref & Plan",
    icon: Wand2,
  },
  {
    step: 3,
    href: "/",
    phase: "PHASE 3",
    label: "Studio & Render",
    icon: Film,
  },
];

interface AppHeaderProps {
  sectionLabel: string;
  children?: React.ReactNode;
}

export function AppHeader({ sectionLabel, children }: AppHeaderProps) {
  const pathname = usePathname();
  const activeStepIdx = WORKFLOW_STEPS.findIndex((s) => s.href === pathname);

  const [refreshBanner, setRefreshBanner] = useState<{
    pack: StylePack;
    lastRefreshedAt: string;
    nextRefreshAt: string;
    intervalDays: number;
    daysLeft: number;
  } | null>(null);
  const [logsOpen, setLogsOpen] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const res = await fetch("/api/style-library", { cache: "no-store" });
        if (!res.ok) return;
        const data = (await res.json()) as {
          state: StyleLibraryState;
          activePack: StylePack;
          refreshedNow?: boolean;
        };
        if (!active || !data?.state || !data?.activePack) return;

        const seen = loadSeenStyleRefreshAt();
        const isUnseen = !seen || seen !== data.state.lastRefreshedAt;
        if (isUnseen || data.refreshedNow) {
          const msLeft = Date.parse(data.state.nextRefreshAt) - Date.now();
          const daysLeft = Math.max(0, Math.ceil(msLeft / (1000 * 60 * 60 * 24)));
          setRefreshBanner({
            pack: data.activePack,
            lastRefreshedAt: data.state.lastRefreshedAt,
            nextRefreshAt: data.state.nextRefreshAt,
            intervalDays: data.state.refreshIntervalDays,
            daysLeft,
          });
        }
      } catch {
        // ignore
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const dismissBanner = () => {
    if (refreshBanner) {
      saveSeenStyleRefreshAt(refreshBanner.lastRefreshedAt);
    }
    setRefreshBanner(null);
  };

  return (
    <header className="sticky top-0 z-30 flex-none border-b border-slate-200 bg-white/95 shadow-xs backdrop-blur">
      {/* Top Brand + Help Bar */}
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 px-5 py-1.5">
        <Link href="/" className="group flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-rose-600 via-pink-600 to-amber-500 text-white shadow-md shadow-rose-500/20 transition group-hover:scale-105">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-base font-extrabold tracking-tight text-slate-900">
                StitchStories
              </span>
              <span className="rounded-md border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
                9:16 Studio
              </span>
            </div>
            <p className="text-[11px] text-slate-500">{sectionLabel}</p>
          </div>
        </Link>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setLogsOpen(true)}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 transition hover:border-slate-300 hover:bg-slate-100 hover:text-slate-900"
            title="View diagnostic & error logs inside StitchStories"
          >
            <ScrollText className="h-3.5 w-3.5" />
            Logs
          </button>
          <Link
            href="/guide"
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
              pathname === "/guide"
                ? "border-amber-400 bg-amber-50 text-amber-800"
                : "border-slate-200 bg-white text-slate-700 hover:border-amber-300 hover:bg-amber-50 hover:text-amber-800"
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            How to Use
          </Link>
        </div>
      </div>

      {/* Prominent Visual Phase Navigation Bar */}
      <nav
        aria-label="Workflow phases"
        className="border-t border-slate-100 bg-slate-50/90"
      >
        <div className="mx-auto grid max-w-[1440px] grid-cols-3 divide-x divide-slate-200">
          {WORKFLOW_STEPS.map(({ step, href, phase, label, icon: Icon }, idx) => {
            const active = pathname === href;
            const completed = activeStepIdx >= 0 && activeStepIdx > idx;
            return (
              <Link
                key={href}
                href={href}
                aria-current={active ? "step" : undefined}
                className={`relative flex items-center justify-center gap-2 px-3 py-1.5 text-xs transition ${
                  active
                    ? "bg-white font-bold text-rose-700 shadow-xs"
                    : completed
                    ? "bg-emerald-50/50 font-semibold text-emerald-800 hover:bg-emerald-50"
                    : "text-slate-500 hover:bg-white/80 hover:text-slate-900"
                }`}
              >
                <span
                  className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                    active
                      ? "bg-rose-600 text-white shadow-sm ring-2 ring-rose-200"
                      : completed
                      ? "bg-emerald-600 text-white"
                      : "bg-slate-200 text-slate-600"
                  }`}
                >
                  {completed ? <Check className="h-3.5 w-3.5" /> : step}
                </span>

                <div className="min-w-0 text-left">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`text-[9px] font-extrabold uppercase tracking-wider ${
                        active
                          ? "text-rose-600"
                          : completed
                          ? "text-emerald-700"
                          : "text-slate-400"
                      }`}
                    >
                      {phase}
                    </span>
                    {active ? (
                      <span className="hidden rounded bg-rose-100 px-1 py-0.2 text-[8px] font-bold uppercase text-rose-700 md:inline">
                        Current
                      </span>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-1 truncate">
                    <Icon className="hidden h-3 w-3 shrink-0 sm:inline" />
                    <span className="truncate">{label}</span>
                  </div>
                </div>

                {/* Bold bottom active phase bar */}
                {active ? (
                  <span className="absolute inset-x-0 bottom-0 h-[3px] bg-gradient-to-r from-rose-600 via-pink-500 to-amber-500" />
                ) : completed ? (
                  <span className="absolute inset-x-0 bottom-0 h-[2px] bg-emerald-400/70" />
                ) : null}
              </Link>
            );
          })}
        </div>
      </nav>

      {/* Compact 15–30 Day Style Refresh Announcement Banner */}
      {refreshBanner ? (
        <div className="border-t border-teal-200 bg-gradient-to-r from-teal-50 via-white to-indigo-50 px-5 py-1">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 text-[11px]">
            <div className="flex flex-wrap items-center gap-2.5 text-slate-700">
              <span className="inline-flex items-center gap-1 rounded-full bg-teal-100 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-teal-800">
                <Palette className="h-3 w-3" />
                Style Refreshed
              </span>
              <span>
                Active pack: <strong className="text-slate-900">{refreshBanner.pack.name}</strong>
              </span>
              <span className="flex items-center gap-1">
                {[
                  refreshBanner.pack.palette.primary,
                  refreshBanner.pack.palette.secondary,
                  refreshBanner.pack.palette.tertiary,
                  refreshBanner.pack.palette.cream,
                ].map((hex) => (
                  <span
                    key={hex}
                    className="h-3.5 w-3.5 rounded-full border border-slate-300 shadow-xs"
                    style={{ backgroundColor: hex }}
                    title={hex}
                  />
                ))}
              </span>
              <span className="text-slate-500">
                Every {refreshBanner.intervalDays}d · Next refresh in{" "}
                <strong className="text-slate-800">{refreshBanner.daysLeft}d</strong> (
                {new Date(refreshBanner.nextRefreshAt).toLocaleDateString()})
              </span>
            </div>

            <div className="flex items-center gap-2">
              {pathname !== "/" ? (
                <Link
                  href="/"
                  className="rounded-md bg-teal-600 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-700"
                >
                  Preview in Studio
                </Link>
              ) : (
                <Link
                  href="/settings"
                  className="rounded-md border border-teal-300 bg-white px-2.5 py-1 text-[11px] font-semibold text-teal-700 hover:bg-teal-50"
                >
                  Manage Library
                </Link>
              )}
              <button
                type="button"
                onClick={dismissBanner}
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2 py-1 text-[11px] text-slate-600 hover:bg-slate-100 hover:text-slate-900"
              >
                <X className="h-3 w-3" />
                Got it
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {children}

      <ProjectLogsModal open={logsOpen} onClose={() => setLogsOpen(false)} />
    </header>
  );
}
