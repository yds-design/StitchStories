import type {
  CaptionSourceColumn,
  CaptionStylePreset,
  CaptionTheme,
  MotionStylePreset,
  TitleStylePreset,
} from "./types";

export const VIDEO_WIDTH = 1080;
export const VIDEO_HEIGHT = 1920;
export const VIDEO_FPS = 30;

export const DEFAULT_FOLDER = "Mumbai";
export const DEFAULT_SLOW_MO = 1.25; // Matches city_video_maker.ipynb (setpts=1.25*PTS, atempo=0.8)
export const DEFAULT_MUSIC_VOLUME = 0.1; // Matches MUSIC_VOLUME = 0.10
export const DEFAULT_CAPTION_STYLE: CaptionStylePreset = "auto";
export const DEFAULT_TITLE_STYLE: TitleStylePreset = "auto";
export const DEFAULT_MOTION_STYLE: MotionStylePreset = "auto";
export const DEFAULT_CAPTION_COLUMN: CaptionSourceColumn = "captions";
export const DEFAULT_TITLE_FONT_SCALE = 1.0;
export const DEFAULT_CAPTION_FONT_SCALE = 1.0;
export const DEFAULT_STYLE_SEED = 1;
export const MIN_FONT_SCALE = 0.6;
export const MAX_FONT_SCALE = 2.5;

export const TITLE_BADGE = {
  y: 160,
  fontSize: 58,
  fill: "#FFFFFF",
  box: "rgba(176, 48, 96, 0.902)",
  visibleUntilSec: 3.4,
  fadeInSec: 0.45,
  fadeOutSec: 0.45,
  slideInSec: 0.6,
  slideOffsetPx: -90,
  borderRadius: 22,
  padX: 38,
  padY: 24,
  maxWidth: 940,
} as const;

export const CAPTION_STYLE = {
  y: 1360,
  fontSize: 72,
  startDelaySec: 0.38,
  voiceDelaySec: 0.3,
  borderRadius: 24,
  padX: 38,
  padY: 26,
  maxWidth: 940,
  lineHeight: 1.24,
} as const;

// Exact CAPTION_THEMES palette preserved & enhanced for Canva mix-and-match accents
export const CAPTION_THEMES: readonly CaptionTheme[] = [
  {
    name: "Lemon Yellow",
    fill: "#FFE66D",
    box: "rgba(14, 14, 18, 0.78)",
    bold: true,
  },
  {
    name: "Electric Teal",
    fill: "#00F5D4",
    box: "rgba(16, 20, 34, 0.80)",
    bold: true,
  },
  {
    name: "Vivid Magenta",
    fill: "#FF477E",
    box: "rgba(28, 12, 34, 0.80)",
    bold: true,
  },
  {
    name: "Warm Cream",
    fill: "#FFF8EB",
    box: "rgba(18, 14, 16, 0.72)",
    bold: false,
  },
] as const;

export const CAPTION_STYLE_OPTIONS: readonly {
  value: CaptionStylePreset;
  label: string;
  desc: string;
  accent: string;
  bg: string;
  sampleText: string;
}[] = [
  {
    value: "auto",
    label: "Canva Mix & Match",
    desc: "Rotates all 4 artistic font & color styles",
    accent: "#FFE66D",
    bg: "#B03060",
    sampleText: "Mix & Match!",
  },
  {
    value: "editorial",
    label: "Postcard Editorial",
    desc: "Playfair italic serif + warm gold bar",
    accent: "#FFF8EB",
    bg: "#3b232d",
    sampleText: "Grand hai!",
  },
  {
    value: "neon_pop",
    label: "Street Neon Pop",
    desc: "Bebas Neue sticker + magenta drop shadow",
    accent: "#FFE66D",
    bg: "#111827",
    sampleText: "STREET POP!",
  },
  {
    value: "handwritten",
    label: "Handwritten Note",
    desc: "Caveat brush script + tilted travel tape",
    accent: "#00F5D4",
    bg: "#1e1b4b",
    sampleText: "So scenic!",
  },
  {
    value: "glass",
    label: "Minimal Glass",
    desc: "Poppins frosted glass + accent stripe",
    accent: "#00F5D4",
    bg: "#0f172a",
    sampleText: "Clean glass",
  },
] as const;

export const TITLE_STYLE_OPTIONS: readonly {
  value: TitleStylePreset;
  label: string;
  desc: string;
  accent: string;
}[] = [
  {
    value: "auto",
    label: "Auto Mix",
    desc: "Rotates all 4 animated title cards",
    accent: "#FFE66D",
  },
  {
    value: "editorial_stamp",
    label: "Editorial Stamp",
    desc: "Dark frosted badge + gold underline",
    accent: "#FFE66D",
  },
  {
    value: "postcard_ribbon",
    label: "Postcard Ribbon",
    desc: "Tilted ribbon with location pin icon",
    accent: "#00F5D4",
  },
  {
    value: "poster_stack",
    label: "Poster Stack",
    desc: "Stacked STOP tag + bold Bebas title",
    accent: "#FF477E",
  },
  {
    value: "glass_capsule",
    label: "Glass Capsule",
    desc: "Minimal frosted pill with glowing dot",
    accent: "#FF9F43",
  },
] as const;

export const MOTION_STYLE_OPTIONS: readonly {
  value: MotionStylePreset;
  label: string;
}[] = [
  { value: "auto", label: "Auto Mix (8 animations)" },
  { value: "fade_in_out", label: "Fade In / Out" },
  { value: "slice_in_out", label: "Slice In / Out" },
  { value: "rise_fade", label: "Rise & Fade" },
  { value: "pop_bounce", label: "Pop Bounce" },
  { value: "slide_sweep", label: "Slide Sweep" },
  { value: "stamp_drop", label: "Stamp Drop" },
  { value: "wipe_reveal", label: "Wipe Reveal" },
  { value: "split_curtain", label: "Split Curtain" },
] as const;

export const FREE_VOICE_OPTIONS = [
  { id: "hi-IN-MadhurNeural", label: "Hindi — Madhur (Male)" },
  { id: "hi-IN-SwaraNeural", label: "Hindi — Swara (Female)" },
  { id: "en-IN-PrabhatNeural", label: "Indian English — Prabhat (Male)" },
  { id: "en-IN-NeerjaNeural", label: "Indian English — Neerja (Female)" },
  { id: "en-US-AriaNeural", label: "US English — Aria (Female)" },
  { id: "en-US-GuyNeural", label: "US English — Guy (Male)" },
] as const;
