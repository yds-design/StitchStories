"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, Film, Settings, Wand2 } from "lucide-react";

const WORKFLOW_STEPS = [
  { step: 1, href: "/settings", label: "Setup & Design", icon: Settings },
  { step: 2, href: "/create", label: "Script & Assets", icon: Wand2 },
  { step: 3, href: "/", label: "Style, Preview & Render", icon: Film },
];

export function AppNav() {
  const pathname = usePathname();
  const activeIdx = WORKFLOW_STEPS.findIndex((s) => s.href === pathname);

  return (
    <nav className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-800 bg-slate-950/85 p-1">
      {WORKFLOW_STEPS.map(({ step, href, label, icon: Icon }, idx) => {
        const active = pathname === href;
        const completed = activeIdx > idx;
        return (
          <React.Fragment key={href}>
            <Link
              href={href}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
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
              <span>{label}</span>
            </Link>
            {idx < WORKFLOW_STEPS.length - 1 ? (
              <ChevronRight className="h-3.5 w-3.5 text-slate-600" />
            ) : null}
          </React.Fragment>
        );
      })}
    </nav>
  );
}
