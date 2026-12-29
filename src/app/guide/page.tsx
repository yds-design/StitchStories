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
    title: "Setup & Design",
    href: "/settings",
    color: "from-indigo-600/30 to-slate-900 border-indigo-500/40",
    badge: "bg-indigo-500/20 text-indigo-300",
    icon: Settings,
    bullets: [
      "Upload optional global design.md (colors & fonts)",
      "Set file-size caps (5 MB clip, max output MB → max scenes)",
      "Add optional BYOK API keys (Gemini / Groq / OpenAI / Claude)",
      "Auto-refresh Canva-inspired style packs every 15–30 days",
    ],
  },
  {
    step: "02",
    title: "Script & Assets",
    href: "/create",
    color: "from-rose-600/30 to-slate-900 border-rose-500/40",
    badge: "bg-rose-500/20 text-rose-300",
    icon: Wand2,
    bullets: [
      "Paste a script (₹0, no API key) OR generate via AI prompt",
      "Mix own uploads with AI per scene (video, image, audio)",
      "Generate free Hindi / Indian English voices (edge-tts)",
      "Save directly to content/<project>/captions.csv & scenes.json",
    ],
  },
  {
    step: "03",
    title: "Arrange & Style",
    href: "/",
    color: "from-amber-600/25 to-slate-900 border-amber-500/40",
    badge: "bg-amber-500/20 text-amber-300",
    icon: Layers,
    bullets: [
      "Select / deselect scenes, reorder ↑ ↓, inline edit, or delete",
      "Regenerate voice or reload folder from disk anytime",
      "Auto Mix non-repeating Canva captions, titles & 8 motions",
      "Tune Title & Caption font sizes from 60% to 250%",
    ],
  },
  {
    step: "04",
    title: "Preview & Export",
    href: "/",
    color: "from-emerald-600/25 to-slate-900 border-emerald-500/40",
    badge: "bg-emerald-500/20 text-emerald-300",
    icon: Film,
    bullets: [
      "Scrub full 9:16 video live in the sticky preview pane",
      "Choose Keep Previous vs New Styling + confirm owner rights",
      "Render H.264/AAC MP4 with persistent progress bar & ETA",
      "Download out/<project>/final_video.mp4 (size checked)",
    ],
  },
];

