import React from "react";
import { Composition } from "remotion";
import {
  DEFAULT_FOLDER,
  DEFAULT_MUSIC_VOLUME,
  DEFAULT_SLOW_MO,
  VIDEO_FPS,
  VIDEO_HEIGHT,
  VIDEO_WIDTH,
} from "../lib/themes";
import type { VideoProjectManifest } from "../lib/types";
import { CityVideo, type CityVideoProps } from "./CityVideo";

const emptyManifest: VideoProjectManifest = {
  folder: DEFAULT_FOLDER,
  folderPath: "",
  width: VIDEO_WIDTH,
  height: VIDEO_HEIGHT,
  fps: VIDEO_FPS,
  slowMo: DEFAULT_SLOW_MO,
  musicVolume: DEFAULT_MUSIC_VOLUME,
  captionColumn: "captions",
  captionStyle: "auto",
  titleStyle: "auto",
  motionStyle: "auto",
  titleFontScale: 1,
  captionFontScale: 1,
  styleSeed: 1,
  clipAudioMode: "mute",
  qualityPreset: "balanced",
  musicFile: null,
  musicUrl: null,
  filesInFolder: [],
  totalDurationSec: 5,
  totalFrames: 5 * VIDEO_FPS,
  scenes: [],
  allRows: [],
  skippedScenes: [],
  warnings: [],
};

export const RemotionRoot: React.FC = () => {
  return (
    <Composition
      id="CityVideo"
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      component={CityVideo as any}
      durationInFrames={emptyManifest.totalFrames}
      fps={VIDEO_FPS}
      width={VIDEO_WIDTH}
      height={VIDEO_HEIGHT}
      defaultProps={{ manifest: emptyManifest } satisfies CityVideoProps}
      calculateMetadata={({ props }) => {
        const p = props as unknown as CityVideoProps;
        const manifest = p.manifest ?? emptyManifest;
        const totalFrames = Math.max(
          1,
          Math.round(
            manifest.scenes.reduce((acc, s) => acc + s.durationSec, 0) *
              (manifest.fps || VIDEO_FPS)
          ) || manifest.totalFrames
        );
        return {
          durationInFrames: totalFrames,
          fps: manifest.fps || VIDEO_FPS,
          width: manifest.width || VIDEO_WIDTH,
          height: manifest.height || VIDEO_HEIGHT,
        };
      }}
    />
  );
};
