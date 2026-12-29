import React from "react";
import { Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { CAPTION_STYLE, CAPTION_THEMES } from "../lib/themes";
import type {
  ActivePackPalette,
  CaptionCue,
  CaptionStylePreset,
  MotionStylePreset,
} from "../lib/types";
import { FONTS, hasDevanagari } from "./fonts";

interface CaptionOverlayProps {
  cues: CaptionCue[];
  stylePreset: CaptionStylePreset;
  motionPreset: MotionStylePreset;
  fontScale?: number;
  activePack?: ActivePackPalette;
}

type ConcreteStyle = Exclude<CaptionStylePreset, "auto">;
type ConcreteMotion = Exclude<MotionStylePreset, "auto">;

const STYLES_ORDER: ConcreteStyle[] = [
  "editorial",
  "neon_pop",
  "handwritten",
  "glass",
];

const MOTIONS_ORDER: ConcreteMotion[] = [
  "fade_in_out",
  "slice_in_out",
  "rise_fade",
  "pop_bounce",
  "slide_sweep",
  "stamp_drop",
  "wipe_reveal",
  "split_curtain",
];

function resolveStyle(preset: CaptionStylePreset, idx: number): ConcreteStyle {
  if (preset !== "auto") return preset;
  return STYLES_ORDER[idx % STYLES_ORDER.length];
}

function resolveMotion(preset: MotionStylePreset, idx: number): ConcreteMotion {
  if (preset !== "auto") return preset;
  return MOTIONS_ORDER[idx % MOTIONS_ORDER.length];
}

function computeMotionStyle(
  motion: ConcreteMotion,
  localFrame: number,
  totalFrames: number,
  fadeFrames: number,
  fps: number
): {
  opacity: number;
  transform: string;
  clipPath?: string;
  underlineProgress: number;
} {
  const exitStart = Math.max(fadeFrames, totalFrames - fadeFrames);
  const enterT = interpolate(localFrame, [0, fadeFrames], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });
  const exitT = interpolate(localFrame, [exitStart, totalFrames], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.in(Easing.cubic),
  });

  const opacity = Math.min(enterT, 1 - exitT);
  const underlineProgress = interpolate(
    localFrame,
    [fadeFrames * 0.4, fadeFrames * 1.6],
    [0, 1],
    {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.out(Easing.cubic),
    }
  );

  if (motion === "fade_in_out") {
    return { opacity, transform: "translateY(0px)", underlineProgress };
  }

  if (motion === "slice_in_out") {
    // Clean diagonal/horizontal clip-path slice reveal & exit
    const rightInsetIn = interpolate(enterT, [0, 1], [100, 0]);
    const leftInsetOut = interpolate(exitT, [0, 1], [0, 100]);
    const xDrift = interpolate(enterT, [0, 1], [-24, 0]) + interpolate(exitT, [0, 1], [0, 24]);
    return {
      opacity: Math.max(0.01, Math.min(1, enterT * 1.2) * (1 - exitT * 0.9)),
      transform: `translateX(${xDrift.toFixed(1)}px)`,
      clipPath: `inset(0% ${rightInsetIn.toFixed(1)}% 0% ${leftInsetOut.toFixed(1)}%)`,
      underlineProgress,
    };
  }

  if (motion === "wipe_reveal") {
    const bottomIn = interpolate(enterT, [0, 1], [100, 0]);
    const topOut = interpolate(exitT, [0, 1], [0, 100]);
    return {
      opacity: 1,
      transform: "translateY(0px)",
      clipPath: `inset(${topOut.toFixed(1)}% 0% ${bottomIn.toFixed(1)}% 0%)`,
      underlineProgress,
    };
  }

  if (motion === "split_curtain") {
    const sideIn = interpolate(enterT, [0, 1], [50, 0]);
    const sideOut = interpolate(exitT, [0, 1], [0, 50]);
    const inset = Math.max(sideIn, sideOut);
    return {
      opacity: Math.min(1, enterT * 1.4),
      transform: "scale(1)",
      clipPath: `inset(0% ${inset.toFixed(1)}% 0% ${inset.toFixed(1)}%)`,
      underlineProgress,
    };
  }

  if (motion === "pop_bounce") {
    const pop = spring({
      frame: localFrame,
      fps,
      config: { damping: 12, stiffness: 180, mass: 0.7 },
    });
    const scaleIn = interpolate(pop, [0, 1], [0.76, 1]);
    const scaleOut = interpolate(exitT, [0, 1], [1, 0.86]);
    return {
      opacity,
      transform: `scale(${(scaleIn * scaleOut).toFixed(4)})`,
      underlineProgress,
    };
  }

  if (motion === "slide_sweep") {
    const xIn = interpolate(enterT, [0, 1], [-95, 0]);
    const xOut = interpolate(exitT, [0, 1], [0, 80]);
    const skew = interpolate(enterT, [0, 1], [-6, 0]);
    return {
      opacity,
      transform: `translateX(${(xIn + xOut).toFixed(1)}px) skewX(${skew.toFixed(2)}deg)`,
      underlineProgress,
    };
  }

  if (motion === "stamp_drop") {
    const yIn = interpolate(enterT, [0, 1], [-58, 0]);
    const yOut = interpolate(exitT, [0, 1], [0, 28]);
    const scaleIn = interpolate(enterT, [0, 1], [1.14, 1]);
    return {
      opacity,
      transform: `translateY(${(yIn + yOut).toFixed(1)}px) scale(${scaleIn.toFixed(4)})`,
      underlineProgress,
    };
  }

  // rise_fade
  const yIn = interpolate(enterT, [0, 1], [48, 0]);
  const yOut = interpolate(exitT, [0, 1], [0, -24]);
  return {
    opacity,
    transform: `translateY(${(yIn + yOut).toFixed(1)}px)`,
    underlineProgress,
  };
}

