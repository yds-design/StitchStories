import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import type { MotionStylePreset } from "./types";

export interface StylePack {
  id: string;
  name: string;
  mood: string;
  source: "curated_free" | "llm_generated";
  palette: {
    primary: string;
    secondary: string;
    tertiary: string;
    cream: string;
    cardBg: string;
  };
  titleAccents: Array<{ primary: string; badge: string; bg: string }>;
  preferredMotions: Exclude<MotionStylePreset, "auto">[];
}

export interface StyleLibraryState {
  refreshIntervalDays: number;
  lastRefreshedAt: string;
  nextRefreshAt: string;
  activePackId: string;
  rotationHistory: string[];
  packs: StylePack[];
}

export const BUILTIN_STYLE_PACKS: StylePack[] = [
  {
    id: "street-diary-editorial",
    name: "Street Diary Editorial",
    mood: "Warm Canva travel magazine · Playfair + Montserrat",
    source: "curated_free",
    palette: {
      primary: "#FFE66D",
      secondary: "#00F5D4",
      tertiary: "#FF477E",
      cream: "#FFF8EB",
      cardBg: "rgba(18, 14, 20, 0.78)",
    },
    titleAccents: [
      { primary: "#FFE66D", badge: "#B03060", bg: "rgba(22, 12, 20, 0.82)" },
      { primary: "#00F5D4", badge: "#0F766E", bg: "rgba(12, 20, 32, 0.82)" },
      { primary: "#FF477E", badge: "#BE185D", bg: "rgba(22, 14, 28, 0.82)" },
      { primary: "#FF9F43", badge: "#B45309", bg: "rgba(24, 18, 12, 0.82)" },
    ],
    preferredMotions: ["fade_in_out", "slice_in_out", "rise_fade", "pop_bounce"],
  },
  {
    id: "monsoon-glass",
    name: "Monsoon Glass",
    mood: "Cool teal-indigo frosted reel · Minimal & airy",
    source: "curated_free",
    palette: {
      primary: "#67E8F9",
      secondary: "#A5B4FC",
      tertiary: "#FDE68A",
      cream: "#F8FAFC",
      cardBg: "rgba(15, 23, 42, 0.68)",
    },
    titleAccents: [
      { primary: "#67E8F9", badge: "#0284C7", bg: "rgba(15, 23, 42, 0.78)" },
      { primary: "#A5B4FC", badge: "#4F46E5", bg: "rgba(17, 24, 39, 0.78)" },
      { primary: "#FDE68A", badge: "#0E7490", bg: "rgba(12, 25, 38, 0.78)" },
      { primary: "#5EEAD4", badge: "#0F766E", bg: "rgba(10, 22, 28, 0.78)" },
    ],
    preferredMotions: ["slice_in_out", "fade_in_out", "wipe_reveal", "slide_sweep"],
  },
  {
    id: "festive-marigold",
    name: "Festive Marigold",
    mood: "Vibrant saffron, ruby & gold · High-energy Indian travel",
    source: "curated_free",
    palette: {
      primary: "#FBBF24",
      secondary: "#FB7185",
      tertiary: "#34D399",
      cream: "#FFFBEB",
      cardBg: "rgba(32, 14, 12, 0.80)",
    },
    titleAccents: [
      { primary: "#FBBF24", badge: "#DC2626", bg: "rgba(36, 14, 10, 0.84)" },
      { primary: "#FB7185", badge: "#D97706", bg: "rgba(32, 10, 20, 0.84)" },
      { primary: "#34D399", badge: "#B91C1C", bg: "rgba(14, 24, 18, 0.84)" },
      { primary: "#FDBA74", badge: "#9D174D", bg: "rgba(30, 14, 18, 0.84)" },
    ],
    preferredMotions: ["pop_bounce", "stamp_drop", "slice_in_out", "split_curtain"],
  },
  {
    id: "retro-postcard",
    name: "Retro Postcard",
    mood: "Sunlit coral, cream & sage · Nostalgic story cards",
    source: "curated_free",
    palette: {
      primary: "#FDA4AF",
      secondary: "#BEF264",
      tertiary: "#FCD34D",
      cream: "#FEFCE8",
      cardBg: "rgba(28, 25, 23, 0.80)",
    },
    titleAccents: [
      { primary: "#FCD34D", badge: "#9F1239", bg: "rgba(28, 25, 23, 0.84)" },
      { primary: "#BEF264", badge: "#3F6212", bg: "rgba(24, 28, 20, 0.84)" },
      { primary: "#FDA4AF", badge: "#9A3412", bg: "rgba(30, 22, 22, 0.84)" },
      { primary: "#FDBA74", badge: "#155E75", bg: "rgba(22, 26, 28, 0.84)" },
    ],
    preferredMotions: ["fade_in_out", "rise_fade", "split_curtain", "stamp_drop"],
  },
  {
    id: "neon-desi-pop",
    name: "Neon Desi Pop",
    mood: "Bold electric lime, cyan & hot pink · Viral Shorts energy",
    source: "curated_free",
    palette: {
      primary: "#A3E635",
      secondary: "#22D3EE",
      tertiary: "#F472B6",
      cream: "#FFFFFF",
      cardBg: "rgba(9, 9, 14, 0.88)",
    },
    titleAccents: [
      { primary: "#A3E635", badge: "#DB2777", bg: "rgba(9, 9, 14, 0.90)" },
      { primary: "#22D3EE", badge: "#7C3AED", bg: "rgba(9, 12, 22, 0.90)" },
      { primary: "#F472B6", badge: "#0891B2", bg: "rgba(18, 9, 18, 0.90)" },
      { primary: "#FACC15", badge: "#EA580C", bg: "rgba(12, 10, 8, 0.90)" },
    ],
    preferredMotions: ["slice_in_out", "pop_bounce", "slide_sweep", "wipe_reveal"],
  },
  {
    id: "minimal-slate",
    name: "Minimal Slate",
    mood: "Clean white, champagne & graphite · Documentary feel",
    source: "curated_free",
    palette: {
      primary: "#E2E8F0",
      secondary: "#F59E0B",
      tertiary: "#38BDF8",
      cream: "#F8FAFC",
      cardBg: "rgba(15, 23, 42, 0.72)",
    },
    titleAccents: [
      { primary: "#F59E0B", badge: "#334155", bg: "rgba(15, 23, 42, 0.82)" },
      { primary: "#38BDF8", badge: "#1E293B", bg: "rgba(15, 23, 42, 0.82)" },
      { primary: "#E2E8F0", badge: "#475569", bg: "rgba(15, 23, 42, 0.82)" },
      { primary: "#FCD34D", badge: "#0F172A", bg: "rgba(15, 23, 42, 0.82)" },
    ],
    preferredMotions: ["fade_in_out", "wipe_reveal", "rise_fade", "slice_in_out"],
  },
];

