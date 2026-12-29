import React from "react";
import { AbsoluteFill, Audio, Sequence, useVideoConfig } from "remotion";
import type { VideoProjectManifest } from "../lib/types";
import { FONTS } from "./fonts";
import { SceneClip } from "./SceneClip";

export interface CityVideoProps {
  manifest: VideoProjectManifest;
}

export const CityVideo: React.FC<CityVideoProps> = ({ manifest }) => {
  const { fps } = useVideoConfig();

  if (!manifest.scenes.length) {
    return (
      <AbsoluteFill
        style={{
          backgroundColor: "#0f172a",
          color: "#f8fafc",
          justifyContent: "center",
          alignItems: "center",
          padding: 80,
          textAlign: "center",
          fontFamily: FONTS.poppins,
        }}
      >
        <div
          style={{
            backgroundColor: "rgba(176, 48, 96, 0.9)",
            padding: "20px 36px",
            borderRadius: 20,
            fontSize: 52,
            fontWeight: 700,
            marginBottom: 40,
          }}
        >
          {manifest.folder}
        </div>
        <div style={{ fontSize: 42, lineHeight: 1.4, color: "#cbd5e1" }}>
          Add <span style={{ color: "#FFE66D" }}>clip01.mp4</span>,{" "}
          <span style={{ color: "#00F5D4" }}>clip02.mp4</span>, ... into{" "}
          <span style={{ color: "#fff" }}>content/{manifest.folder}/</span> to
          preview and render.
        </div>
      </AbsoluteFill>
    );
  }

  let frameCursor = 0;

  return (
    <AbsoluteFill
      style={{
        backgroundColor: "#000000",
        fontFamily: FONTS.poppins,
      }}
    >
      {manifest.scenes.map((scene) => {
        const durationInFrames = Math.max(1, Math.round(scene.durationSec * fps));
        const fromFrame = frameCursor;
        frameCursor += durationInFrames;

        return (
          <Sequence
            key={`scene-${scene.scene}-${scene.sceneIndex}`}
            from={fromFrame}
            durationInFrames={durationInFrames}
            name={`Scene ${scene.scene}: ${scene.title}`}
          >
            <SceneClip
              folder={manifest.folder}
              scene={scene}
              slowMo={manifest.slowMo}
              stylePreset={manifest.captionStyle ?? "auto"}
              titlePreset={manifest.titleStyle ?? "auto"}
              motionPreset={manifest.motionStyle ?? "auto"}
              titleFontScale={manifest.titleFontScale ?? 1}
              captionFontScale={manifest.captionFontScale ?? 1}
              clipAudioMode={manifest.clipAudioMode ?? "mute"}
              activePack={manifest.activePack}
            />
          </Sequence>
        );
      })}

      {manifest.musicUrl && manifest.musicVolume > 0 ? (
        <Audio src={manifest.musicUrl} loop volume={manifest.musicVolume} />
      ) : null}
    </AbsoluteFill>
  );
};
