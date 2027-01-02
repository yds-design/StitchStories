"use client";

import React from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  FileCode2,
  Film,
  FolderOpen,
  Layers,
  Mic,
  Palette,
  RefreshCw,
  Settings,
  ShieldCheck,
  Sliders,
  Upload,
  Wand2,
} from "lucide-react";
import { AppHeader } from "@/components/AppHeader";

const FLOW_NODES = [
  {
    step: "01",
    title: "Setup & Keys",
    href: "/settings",
    color: "from-indigo-50 to-white border-indigo-200",
    badge: "bg-indigo-100 text-indigo-800",
    iconColor: "text-indigo-600",
    icon: Settings,
    bullets: [
      "Upload optional global design.md (colors & fonts)",
      "Set file-size caps (5 MB clip, max output MB → max scenes)",
      "Add BYOK keys (Gemini / Groq / OpenAI / Claude) or Custom Providers",
      "Auto-refresh Canva-inspired style packs every 15–30 days",
    ],
  },
  {
    step: "02",
    title: "Script, Ref & Plan",
    href: "/create",
    color: "from-rose-50 to-white border-rose-200",
    badge: "bg-rose-100 text-rose-800",
    iconColor: "text-rose-600",
    icon: Wand2,
    bullets: [
      "Lock a Primary Character Reference (optional scene overrides)",
      "Paste a script (₹0) or generate a Master Plan + conflict check",
      "Upload Video per scene (drag-drop or button) + preview clips",
      "Generate free Hindi/English voiceovers (edge-tts) & inspect Logs",
    ],
  },
  {
    step: "03",
    title: "Arrange & Style",
    href: "/",
    color: "from-amber-50 to-white border-amber-200",
    badge: "bg-amber-100 text-amber-800",
    iconColor: "text-amber-600",
    icon: Layers,
    bullets: [
      "Select / deselect scenes, reorder ↑ ↓, inline edit, or delete",
      "Regenerate voice or upload per-scene clip / audio anytime",
      "Auto Mix non-repeating Canva captions, titles & 8 motions",
      "Tune Title & Caption font sizes from 60% to 250%",
    ],
  },
  {
    step: "04",
    title: "Preview & Export",
    href: "/",
    color: "from-emerald-50 to-white border-emerald-200",
    badge: "bg-emerald-100 text-emerald-800",
    iconColor: "text-emerald-600",
    icon: Film,
    bullets: [
      "Scrub full 9:16 video live in the fixed preview pane",
      "Choose Keep Previous vs New Styling + confirm owner rights",
      "Render H.264/AAC MP4 with persistent progress bar & ETA",
      "Download out/<project>/final_video.mp4 (size checked)",
    ],
  },
];