export default function GuidePage() {
  return (
    <div className="min-h-screen bg-[#090d16] text-slate-100">
      <AppHeader sectionLabel="How to Use · Visual Workflow Guide" />

      <main className="mx-auto max-w-6xl space-y-8 px-6 py-8">
        {/* Hero */}
        <section className="rounded-2xl border border-slate-800 bg-gradient-to-br from-slate-900 via-[#0d1322] to-rose-950/30 p-7">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="max-w-2xl">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-300">
                <Palette className="h-3.5 w-3.5" />
                Complete Visual Workflow
              </span>
              <h1 className="mt-3 text-2xl font-extrabold tracking-tight text-white">
                How to Use StitchStories
              </h1>
              <p className="mt-2 text-sm leading-relaxed text-slate-300">
                StitchStories turns your own clips, images, narration, CSVs, or AI prompts
                into stitched <strong>1080×1920 vertical videos</strong> with Canva-inspired
                captions, animated title cards, and Hindi/English font support — all rendered
                locally on your laptop.
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Link
                href="/create"
                className="inline-flex items-center gap-2 rounded-xl bg-rose-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-rose-600"
              >
                Start Creating
                <ArrowRight className="h-4 w-4" />
              </Link>
              <Link
                href="/"
                className="inline-flex items-center gap-2 rounded-xl border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-semibold text-slate-200 hover:bg-slate-800"
              >
                Open Studio
              </Link>
            </div>
          </div>
        </section>

        {/* Visual Flow Diagram */}
        <section className="space-y-4">
          <h2 className="text-sm font-bold uppercase tracking-wider text-slate-400">
            End-to-End Flow Diagram
          </h2>

          <div className="grid gap-4 lg:grid-cols-4">
            {FLOW_NODES.map((node, idx) => {
              const Icon = node.icon;
              return (
                <div key={node.step} className="relative flex flex-col">
                  <div
                    className={`flex-1 rounded-2xl border bg-gradient-to-b p-5 ${node.color}`}
                  >
                    <div className="mb-3 flex items-center justify-between">
                      <span
                        className={`rounded-full px-2.5 py-0.5 font-mono text-xs font-bold ${node.badge}`}
                      >
                        STEP {node.step}
                      </span>
                      <Icon className="h-5 w-5 text-slate-200" />
                    </div>
                    <h3 className="text-base font-bold text-white">{node.title}</h3>
                    <ul className="mt-3 space-y-2 text-xs text-slate-300">
                      {node.bullets.map((b) => (
                        <li key={b} className="flex items-start gap-2">
                          <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                          <span>{b}</span>
                        </li>
                      ))}
                    </ul>
                    <Link
                      href={node.href}
                      className="mt-4 inline-flex items-center gap-1 text-xs font-semibold text-amber-300 hover:text-amber-200"
                    >
                      Go to {node.title}
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Link>
                  </div>

                  {idx < FLOW_NODES.length - 1 ? (
                    <div className="hidden items-center justify-center lg:flex lg:absolute lg:-right-3 lg:top-1/2 lg:z-10 lg:-translate-y-1/2">
                      <span className="flex h-6 w-6 items-center justify-center rounded-full border border-slate-700 bg-[#090d16] text-amber-300 shadow">
                        <ArrowRight className="h-3.5 w-3.5" />
                      </span>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>

          {/* Visual Branch Diagram (SVG) */}
          <div className="overflow-x-auto rounded-2xl border border-slate-800 bg-slate-950/80 p-5">
            <svg
              viewBox="0 0 980 210"
              className="mx-auto w-full max-w-4xl"
              role="img"
              aria-label="StitchStories hybrid upload and AI pipeline diagram"
            >
              <defs>
                <linearGradient id="accentLine" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor="#f43f5e" />
                  <stop offset="50%" stopColor="#fbbf24" />
                  <stop offset="100%" stopColor="#2dd4bf" />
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
                stroke="#2dd4bf"
                strokeWidth="2"
                strokeDasharray="6 5"
                fill="none"
              />
              <text
                x="468"
                y="198"
                textAnchor="middle"
                fill="#5eead4"
                fontSize="11"
                fontFamily="system-ui, sans-serif"
              >
                Auto-refresh free Style Packs every 15–30 days (old projects stay locked)
              </text>

              {/* Node 1A: Own Uploads */}
              <rect x="10" y="25" width="165" height="68" rx="14" fill="#1e293b" stroke="#475569" />
              <text x="92" y="53" textAnchor="middle" fill="#fff" fontSize="13" fontWeight="700">
                Own Uploads
              </text>
              <text x="92" y="73" textAnchor="middle" fill="#94a3b8" fontSize="10.5">
                clip01.mp4 · voice · CSV · md
              </text>

              {/* Node 1B: AI Prompt */}
              <rect x="10" y="117" width="165" height="68" rx="14" fill="#3b1d2e" stroke="#f43f5e" />
              <text x="92" y="145" textAnchor="middle" fill="#fff" fontSize="13" fontWeight="700">
                AI Prompt / Script
              </text>
              <text x="92" y="165" textAnchor="middle" fill="#fda4af" fontSize="10.5">
                BYOK LLM + Free edge-tts
              </text>

              {/* Node 2: Validation & Budget */}
              <rect x="250" y="62" width="180" height="86" rx="14" fill="#172033" stroke="#fbbf24" />
              <text x="340" y="92" textAnchor="middle" fill="#fde68a" fontSize="13" fontWeight="700">
                Checks &amp; Scene Desk
              </text>
              <text x="340" y="112" textAnchor="middle" fill="#cbd5e1" fontSize="10.5">
                5 MB cap · maxScenes budget
              </text>
              <text x="340" y="128" textAnchor="middle" fill="#cbd5e1" fontSize="10.5">
                Select · Reorder · Regen · Edit
              </text>

              {/* Node 3: Canva Stitcher */}
              <rect x="505" y="62" width="180" height="86" rx="14" fill="#132a2c" stroke="#2dd4bf" />
              <text x="595" y="92" textAnchor="middle" fill="#99f6e4" fontSize="13" fontWeight="700">
                Remotion Studio
              </text>
              <text x="595" y="112" textAnchor="middle" fill="#cbd5e1" fontSize="10.5">
                Auto Mix · 60–250% Fonts
              </text>
              <text x="595" y="128" textAnchor="middle" fill="#cbd5e1" fontSize="10.5">
                Fade · Slice · Bounce · Wipe
              </text>

              {/* Node 4: Final Output */}
              <rect x="760" y="62" width="205" height="86" rx="14" fill="#10291e" stroke="#34d399" />
              <text x="862" y="92" textAnchor="middle" fill="#6ee7b7" fontSize="13" fontWeight="700">
                final_video.mp4
              </text>
              <text x="862" y="112" textAnchor="middle" fill="#cbd5e1" fontSize="10.5">
                Consent Gate · 1080×1920
              </text>
              <text x="862" y="128" textAnchor="middle" fill="#cbd5e1" fontSize="10.5">
                Size Check · Live ETA Bar
              </text>
            </svg>
          </div>
        </section>

        {/* Two Quick-Start Paths */}
        <section className="grid gap-5 md:grid-cols-2">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
            <h3 className="flex items-center gap-2 text-base font-bold text-white">
              <Upload className="h-4 w-4 text-teal-300" />
              Path A: You Already Have Videos (₹0)
            </h3>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-xs leading-relaxed text-slate-300">
              <li>
                Open <strong>Studio &amp; Render</strong> (<code>/</code>) and select or create a folder (e.g. <code>Mumbai</code>).
              </li>
              <li>
                Open the <strong>Upload Media</strong> tab and drop <code>clip01.mp4</code>, <code>clip02.mp4</code>…, optional <code>voice01.mp3</code>…, optional <code>music.mp3</code>, and <code>captions.csv</code>.
              </li>
              <li>
                In the Sequence table: uncheck scenes to skip, use <strong>↑ / ↓</strong> to change order, edit titles/captions inline, or click <strong>Regen Voice</strong>.
              </li>
              <li>
                Switch to <strong>Styles &amp; Fonts</strong> to pick Canva presets (or Auto Mix + Shuffle), adjust font sizes up to <strong>250%</strong>, preview live on the right, and click <strong>Render final_video.mp4</strong>.
              </li>
            </ol>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
            <h3 className="flex items-center gap-2 text-base font-bold text-white">
              <Wand2 className="h-4 w-4 text-rose-400" />
              Path B: Start From Prompt or Script
            </h3>
            <ol className="mt-3 list-decimal space-y-2 pl-5 text-xs leading-relaxed text-slate-300">
              <li>
                <em>Optional:</em> Add a BYOK API key (Gemini / Groq / OpenAI / Claude) and upload your <code>design.md</code> in <strong>Setup &amp; Design</strong> (<code>/settings</code>).
              </li>
              <li>
                Go to <strong>Script &amp; Assets</strong> (<code>/create</code>), choose <strong>Paste Script (₹0)</strong> or <strong>AI Prompt</strong>, confirm owner rights, and generate your storyboard.
              </li>
              <li>
                Click <strong>Generate Voice (₹0)</strong> per scene to create crisp Hindi/English narration via <code>edge-tts</code>.
              </li>
              <li>
                Click <strong>Next: Step 3 · Studio &amp; Render</strong> — your project folder and all settings carry over automatically!
              </li>
            </ol>
          </div>
        </section>

        {/* File Naming & Guardrails Cheat Sheet */}
        <section className="grid gap-5 md:grid-cols-2">
          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
              <FolderOpen className="h-4 w-4 text-amber-300" />
              File Naming Cheat-Sheet (<code>content/&lt;project&gt;/</code>)
            </h3>
            <div className="space-y-2 text-xs text-slate-300">
              <div className="flex items-center justify-between rounded-lg bg-slate-950 px-3 py-2">
                <code className="text-amber-300">clip01.mp4, clip02.mp4…</code>
                <span className="text-slate-400">Scene videos (≤ 5 MB default)</span>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-950 px-3 py-2">
                <code className="text-sky-300">voice01.m4a / .mp3</code>
                <span className="text-slate-400">Optional narration (≤ 2 MB default)</span>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-950 px-3 py-2">
                <code className="text-teal-300">music.mp3</code>
                <span className="text-slate-400">Optional looped BG music (≤ 10 MB)</span>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-950 px-3 py-2">
                <code className="text-rose-300">captions.csv</code>
                <span className="text-slate-400">Use <code>|</code> to split caption beats</span>
              </div>
              <div className="flex items-center justify-between rounded-lg bg-slate-950 px-3 py-2">
                <code className="text-indigo-300">design.md</code>
                <span className="text-slate-400">Optional brand colors &amp; font rules</span>
              </div>
            </div>
          </div>

          <div className="rounded-2xl border border-slate-800 bg-slate-900/60 p-6">
            <h3 className="mb-3 flex items-center gap-2 text-sm font-bold text-white">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              Controls &amp; Safety Tips
            </h3>
            <ul className="space-y-2.5 text-xs text-slate-300">
              <li className="flex items-start gap-2">
                <Sliders className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-300" />
                <span>
                  <strong>All selections persist</strong> in your browser when switching between Setup, Script, and Studio tabs.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <Mic className="mt-0.5 h-3.5 w-3.5 shrink-0 text-sky-300" />
                <span>
                  <strong>Clip Original Audio:</strong> set to <em>Mute</em> (voice only), <em>Duck</em> (18% under voice), or <em>Keep</em>.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <RefreshCw className="mt-0.5 h-3.5 w-3.5 shrink-0 text-teal-300" />
                <span>
                  <strong>Style Refresh:</strong> rotates free Google Fonts + WCAG-safe palettes every 15–30 days without altering old videos.
                </span>
              </li>
              <li className="flex items-start gap-2">
                <FileCode2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-300" />
                <span>
                  <strong>Owner responsibility:</strong> consent checkboxes are logged per project in <code>.consent-log.json</code> before AI generation and rendering.
                </span>
              </li>
            </ul>
          </div>
        </section>
      </main>
    </div>
  );
}
