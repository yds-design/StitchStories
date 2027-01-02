import React from "react";
import {
  AbsoluteFill,
  Audio,
  Easing,
  Img,
  interpolate,
  OffthreadVideo,
  Sequence,
  spring,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { CAPTION_STYLE, TITLE_BADGE } from "../lib/themes";
import type {
  ActivePackPalette,
  CaptionStylePreset,
  ClipAudioMode,
  MotionStylePreset,
  SceneManifest,
  TitleStylePreset,
} from "../lib/types";
import { CaptionOverlay } from "./CaptionOverlay";
import { FONTS, hasDevanagari } from "./fonts";

interface SceneClipProps {
  folder: string;
  scene: SceneManifest;
  slowMo: number;
  stylePreset: CaptionStylePreset;
  titlePreset: TitleStylePreset;
  motionPreset: MotionStylePreset;
  titleFontScale?: number;
  captionFontScale?: number;
  clipAudioMode?: ClipAudioMode;
  activePack?: ActivePackPalette;
}

const PinIcon: React.FC<{ color: string }> = ({ color }) => (
  <svg
    width="28"
    height="28"
    viewBox="0 0 24 24"
    fill="none"
    stroke={color}
    strokeWidth="2.4"
    strokeLinecap="round"
    strokeLinejoin="round"
    style={{ flexShrink: 0 }}
  >
    <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
    <circle cx="12" cy="10" r="3" />
  </svg>
);

const TITLE_ACCENTS = [
  { primary: "#FFE66D", badge: "#B03060", bg: "rgba(22, 12, 20, 0.80)" },
  { primary: "#00F5D4", badge: "#0F766E", bg: "rgba(12, 20, 32, 0.80)" },
  { primary: "#FF477E", badge: "#BE185D", bg: "rgba(22, 14, 28, 0.82)" },
  { primary: "#FF9F43", badge: "#B45309", bg: "rgba(24, 18, 12, 0.80)" },
];

const AnimatedTitleCard: React.FC<{
  folder: string;
  sceneNumber: number;
  sceneIndex: number;
  titleStyleIndex: number;
  text: string;
  titlePreset: TitleStylePreset;
  fontScale: number;
  activePack?: ActivePackPalette;
}> = ({
  folder,
  sceneNumber,
  sceneIndex,
  titleStyleIndex,
  text,
  titlePreset,
  fontScale,
  activePack,
}) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const totalFrames = Math.max(
    1,
    Math.round(TITLE_BADGE.visibleUntilSec * fps)
  );
  const fadeInFrames = Math.max(1, Math.round(TITLE_BADGE.fadeInSec * fps));
  const fadeOutFrames = Math.max(1, Math.round(TITLE_BADGE.fadeOutSec * fps));
  const exitStart = Math.max(fadeInFrames, totalFrames - fadeOutFrames);

  const pop = spring({
    frame,
    fps,
    config: { damping: 14, stiffness: 150, mass: 0.75 },
  });

  const enterOpacity = interpolate(frame, [0, fadeInFrames], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const exitT = interpolate(frame, [exitStart, totalFrames], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.in(Easing.cubic),
  });
  const opacity = Math.min(enterOpacity, 1 - exitT);

  const yIn = interpolate(pop, [0, 1], [-85, 0]);
  const yOut = interpolate(exitT, [0, 1], [0, -35]);
  const scaleIn = interpolate(pop, [0, 1], [0.88, 1]);

  const barScale = interpolate(
    frame,
    [fadeInFrames * 0.4, fadeInFrames * 2.0],
    [0, 1],
    {
      extrapolateLeft: "clamp",
      extrapolateRight: "clamp",
      easing: Easing.out(Easing.cubic),
    }
  );

  const accentsList =
    activePack?.titleAccents && activePack.titleAccents.length > 0
      ? activePack.titleAccents
      : TITLE_ACCENTS;
  const accent = accentsList[(titleStyleIndex ?? sceneIndex) % accentsList.length];
  const variant =
    titlePreset === "editorial_stamp"
      ? 0
      : titlePreset === "postcard_ribbon"
      ? 1
      : titlePreset === "poster_stack"
      ? 2
      : titlePreset === "glass_capsule"
      ? 3
      : titleStyleIndex % 4;
  const eyebrowSize = Math.round(21 * Math.max(0.8, Math.min(1.25, fontScale)));
  const stopLabel = `STOP ${String(sceneNumber).padStart(2, "0")}`;
  const isHindi = hasDevanagari(text);

  if (variant === 1) {
    // Postcard Ribbon
    return (
      <div
        style={{
          position: "absolute",
          top: TITLE_BADGE.y,
          left: 0,
          right: 0,
          display: "flex",
          justifyContent: "center",
          paddingLeft: 44,
          paddingRight: 44,
          opacity,
          transform: `translateY(${(yIn + yOut).toFixed(1)}px) scale(${scaleIn.toFixed(4)}) rotate(-1.2deg)`,
          pointerEvents: "none",
        }}
      >
        <div
          style={{
            background: `linear-gradient(135deg, ${accent.badge}EE 0%, ${accent.bg} 100%)`,
            backdropFilter: "blur(12px)",
            border: `2px solid ${accent.primary}88`,
            borderRadius: 24,
            padding: "20px 38px",
            maxWidth: TITLE_BADGE.maxWidth,
            boxShadow: `8px 10px 0px ${accent.primary}55, 0 18px 40px rgba(0,0,0,0.45)`,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            gap: 8,
          }}
        >
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 8,
              fontFamily: FONTS.montserrat,
              fontSize: eyebrowSize,
              fontWeight: 700,
              letterSpacing: 3.5,
              textTransform: "uppercase",
              color: accent.primary,
            }}
          >
            <PinIcon color={accent.primary} />
            <span>
              {stopLabel} · {folder}
            </span>
          </div>
          <div
            style={{
              fontFamily: isHindi ? FONTS.devanagari : FONTS.playfairItalic,
              fontSize: Math.round(54 * fontScale),
              fontWeight: 700,
              color: "#FFFFFF",
              textAlign: "center",
              lineHeight: 1.18,
            }}
          >
            {text}
          </div>
        </div>
      </div>
    );
  }

  if (variant === 2) {
    // Poster Stack
    return (
      <div
        style={{
          position: "absolute",
          top: TITLE_BADGE.y,
          left: 0,
          right: 0,
          display: "flex",
          justifyContent: "center",
          paddingLeft: 44,
          paddingRight: 44,
          opacity,
          transform: `translateY(${(yIn + yOut).toFixed(1)}px) scale(${scaleIn.toFixed(4)})`,
          pointerEvents: "none",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            maxWidth: TITLE_BADGE.maxWidth,
          }}
        >
          <div
            style={{
              backgroundColor: accent.primary,
              color: "#0b0f19",
              fontFamily: FONTS.montserrat,
              fontSize: eyebrowSize,
              fontWeight: 800,
              letterSpacing: 4,
              padding: "6px 20px",
              borderRadius: "10px 10px 0 0",
              textTransform: "uppercase",
            }}
          >
            {stopLabel} · {folder}
          </div>
          <div
            style={{
              backgroundColor: "rgba(10, 12, 20, 0.88)",
              border: `2.5px solid ${accent.primary}`,
              borderRadius: 18,
              padding: "18px 38px",
              fontFamily: isHindi ? FONTS.devanagari : FONTS.bebasNeue,
              fontSize: Math.round((isHindi ? 52 : 66) * fontScale),
              letterSpacing: isHindi ? 0 : 2.5,
              color: "#FFFFFF",
              textAlign: "center",
              lineHeight: 1.12,
              boxShadow: "0 16px 38px rgba(0,0,0,0.45)",
            }}
          >
            {text}
          </div>
        </div>
      </div>
    );
  }

  if (variant === 3) {
    // Minimal Glass Capsule
    return (
      <div
        style={{
          position: "absolute",
          top: TITLE_BADGE.y,
          left: 0,
          right: 0,
          display: "flex",
          justifyContent: "center",
          paddingLeft: 44,
          paddingRight: 44,
          opacity,
          transform: `translateY(${(yIn + yOut).toFixed(1)}px) scale(${scaleIn.toFixed(4)})`,
          pointerEvents: "none",
        }}
      >
        <div
          style={{
            backgroundColor: "rgba(15, 23, 42, 0.56)",
            backdropFilter: "blur(14px)",
            border: "1.5px solid rgba(255,255,255,0.28)",
            borderRadius: 999,
            padding: "18px 40px",
            maxWidth: TITLE_BADGE.maxWidth,
            boxShadow: "0 18px 40px rgba(0,0,0,0.35)",
            display: "flex",
            alignItems: "center",
            gap: 18,
          }}
        >
          <span
            style={{
              width: 14,
              height: 14,
              borderRadius: "50%",
              backgroundColor: accent.primary,
              boxShadow: `0 0 16px ${accent.primary}`,
              flexShrink: 0,
            }}
          />
          <div
            style={{
              fontFamily: isHindi ? FONTS.devanagari : FONTS.poppins,
              fontSize: Math.round(48 * fontScale),
              fontWeight: 700,
              color: "#FFFFFF",
              textAlign: "center",
              lineHeight: 1.2,
            }}
          >
            {text}
          </div>
        </div>
      </div>
    );
  }

  // Variant 0: Editorial Stamp
  return (
    <div
      style={{
        position: "absolute",
        top: TITLE_BADGE.y,
        left: 0,
        right: 0,
        display: "flex",
        justifyContent: "center",
        paddingLeft: 44,
        paddingRight: 44,
        opacity,
        transform: `translateY(${(yIn + yOut).toFixed(1)}px) scale(${scaleIn.toFixed(4)})`,
        pointerEvents: "none",
      }}
    >
      <div
        style={{
          backgroundColor: accent.bg,
          backdropFilter: "blur(12px)",
          border: "1.5px solid rgba(255,255,255,0.22)",
          borderRadius: 24,
          padding: "22px 42px",
          maxWidth: TITLE_BADGE.maxWidth,
          boxShadow: "0 20px 44px rgba(0,0,0,0.45)",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
        }}
      >
        <div
          style={{
            fontFamily: FONTS.montserrat,
            fontSize: eyebrowSize,
            fontWeight: 700,
            letterSpacing: 4.5,
            textTransform: "uppercase",
            color: accent.primary,
            marginBottom: 8,
          }}
        >
          {stopLabel} · {folder}
        </div>
        <div
          style={{
            fontFamily: isHindi ? FONTS.devanagari : FONTS.montserrat,
            fontSize: Math.round(52 * fontScale),
            fontWeight: 800,
            color: "#FFFFFF",
            textAlign: "center",
            lineHeight: 1.18,
          }}
        >
          {text}
        </div>
        <div
          style={{
            marginTop: 14,
            height: 5,
            width: 180,
            borderRadius: 99,
            background: `linear-gradient(90deg, ${accent.badge}, ${accent.primary})`,
            transform: `scaleX(${barScale.toFixed(3)})`,
            transformOrigin: "center",
          }}
        />
      </div>
    </div>
  );
};