export default function GuidePage() {
  return (
    <div className="min-h-screen bg-slate-50 text-slate-900">
      <AppHeader sectionLabel="How to Use · Visual Workflow Guide" />

      <main className="mx-auto max-w-6xl space-y-8 px-6 py-6">
        {/* Top Workflow Quick Navigation */}
        <section className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white px-5 py-3 shadow-xs">
          <div className="text-xs text-slate-600">
            Jump directly into any step of the <strong className="text-slate-900">StitchStories</strong> workflow:
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/settings"
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              PHASE 1 · Setup &amp; Keys
            </Link>
            <Link
              href="/create"
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
            >
              PHASE 2 · Script, Ref &amp; Plan
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-rose-700"
            >
              PHASE 3 · Studio &amp; Render
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </section>

        {/* Hero */}
        <section className="rounded-2xl border border-slate-200 bg-gradient-to-br from-white via-rose-50/40 to-amber-50/40 p-7 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="max-w-2xl">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">
                <Palette className="h-3.5 w-3.5" />
                Complete Visual Workflow
              </span>
              <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-slate-900">
                How to Use StitchStories
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-slate-600">
                StitchStories turns your own clips, images, narration, CSVs, or AI prompts
                into stitched <strong className="text-slate-900">1080×1920 vertical videos</strong> with Canva-inspired
                captions, animated title cards, and Hindi/English font support — all rendered
                locally on your laptop.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                href="/create"
                className="inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-rose-700"
              >
                Start Creating
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-100"
              >
                Open Studio
              </Link>
            </div>
          </div>
        </section>

        {/* Visual Flow Diagram */}
        <section className="space-y-4">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500">
            End-to-End Flow Diagram
          </h2>

          <div className="grid gap-4 lg:grid-cols-4">
            {FLOW_NODES.map((node, idx) => {
              const Icon = node.icon;
              return (
                <div key={node.step} className="relative flex flex-col">
                  <div
                    className={`flex-1 rounded-2xl border bg-gradient-to-b p-5 shadow-xs ${node.color}`}
                  >
                    <div className="mb-3 flex items-center justify-between">
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-mono text-xs font-bold ${node.badge}`}
                      >
                        STEP {node.step}
                      </span>
                      <Icon className={`h-5 w-5 ${node.iconColor}`} />
                    </div>
                    <h3 className="text-base font-bold text-slate-900">{node.title}</h3>
                    <ul className="mt-3 space-y-2 text-xs text-slate-700">
                      {node.bullets.map((b) => (
                        <li key={b} className="flex items-start gap-2">
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600" />
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>
                    <Link
                      href={node.href}
                      className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-rose-600 hover:text-rose-700"
                    >
                      Go to {node.title}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>

                  {idx < FLOW_NODES.length - 1 ? (
                    <div className="hidden items-center justify-center lg:absolute lg:-right-3 lg:top-1/2 lg:z-10 lg:flex lg:-translate-y-1/2">
                      <span className="flex h-6 w-6 items-center justify-center rounded-full border border-slate-200 bg-white text-rose-600 shadow-sm">
                        <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>

          {/* Visual Branch Diagram (SVG) */}
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <svg
              viewBox="0 0 980 210"
              className="mx-auto w-full max-w-4xl"
              role="img"
              aria-label="StitchStories hybrid upload and AI pipeline diagram"
            >
              <defs>
                <linearGradient id="accentLine" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#e11d48" />
                  <stop offset="50%" stopColor="#d97706" />
                  <stop offset="100%" stopColor="#0d9488" />
                </linearGradient>
              </defs>

              {/* Connecting lines */}
              <path
                d="M175 60 L250 105 M175 150 L250 105 M430 105 L505 105 M685 105 L760 105"
                stroke="url(#accentLine)"
                strokeWidth="3"
                fill="none"
                strokeLinecap="round"
              />
              {/* Style refresh loop */}
              <path
                d="M595 155 C595 192, 340 192, 340 155"
                stroke="#0d9488"
                strokeWidth="2"
                strokeDasharray="6 5"
                fill="none"
              />
              <text
                x="468"
                y="198"
                textAnchor="middle"
                fill="#0f766e"
                fontSize="11"
                fontWeight="600"
                fontFamily="system-ui, sans-serif"
              >
                Auto-refresh free Style Packs every 15–30 days (old projects stay locked)
              </text>

              {/* Node 1A: Own Uploads */}
              <rect x="10" y="25" width="165" height="68" rx="14" fill="#f8fafc" stroke="#cbd5e1" strokeWidth="1.5" />
              <text x="92" y="53" textAnchor="middle" fill="#0f172a" fontSize="13" fontWeight="700">
                Own Uploads
              </text>
              <text x="92" y="73" textAnchor="middle" fill="#475569" fontSize="10.5">
                clip01.mp4 · voice · CSV · md
              </text>

              {/* Node 1B: AI Prompt */}
              <rect x="10" y="117" width="165" height="68" rx="14" fill="#fff1f2" stroke="#fb7185" strokeWidth="1.5" />
              <text x="92" y="145" textAnchor="middle" fill="#881337" fontSize="13" fontWeight="700">
                AI Prompt / Script
              </text>
              <text x="92" y="165" textAnchor="middle" fill="#be123c" fontSize="10.5">
                BYOK LLM + Free edge-tts
              </text>

              {/* Node 2: Validation & Budget */}
              <rect x="250" y="62" width="180" height="86" rx="14" fill="#fffbeb" stroke="#f59e0b" strokeWidth="1.5" />
              <text x="340" y="92" textAnchor="middle" fill="#78350f" fontSize="13" fontWeight="700">
                Checks &amp; Scene Desk
              </text>
              <text x="340" y="112" textAnchor="middle" fill="#92400e" fontSize="10.5">
                5 MB cap · maxScenes budget
              </text>
              <text x="340" y="128" textAnchor="middle" fill="#92400e" fontSize="10.5">
                Select · Reorder · Regen · Edit
              </text>

              {/* Node 3: Canva Stitcher */}
              <rect x="505" y="62" width="180" height="86" rx="14" fill="#f0fdfa" stroke="#14b8a6" strokeWidth="1.5" />
              <text x="595" y="92" textAnchor="middle" fill="#134e4a" fontSize="13" fontWeight="700">
                Remotion Studio
              </text>
              <text x="595" y="112" textAnchor="middle" fill="#0f766e" fontSize="10.5">
                Auto Mix · 60–250% Fonts
              </text>
              <text x="595" y="128" textAnchor="middle" fill="#0f766e" fontSize="10.5">
                Fade · Slice · Bounce · Wipe
              </text>

              {/* Node 4: Final Output */}
              <rect x="760" y="62" width="205" height="86" rx="14" fill="#ecfdf5" stroke="#10b981" strokeWidth="1.5" />
              <text x="862" y="92" textAnchor="middle" fill="#064e3b" fontSize="13" fontWeight="700">
                final_video.mp4
              </text>
              <text x="862" y="112" textAnchor="middle" fill="#047857" fontSize="10.5">
                Consent Gate · 1080×1920
              </text>
              <text x="862" y="128" textAnchor="middle" fill="#047857" fontSize="10.5">
                Size Check · Live ETA Bar
              </text>
            </svg>
          </div>
        </section>

        {/* Two Quick-Start Paths */}
        <section className="grid gap-5 md:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Upload className="h-4 w-4 text-teal-600" />
              Path A: You Already Have Videos (₹0)
            </h3>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-xs leading-relaxed text-slate-700">
              <li>
                Open <strong>Studio &amp; Render</strong> (<code className="rounded bg-slate-100 px-1">/</code>) and select or create a folder (e.g. <code className="rounded bg-slate-100 px-1">Mumbai</code>).
              </li>
              <li>
                Open the <strong>Upload Media</strong> tab (or upload per scene) and drop <code className="rounded bg-slate-100 px-1">clip01.mp4</code>, <code className="rounded bg-slate-100 px-1">voice01.m4a</code>, optional <code className="rounded bg-slate-100 px-1">music.mp3</code>, and <code className="rounded bg-slate-100 px-1">captions.csv</code>.
              </li>
              <li>
                In the Sequence Manager: uncheck scenes to skip, use <strong>↑ / ↓</strong> to change order, edit titles/captions inline, or click <strong>Regen Voice</strong>.
              </li>
              <li>
                Switch to <strong>Styles &amp; Fonts</strong> to pick Canva presets (or Auto Mix + Shuffle), adjust font sizes up to <strong>250%</strong>, click <strong>Reload Preview</strong>, and click <strong>Render</strong>.
              </li>
            </ol>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <h3 className="flex items-center gap-2 text-base font-bold text-slate-900">
              <Wand2 className="h-4 w-4 text-rose-600" />
              Path B: Start From Prompt or Script
            </h3>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-xs leading-relaxed text-slate-700">
              <li>
                <em>Optional:</em> Add a BYOK key (Gemini / Groq / OpenAI / Claude) or Custom Provider and upload <code className="rounded bg-slate-100 px-1">design.md</code> in <strong>PHASE 1 · Setup &amp; Keys</strong> (<code className="rounded bg-slate-100 px-1">/settings</code>).
              </li>
              <li>
                Go to <strong>PHASE 2 · Script, Ref &amp; Plan</strong> (<code className="rounded bg-slate-100 px-1">/create</code>), upload your optional <strong>Primary Character Reference</strong>, choose <strong>Paste Script (₹0)</strong> or <strong>AI Prompt</strong>, confirm owner rights, and review the generated <strong>Master Plan &amp; Conflicts</strong>.
              </li>
              <li>
                In the <strong>Storyboard Editor</strong>: drag &amp; drop or click <strong>Upload Video</strong> per scene (click any thumbnail to preview), collapse/reorder scenes (<code className="rounded bg-slate-100 px-1">↑ ↓</code>), and click <strong>Generate (₹0)</strong> for Hindi/English narration via <code className="rounded bg-slate-100 px-1">edge-tts</code>. Use the top <strong>Logs</strong> button anytime to inspect diagnostics inline.
              </li>
              <li>
                Watch the sticky <strong>Save CSV &amp; Scenes</strong> bar for unsaved edits, then click <strong>Next: Step 3 · Studio &amp; Render</strong> — your project folder and all settings carry over automatically!
              </li>
            </ol>
          </div>
        </section>

        {/* File Naming & Guardrails Cheat Sheet */}
        <section className="grid gap-5 md:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
              <FolderOpen className="h-4 w-4 text-amber-600" />
              File Naming Cheat-Sheet (<code className="rounded bg-slate-100 px-1 text-slate-800">content/&lt;project&gt;/</code>)
            </h3>
            <div className="space-y-2 text-xs text-slate-700">
              <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                <code className="font-semibold text-amber-700">clip01.mp4, clip02.mp4…</code>
                <span className="text-slate-500">Scene videos (≤ 5 MB default)</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                <code className="font-semibold text-sky-700">voice01.m4a / .mp3</code>
                <span className="text-slate-500">Optional narration (≤ 2 MB default)</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                <code className="font-semibold text-teal-700">music.mp3</code>
                <span className="text-slate-500">Optional looped BG music (≤ 10 MB)</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                <code className="font-semibold text-rose-700">captions.csv</code>
                <span className="text-slate-500">Use <code className="rounded bg-white px-1">|</code> to split caption beats</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                <code className="font-semibold text-indigo-700">character_ref.*</code>
                <span className="text-slate-500">Primary character ref (+ scene overrides)</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                <code className="font-semibold text-slate-700">logs/*.log</code>
                <span className="text-slate-500">View inline via top <strong>Logs</strong> button</span>
              </div>
              <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
                <code className="font-semibold text-indigo-700">design.md</code>
                <span className="text-slate-500">Optional brand colors &amp; font rules</span>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-slate-900">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Controls &amp; Safety Tips
            </h3>
            <ul className="space-y-2.5 text-xs text-slate-700">
              <li className="flex items-start gap-2">
                <Sliders className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                <span>
                  <strong>All selections persist</strong> in your browser when switching between Setup, Script, and Studio tabs.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Mic className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-600" />
                <span>
                  <strong>Clip Original Audio:</strong> set to <em>Mute</em> (voice only), <em>Duck</em> (18% under voice), or <em>Keep</em>.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <RefreshCw className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-600" />
                <span>
                  <strong>Style Refresh:</strong> rotates free Google Fonts + WCAG-safe palettes every 15–30 days without altering old videos.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <FileCode2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
                <span>
                  <strong>Owner responsibility:</strong> consent checkboxes are logged per project in <code className="rounded bg-slate-100 px-1">.consent-log.json</code> before AI generation and rendering.
                </span>
              </li>
            </ul>
          </div>
        </section>
      </main>
    </div>
  );
}
