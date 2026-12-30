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
    <nav className="flex flex-wrap items-center gap-1 rounded-xl border border-slate-200 bg-slate-100 p-1">
      {WORKFLOW_STEPS.map(({ step, href, label, icon: Icon }, idx) => {
        const active = pathname === href;
        const completed = activeIdx > idx;
        return (
          <React.Fragment key={href}>
            <Link
              href={href}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition ${
                active
                  ? "bg-rose-600 text-white shadow-sm"
                  : completed
                  ? "text-emerald-700 hover:bg-white"
                  : "text-slate-600 hover:bg-white hover:text-slate-900"
              }`}
            >
              <span
                className={`flex h-4 w-4 items-center justify-center rounded-full text-[10px] font-bold ${
                  active
                    ? "bg-white/25 text-white"
                    : completed
                    ? "bg-emerald-100 text-emerald-700"
                    : "bg-slate-200 text-slate-600"
                }`}
              >
                {step}
              </span>
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </Link>
            {idx < WORKFLOW_STEPS.length - 1 ? (
              <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
            ) : null}
          </React.Fragment>
        );
      })}
    </nav>
  );
}