const LIBRARY_PATH = path.resolve(process.cwd(), "config", "style-library.json");

function clampInterval(days: number): number {
  return Math.min(30, Math.max(15, Math.round(days || 21)));
}

function addDaysIso(fromMs: number, days: number): string {
  return new Date(fromMs + days * 24 * 60 * 60 * 1000).toISOString();
}

function pickNextPack(packs: StylePack[], currentId: string, history: string[]): StylePack {
  const recent = new Set(history.slice(-Math.max(1, packs.length - 1)));
  recent.add(currentId);
  const candidates = packs.filter((p) => !recent.has(p.id));
  const pool = candidates.length > 0 ? candidates : packs.filter((p) => p.id !== currentId);
  const finalPool = pool.length > 0 ? pool : packs;
  return finalPool[Math.floor(Math.random() * finalPool.length)];
}

export async function readOrInitStyleLibrary(
  intervalDays = 21
): Promise<{ state: StyleLibraryState; refreshedNow: boolean; activePack: StylePack }> {
  await fsp.mkdir(/*turbopackIgnore: true*/ path.dirname(LIBRARY_PATH), { recursive: true });
  const interval = clampInterval(intervalDays);

  let state: StyleLibraryState | null = null;
  try {
    if (fs.existsSync(/*turbopackIgnore: true*/ LIBRARY_PATH)) {
      const raw = await fsp.readFile(/*turbopackIgnore: true*/ LIBRARY_PATH, "utf-8");
      state = JSON.parse(raw) as StyleLibraryState;
    }
  } catch {
    state = null;
  }

  const now = Date.now();
  if (!state || !Array.isArray(state.packs) || state.packs.length === 0) {
    const first = BUILTIN_STYLE_PACKS[0];
    state = {
      refreshIntervalDays: interval,
      lastRefreshedAt: new Date(now).toISOString(),
      nextRefreshAt: addDaysIso(now, interval),
      activePackId: first.id,
      rotationHistory: [first.id],
      packs: BUILTIN_STYLE_PACKS,
    };
    await fsp.writeFile(
      /*turbopackIgnore: true*/ LIBRARY_PATH,
      JSON.stringify(state, null, 2),
      "utf-8"
    );
    return { state, refreshedNow: false, activePack: first };
  }

  // Keep interval synced with settings
  const nextRefreshMs = Date.parse(state.nextRefreshAt);
  let refreshedNow = false;
  if (!Number.isFinite(nextRefreshMs) || now >= nextRefreshMs) {
    const nextPack = pickNextPack(state.packs, state.activePackId, state.rotationHistory);
    state = {
      ...state,
      refreshIntervalDays: interval,
      lastRefreshedAt: new Date(now).toISOString(),
      nextRefreshAt: addDaysIso(now, interval),
      activePackId: nextPack.id,
      rotationHistory: [...state.rotationHistory.slice(-11), nextPack.id],
    };
    refreshedNow = true;
    await fsp.writeFile(
      /*turbopackIgnore: true*/ LIBRARY_PATH,
      JSON.stringify(state, null, 2),
      "utf-8"
    );
  } else if (state.refreshIntervalDays !== interval) {
    state.refreshIntervalDays = interval;
    state.nextRefreshAt = addDaysIso(Date.parse(state.lastRefreshedAt) || now, interval);
    await fsp.writeFile(
      /*turbopackIgnore: true*/ LIBRARY_PATH,
      JSON.stringify(state, null, 2),
      "utf-8"
    );
  }

  const activePack =
    state.packs.find((p) => p.id === state!.activePackId) ?? state.packs[0];
  return { state, refreshedNow, activePack };
}

export async function forceRefreshStylePack(
  intervalDays = 21,
  specificPackId?: string
): Promise<{ state: StyleLibraryState; activePack: StylePack }> {
  const { state } = await readOrInitStyleLibrary(intervalDays);
  const now = Date.now();
  const interval = clampInterval(intervalDays);

  const chosen = specificPackId
    ? state.packs.find((p) => p.id === specificPackId) ??
      pickNextPack(state.packs, state.activePackId, state.rotationHistory)
    : pickNextPack(state.packs, state.activePackId, state.rotationHistory);

  const next: StyleLibraryState = {
    ...state,
    refreshIntervalDays: interval,
    lastRefreshedAt: new Date(now).toISOString(),
    nextRefreshAt: addDaysIso(now, interval),
    activePackId: chosen.id,
    rotationHistory: [...state.rotationHistory.slice(-11), chosen.id],
  };

  await fsp.writeFile(
    /*turbopackIgnore: true*/ LIBRARY_PATH,
    JSON.stringify(next, null, 2),
    "utf-8"
  );
  return { state: next, activePack: chosen };
}