export const CaptionOverlay: React.FC<CaptionOverlayProps> = ({
  cues,
  stylePreset,
  motionPreset,
  fontScale = 1,
  activePack,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const timeSec = frame / fps;

  const activeCue = cues.find(
    (cue) => timeSec >= cue.startSec && timeSec <= cue.endSec
  );

  if (!activeCue) return null;

  const startFrame = activeCue.startSec * fps;
  const endFrame = activeCue.endSec * fps;
  const localFrame = Math.max(0, frame - startFrame);
  const totalFrames = Math.max(1, endFrame - startFrame);
  const fadeFrames = Math.max(4, activeCue.fadeSec * fps);

  const styleKind = resolveStyle(stylePreset, activeCue.styleIndex);
  const motionKind = resolveMotion(motionPreset, activeCue.motionIndex);

  const paletteCycle = activePack
    ? [
        activePack.primary,
        activePack.secondary,
        activePack.tertiary,
        activePack.cream,
      ]
    : CAPTION_THEMES.map((t) => t.fill);

  const primaryAccent = paletteCycle[activeCue.themeIndex % paletteCycle.length];
  const secondaryAccent =
    paletteCycle[(activeCue.themeIndex + 1) % paletteCycle.length];
  const creamColor = activePack?.cream ?? "#FFF8EB";

  const isHindi = hasDevanagari(activeCue.text);
  const { opacity, transform, clipPath, underlineProgress } = computeMotionStyle(
    motionKind,
    localFrame,
    totalFrames,
    fadeFrames,
    fps
  );

  const words = activeCue.text.split(/\s+/).filter(Boolean);
  const cueProgress = Math.min(1, Math.max(0, localFrame / totalFrames));
  const activeWordIdx = Math.min(
    words.length - 1,
    Math.floor(cueProgress * words.length)
  );

  const renderStyledWords = (
    baseColor: string,
    accentA: string,
    accentB: string,
    emphasisFont?: string
  ) =>
    words.map((word, idx) => {
      const isActive = idx === activeWordIdx;
      const isPunchWord =
        /[!?—]/.test(word) ||
        idx === words.length - 1 ||
        (words.length >= 5 && idx === Math.floor(words.length / 2));

      const wordColor = isActive
        ? accentA
        : isPunchWord
        ? accentB
        : baseColor;

      return (
        <span
          key={`${idx}-${word}`}
          style={{
            display: "inline-block",
            color: wordColor,
            fontFamily: !isHindi && isPunchWord && emphasisFont ? emphasisFont : undefined,
            transform: isActive ? "scale(1.06)" : "scale(1)",
            marginRight: idx < words.length - 1 ? "0.26em" : 0,
            textShadow: isActive
              ? `0 0 18px ${accentA}55, 0 3px 10px rgba(0,0,0,0.65)`
              : "0 2px 8px rgba(0,0,0,0.55)",
          }}
        >
          {word}
        </span>
      );
    });

  let cardStyle: React.CSSProperties;
  let innerContent: React.ReactNode;
  let tilt = "0deg";

  if (styleKind === "editorial") {
    tilt = "-0.8deg";
    cardStyle = {
      background: activePack?.cardBg
        ? `linear-gradient(135deg, ${activePack.cardBg} 0%, rgba(16, 18, 28, 0.72) 100%)`
        : "linear-gradient(135deg, rgba(28, 16, 24, 0.78) 0%, rgba(16, 18, 28, 0.72) 100%)",
      backdropFilter: "blur(12px)",
      border: `1.5px solid ${primaryAccent}66`,
      borderRadius: 26,
      padding: "26px 40px 28px",
      maxWidth: CAPTION_STYLE.maxWidth,
      boxShadow: "0 18px 42px rgba(0, 0, 0, 0.45)",
      fontFamily: isHindi ? FONTS.devanagari : FONTS.playfairItalic,
      fontSize: Math.round((isHindi ? 60 : 62) * fontScale),
      fontWeight: 700,
      lineHeight: isHindi ? 1.32 : 1.2,
      textAlign: "center",
    };
    innerContent = (
      <>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            gap: 12,
            marginBottom: 10,
            opacity: 0.9,
          }}
        >
          <span
            style={{
              height: 2,
              width: 34 * underlineProgress,
              backgroundColor: primaryAccent,
              borderRadius: 99,
            }}
          />
          <span
            style={{
              fontFamily: FONTS.montserrat,
              fontSize: 22,
              letterSpacing: 4,
              textTransform: "uppercase",
              color: primaryAccent,
              fontStyle: "normal",
              fontWeight: 700,
            }}
          >
            {isHindi ? "सफ़र" : "STREET DIARY"}
          </span>
          <span
            style={{
              height: 2,
              width: 34 * underlineProgress,
              backgroundColor: primaryAccent,
              borderRadius: 99,
            }}
          />
        </div>
        <div>
          {renderStyledWords(
            creamColor,
            primaryAccent,
            secondaryAccent,
            FONTS.montserrat
          )}
        </div>
      </>
    );
  } else if (styleKind === "neon_pop") {
    tilt = "-1.5deg";
    cardStyle = {
      backgroundColor: "rgba(10, 12, 20, 0.90)",
      border: `3px solid ${primaryAccent}`,
      borderRadius: 18,
      padding: "22px 38px",
      maxWidth: CAPTION_STYLE.maxWidth,
      boxShadow: `10px 10px 0px ${secondaryAccent}`,
      fontFamily: isHindi ? FONTS.devanagari : FONTS.bebasNeue,
      fontSize: Math.round((isHindi ? 64 : 84) * fontScale),
      letterSpacing: isHindi ? 0 : 2.5,
      textTransform: isHindi ? "none" : "uppercase",
      fontWeight: isHindi ? 700 : 400,
      lineHeight: isHindi ? 1.28 : 1.08,
      textAlign: "center",
    };
    innerContent = (
      <div>
        {renderStyledWords("#FFFFFF", primaryAccent, secondaryAccent)}
      </div>
    );
  } else if (styleKind === "handwritten") {
    tilt = "1.4deg";
    cardStyle = {
      background:
        "linear-gradient(120deg, rgba(25, 18, 40, 0.78) 0%, rgba(15, 23, 42, 0.74) 100%)",
      backdropFilter: "blur(8px)",
      borderRadius: 22,
      padding: "24px 40px 26px",
      maxWidth: CAPTION_STYLE.maxWidth,
      borderTop: `4px solid ${primaryAccent}`,
      borderBottom: "2px dashed rgba(255,255,255,0.28)",
      boxShadow: "0 16px 36px rgba(0,0,0,0.42)",
      fontFamily: isHindi ? FONTS.devanagari : FONTS.caveat,
      fontSize: Math.round((isHindi ? 64 : 82) * fontScale),
      fontWeight: 700,
      lineHeight: isHindi ? 1.3 : 1.12,
      textAlign: "center",
    };
    innerContent = (
      <div style={{ position: "relative" }}>
        <div>
          {renderStyledWords(
            creamColor,
            primaryAccent,
            secondaryAccent,
            FONTS.poppins
          )}
        </div>
        <div
          style={{
            margin: "12px auto 0",
            height: 6,
            borderRadius: 99,
            width: `${Math.round(72 * underlineProgress)}%`,
            background: `linear-gradient(90deg, ${primaryAccent}, ${secondaryAccent})`,
            opacity: 0.9,
          }}
        />
      </div>
    );
  } else {
    tilt = "0deg";
    cardStyle = {
      backgroundColor: activePack?.cardBg ?? "rgba(15, 23, 42, 0.58)",
      backdropFilter: "blur(16px)",
      border: "1.5px solid rgba(255, 255, 255, 0.24)",
      borderRadius: 24,
      padding: "24px 36px 24px 28px",
      maxWidth: CAPTION_STYLE.maxWidth,
      boxShadow: "0 20px 44px rgba(0, 0, 0, 0.38)",
      fontFamily: FONTS.poppins,
      fontSize: Math.round((isHindi ? 60 : 62) * fontScale),
      fontWeight: 700,
      lineHeight: isHindi ? 1.3 : 1.24,
      textAlign: "left",
      display: "flex",
      alignItems: "stretch",
      gap: 24,
    };
    innerContent = (
      <>
        <div
          style={{
            width: 8,
            borderRadius: 99,
            background: `linear-gradient(180deg, ${primaryAccent} 0%, ${secondaryAccent} 100%)`,
            flexShrink: 0,
          }}
        />
        <div style={{ flex: 1, textAlign: "center" }}>
          {renderStyledWords("#FFFFFF", primaryAccent, secondaryAccent)}
        </div>
      </>
    );
  }

  return (
    <div
      style={{
        position: "absolute",
        top: CAPTION_STYLE.y,
        left: 0,
        right: 0,
        display: "flex",
        justifyContent: "center",
        paddingLeft: 44,
        paddingRight: 44,
        opacity,
        transform: `${transform} rotate(${tilt})`,
        clipPath,
        pointerEvents: "none",
      }}
    >
      <div style={{ ...cardStyle, wordBreak: "break-word" }}>{innerContent}</div>
    </div>
  );
};