export const SceneClip: React.FC<SceneClipProps> = ({
  folder,
  scene,
  slowMo,
  stylePreset,
  titlePreset,
  motionPreset,
  titleFontScale = 1,
  captionFontScale = 1,
  clipAudioMode = "mute",
  activePack,
}) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();
  const playbackRate = slowMo > 0 ? 1 / slowMo : 1;
  const titleDurationFrames = Math.max(
    1,
    Math.round(TITLE_BADGE.visibleUntilSec * fps)
  );
  const voiceDelayFrames = Math.round(CAPTION_STYLE.voiceDelaySec * fps);
  const clipVolume =
    clipAudioMode === "keep"
      ? 1
      : clipAudioMode === "duck"
      ? scene.voiceUrl
        ? 0.18
        : 0.85
      : 0;

  // Smooth alternating Ken Burns motion for still image scenes
  const isEven = scene.sceneIndex % 2 === 0;
  const imgProgress = interpolate(
    frame,
    [0, Math.max(1, durationInFrames)],
    [0, 1],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" }
  );
  const imgScale = isEven
    ? interpolate(imgProgress, [0, 1], [1.0, 1.12])
    : interpolate(imgProgress, [0, 1], [1.12, 1.0]);
  const imgPanX = isEven
    ? interpolate(imgProgress, [0, 1], [-1.5, 1.5])
    : interpolate(imgProgress, [0, 1], [1.5, -1.5]);

  return (
    <AbsoluteFill style={{ backgroundColor: "#000000", overflow: "hidden" }}>
      {scene.clipUrl ? (
        scene.clipKind === "image" ? (
          <Img
            src={scene.clipUrl}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
              transform: `scale(${imgScale.toFixed(4)}) translateX(${imgPanX.toFixed(2)}%)`,
            }}
          />
        ) : (
          <OffthreadVideo
            src={scene.clipUrl}
            playbackRate={playbackRate}
            muted={clipAudioMode === "mute"}
            volume={clipVolume}
            style={{
              width: "100%",
              height: "100%",
              objectFit: "cover",
            }}
          />
        )
      ) : null}

      {/* Subtle top & bottom gradient scrims for crisp Canva readability */}
      <div
        style={{
          position: "absolute",
          top: 0,
          left: 0,
          right: 0,
          height: "24%",
          background:
            "linear-gradient(to bottom, rgba(0,0,0,0.42) 0%, rgba(0,0,0,0) 100%)",
          pointerEvents: "none",
        }}
      />
      <div
        style={{
          position: "absolute",
          bottom: 0,
          left: 0,
          right: 0,
          height: "42%",
          background:
            "linear-gradient(to top, rgba(0,0,0,0.58) 0%, rgba(0,0,0,0.18) 55%, rgba(0,0,0,0) 100%)",
          pointerEvents: "none",
        }}
      />

      {scene.title ? (
        <Sequence from={0} durationInFrames={titleDurationFrames} name="Title">
          <AnimatedTitleCard
            folder={folder}
            sceneNumber={scene.scene}
            sceneIndex={scene.sceneIndex}
            titleStyleIndex={scene.titleStyleIndex ?? scene.sceneIndex}
            text={scene.title}
            titlePreset={titlePreset}
            fontScale={titleFontScale}
            activePack={activePack}
          />
        </Sequence>
      ) : null}

      <CaptionOverlay
        cues={scene.cues}
        stylePreset={stylePreset}
        motionPreset={motionPreset}
        fontScale={captionFontScale}
        activePack={activePack}
      />

      {scene.voiceUrl ? (
        <Sequence from={voiceDelayFrames} name="Voiceover">
          <Audio src={scene.voiceUrl} playbackRate={playbackRate} />
        </Sequence>
      ) : null}
    </AbsoluteFill>
  );
};
