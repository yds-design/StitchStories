"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpen,
  ChevronRight,
  Film,
  Palette,
  Settings,
  Sparkles,
  Wand2,
  X,
} from "lucide-react";
import type { StyleLibraryState, StylePack } from "@/lib/styleLibrary";
import { loadSeenStyleRefreshAt, saveSeenStyleRefreshAt } from "@/lib/uiPersistence";

const WORKFLOW_STEPS = [
  { step: 1, href: "/settings", label: "Setup & Design", icon: Settings },
  { step: 2, href: "/create", label: "Script & Assets", icon: Wand2 },
  { step: 3, href: "/", label: "Studio & Render", icon: Film },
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
        // ignore banner fetch failures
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
    <header className="sticky top-0 z-30 border-b border-slate-800/80 bg-[#090d16]/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-5 py-3">
        {/* Consistent StitchStories Brand Title across every section */}
        <Link href="/" className="group flex items-center gap-2.5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-rose-600 via-pink-600 to-amber-500 text-white shadow-lg shadow-rose-950/50 transition group-hover:scale-105">
            <Sparkles className="h-4 w-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-base font-extrabold tracking-tight text-white">
                StitchStories
              </span>
              <span className="rounded-md bg-slate-800/90 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                9:16 Studio
              </span>
            </div>
            <p className="text-[11px] text-slate-400">{sectionLabel}</p>
          </div>
        </Link>

        {/* Guided 3-step workflow stepper + How to Use */}
        <div className="flex flex-wrap items-center gap-2">
          <nav className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-800 bg-slate-950/85 p-1">
            {WORKFLOW_STEPS.map(({ step, href, label, icon: Icon }, idx) => {
              const active = pathname === href;
              const completed = activeStepIdx >= 0 && activeStepIdx > idx;
              return (
                <React.Fragment key={href}>
                  <Link
                    href={href}
                    className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                      active
                        ? "bg-gradient-to-r from-rose-700 to-rose-600 text-white shadow"
                        : completed
                        ? "text-emerald-300 hover:bg-slate-800"
                        : "text-slate-300 hover:bg-slate-800 hover:text-white"
                    }`}
                  >
                    <span
                      className={`flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold ${
                        active
                          ? "bg-white/20 text-white"
                          : completed
                          ? "bg-emerald-500/20 text-emerald-300"
                          : "bg-slate-800 text-slate-400"
                      }`}
                    >
                      {step}
                    </span>
                    <Icon className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">{label}</span>
                  </Link>
                  {idx < WORKFLOW_STEPS.length - 1 ? (
                    <ChevronRight className="h-3 w-3 text-slate-600" />
                  ) : null}
                </React.Fragment>
              );
            })}
          </nav>

          <Link
            href="/guide"
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-semibold transition ${
              pathname === "/guide"
                ? "border-amber-400 bg-amber-500/20 text-amber-200"
                : "border-slate-700 bg-slate-900 text-slate-200 hover:border-amber-500/50 hover:text-amber-200"
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            How to Use
          </Link>
        </div>
      </div>

      {/* Noticeable 15–30 Day Style Refresh Announcement Banner */}
      {refreshBanner ? (
        <div className="border-t border-teal-500/35 bg-gradient-to-r from-teal-950/90 via-slate-900/95 to-indigo-950/80 px-5 py-2">
          <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2.5 text-slate-100">
              <span className="inline-flex items-center gap-1 rounded-full bg-teal-500/20 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-teal-300">
                <Palette className="h-3 w-3" />
                Style Refreshed
              </span>
              <span>
                Active pack: <strong className="text-amber-300">{refreshBanner.pack.name}</strong>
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
                    className="h-3.5 w-3.5 rounded-full border border-white/25"
                    style={{ backgroundColor: hex }}
                    title={hex}
                  />
                ))}
              </span>
              <span className="text-slate-400">
                Every {refreshBanner.intervalDays}d · Next refresh in{" "}
                <strong className="text-slate-200">{refreshBanner.daysLeft}d</strong> (
                {new Date(refreshBanner.nextRefreshAt).toLocaleDateString()})
              </span>
            </div>

            <div className="flex items-center gap-2">
              {pathname !== "/" ? (
                <Link
                  href="/"
                  className="rounded-md bg-teal-600/80 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-teal-500"
                >
                  Preview in Studio
                </Link>
              ) : (
                <Link
                  href="/settings"
                  className="rounded-md border border-teal-500/40 px-2.5 py-1 text-[11px] font-semibold text-teal-200 hover:bg-teal-900/50"
                >
                  Manage Library
                </Link>
              )}
              <button
                type="button"
                onClick={dismissBanner}
                className="inline-flex items-center gap-1 rounded-md border border-slate-700 bg-slate-900/70 px-2 py-1 text-[11px] text-slate-300 hover:bg-slate-800 hover:text-white"
              >
                <X className="h-3 w-3" />
                Got it
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {children}
    </header>
  );
}
