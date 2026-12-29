import { loadFont as loadBebasNeue } from "@remotion/google-fonts/BebasNeue";
import { loadFont as loadCaveat } from "@remotion/google-fonts/Caveat";
import { loadFont as loadMontserrat } from "@remotion/google-fonts/Montserrat";
import { loadFont as loadNotoDevanagari } from "@remotion/google-fonts/NotoSansDevanagari";
import { loadFont as loadPlayfair } from "@remotion/google-fonts/PlayfairDisplay";
import { loadFont as loadPoppins } from "@remotion/google-fonts/Poppins";

const { fontFamily: montserrat } = loadMontserrat("normal", {
  weights: ["500", "700", "800"],
  subsets: ["latin"],
});

const { fontFamily: playfairItalic } = loadPlayfair("italic", {
  weights: ["700"],
  subsets: ["latin"],
});

const { fontFamily: playfair } = loadPlayfair("normal", {
  weights: ["700"],
  subsets: ["latin"],
});

const { fontFamily: poppins } = loadPoppins("normal", {
  weights: ["400", "600", "700"],
  subsets: ["latin", "devanagari"],
});

const { fontFamily: caveat } = loadCaveat("normal", {
  weights: ["600", "700"],
  subsets: ["latin"],
});

const { fontFamily: bebasNeue } = loadBebasNeue("normal", {
  weights: ["400"],
  subsets: ["latin"],
});

const { fontFamily: devanagari } = loadNotoDevanagari("normal", {
  weights: ["400", "700"],
  subsets: ["devanagari"],
});

export const FONTS = {
  montserrat: `${montserrat}, ${devanagari}, sans-serif`,
  playfairItalic: `${playfairItalic}, ${playfair}, ${devanagari}, serif`,
  playfair: `${playfair}, ${devanagari}, serif`,
  poppins: `${poppins}, ${devanagari}, sans-serif`,
  caveat: `${caveat}, ${devanagari}, cursive`,
  bebasNeue: `${bebasNeue}, ${montserrat}, ${devanagari}, sans-serif`,
  devanagari: `${devanagari}, ${poppins}, sans-serif`,
} as const;

export function hasDevanagari(text: string): boolean {
  return /[\u0900-\u097F]/.test(text);
}
