import fs from "node:fs";
import fsp from "node:fs/promises";
import http from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { bundle } from "@remotion/bundler";
import { renderMedia, selectComposition } from "@remotion/renderer";
import { QUALITY_CRF, readAppSettings } from "../src/lib/appSettings";
import { buildProjectManifest, clampFontScale, getOutRoot, resolveSafeMediaPath } from "../src/lib/project";
import { writeRenderStatus } from "../src/lib/renderStatus";
import { saveStyleConfig } from "../src/lib/styleConfig";
import {
  DEFAULT_CAPTION_FONT_SCALE,
  DEFAULT_CAPTION_STYLE,
  DEFAULT_FOLDER,
  DEFAULT_MOTION_STYLE,
  DEFAULT_MUSIC_VOLUME,
  DEFAULT_SLOW_MO,
  DEFAULT_STYLE_SEED,
  DEFAULT_TITLE_FONT_SCALE,
  DEFAULT_TITLE_STYLE,
} from "../src/lib/themes";
import type {
  CaptionSourceColumn,
  CaptionStylePreset,
  ClipAudioMode,
  MotionStylePreset,
  QualityPreset,
  TitleStylePreset,
} from "../src/lib/types";

const MIME_MAP: Record<string, string> = {
  ".mp4": "video/mp4",
  ".m4v": "video/mp4",
  ".mov": "video/quicktime",
  ".webm": "video/webm",
  ".mkv": "video/x-matroska",
  ".m4a": "audio/mp4",
  ".mp3": "audio/mpeg",
  ".wav": "audio/wav",
  ".aac": "audio/aac",
  ".ogg": "audio/ogg",
  ".flac": "audio/flac",
};

function parseArgs(argv: string[]) {
  const args = {
    folder: DEFAULT_FOLDER,
    slowMo: DEFAULT_SLOW_MO,
    musicVolume: DEFAULT_MUSIC_VOLUME,
    captionColumn: "captions" as CaptionSourceColumn,
    captionStyle: DEFAULT_CAPTION_STYLE as CaptionStylePreset,
    titleStyle: DEFAULT_TITLE_STYLE as TitleStylePreset,
    motionStyle: DEFAULT_MOTION_STYLE as MotionStylePreset,
    titleFontScale: DEFAULT_TITLE_FONT_SCALE,
    captionFontScale: DEFAULT_CAPTION_FONT_SCALE,
    styleSeed: DEFAULT_STYLE_SEED,
    clipAudioMode: "mute" as ClipAudioMode,
    qualityPreset: "balanced" as QualityPreset,
    stylePackId: "",
    includeScenes: [] as number[],
    concurrency: 3,
    outFile: "",
  };

  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    const next = argv[i + 1];
    if ((token === "--folder" || token === "-f") && next) {
      args.folder = next;
      i++;
    } else if (token === "--slow-mo" && next) {
      const val = Number.parseFloat(next);
      if (Number.isFinite(val) && val > 0) args.slowMo = val;
      i++;
    } else if (token === "--music-volume" && next) {
      const val = Number.parseFloat(next);
      if (Number.isFinite(val) && val >= 0) args.musicVolume = Math.min(1, val);
      i++;
    } else if (token === "--caption-column" && next) {
      if (
        next === "auto" ||
        next === "captions" ||
        next === "voice_text_hindi" ||
        next === "title"
      ) {
        args.captionColumn = next;
      }
      i++;
    } else if (token === "--title-font-scale" && next) {
      args.titleFontScale = clampFontScale(Number.parseFloat(next), DEFAULT_TITLE_FONT_SCALE);
      i++;
    } else if (token === "--caption-font-scale" && next) {
      args.captionFontScale = clampFontScale(Number.parseFloat(next), DEFAULT_CAPTION_FONT_SCALE);
      i++;
    } else if (token === "--style-seed" && next) {
      const val = Number.parseInt(next, 10);
      if (Number.isFinite(val)) args.styleSeed = val;
      i++;
    } else if (token === "--caption-style" && next) {
      if (
        next === "auto" ||
        next === "editorial" ||
        next === "neon_pop" ||
        next === "handwritten" ||
        next === "glass"
      ) {
        args.captionStyle = next;
      }
      i++;
    } else if (token === "--title-style" && next) {
      if (
        next === "auto" ||
        next === "editorial_stamp" ||
        next === "postcard_ribbon" ||
        next === "poster_stack" ||
        next === "glass_capsule"
      ) {
        args.titleStyle = next;
      }
      i++;
    } else if (token === "--motion-style" && next) {
      if (
        next === "auto" ||
        next === "fade_in_out" ||
        next === "slice_in_out" ||
        next === "rise_fade" ||
        next === "pop_bounce" ||
        next === "slide_sweep" ||
        next === "stamp_drop" ||
        next === "wipe_reveal" ||
        next === "split_curtain"
      ) {
        args.motionStyle = next;
      }
      i++;
    } else if (token === "--clip-audio-mode" && next) {
      if (next === "mute" || next === "duck" || next === "keep") {
        args.clipAudioMode = next;
      }
      i++;
    } else if (token === "--quality-preset" && next) {
      if (next === "compact" || next === "balanced" || next === "high") {
        args.qualityPreset = next;
      }
      i++;
    } else if (token === "--style-pack-id" && next) {
      args.stylePackId = next;
      i++;
    } else if (token === "--include-scenes" && next) {
      args.includeScenes = next
        .split(",")
        .map((n) => Number.parseInt(n.trim(), 10))
        .filter((n) => Number.isFinite(n));
      i++;
    } else if (token === "--concurrency" && next) {
      const val = Number.parseInt(next, 10);
      if (Number.isFinite(val) && val >= 1) args.concurrency = val;
      i++;
    } else if ((token === "--out" || token === "-o") && next) {
      args.outFile = next;
      i++;
    }
  }

  return args;
}

function startLocalMediaServer(folder: string): Promise<{ server: http.Server; baseUrl: string }> {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      try {
        const urlPath = decodeURIComponent((req.url ?? "/").split("?")[0]);
        const fileName = path.basename(urlPath);
        const filePath = resolveSafeMediaPath(folder, fileName);

        if (!fs.existsSync(filePath)) {
          res.writeHead(404);
          res.end("Not found");
          return;
        }

        const stat = fs.statSync(filePath);
        const ext = path.extname(filePath).toLowerCase();
        const contentType = MIME_MAP[ext] ?? "application/octet-stream";
        const range = req.headers.range;

        if (range) {
          const match = /^bytes=(\d*)-(\d*)$/.exec(range);
          if (!match) {
            res.writeHead(416);
            res.end();
            return;
          }
          const start = match[1] ? Number.parseInt(match[1], 10) : 0;
          const end = match[2] ? Number.parseInt(match[2], 10) : stat.size - 1;
          const clampedEnd = Math.min(end, stat.size - 1);
          res.writeHead(206, {
            "Content-Range": `bytes ${start}-${clampedEnd}/${stat.size}`,
            "Accept-Ranges": "bytes",
            "Content-Length": clampedEnd - start + 1,
            "Content-Type": contentType,
          });
          fs.createReadStream(filePath, { start, end: clampedEnd }).pipe(res);
          return;
        }

        res.writeHead(200, {
          "Content-Length": stat.size,
          "Accept-Ranges": "bytes",
          "Content-Type": contentType,
        });
        fs.createReadStream(filePath).pipe(res);
      } catch (err) {
        res.writeHead(400);
        res.end(err instanceof Error ? err.message : "Bad request");
      }
    });

    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const addr = server.address() as AddressInfo;
      resolve({
        server,
        baseUrl: `http://127.0.0.1:${addr.port}`,
      });
    });
  });
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const startedAt = new Date().toISOString();

  await writeRenderStatus(args.folder, {
    status: "queued",
    progress: 0,
    stage: "Preparing project files…",
    currentFrame: 0,
    totalFrames: 0,
    pid: process.pid,
    startedAt,
    error: null,
  });

  const settings = await readAppSettings();
  const q = QUALITY_CRF[args.qualityPreset] ?? QUALITY_CRF.balanced;

  await saveStyleConfig(args.folder, {
    captionStyle: args.captionStyle,
    titleStyle: args.titleStyle,
    motionStyle: args.motionStyle,
    captionColumn: args.captionColumn,
    titleFontScale: args.titleFontScale,
    captionFontScale: args.captionFontScale,
    styleSeed: args.styleSeed,
    slowMo: args.slowMo,
    musicVolume: args.musicVolume,
    clipAudioMode: args.clipAudioMode,
    qualityPreset: args.qualityPreset,
  }).catch(() => undefined);

  console.log(
    `Preparing project "${args.folder}" (slowMo=${args.slowMo}x, quality=${args.qualityPreset}/crf=${q.crf}, clipAudio=${args.clipAudioMode}, captions=${args.captionColumn}, captionStyle=${args.captionStyle}, titleStyle=${args.titleStyle}, motion=${args.motionStyle}, titleScale=${args.titleFontScale}, captionScale=${args.captionFontScale}, seed=${args.styleSeed}, musicVol=${args.musicVolume})`
  );

  const { server, baseUrl } = await startLocalMediaServer(args.folder);

  try {
    const manifest = await buildProjectManifest(
      {
        folder: args.folder,
        slowMo: args.slowMo,
        musicVolume: args.musicVolume,
        captionColumn: args.captionColumn,
        captionStyle: args.captionStyle,
        titleStyle: args.titleStyle,
        motionStyle: args.motionStyle,
        titleFontScale: args.titleFontScale,
        captionFontScale: args.captionFontScale,
        styleSeed: args.styleSeed,
        clipAudioMode: args.clipAudioMode,
        qualityPreset: args.qualityPreset,
        stylePackId: args.stylePackId || undefined,
        includeScenes: args.includeScenes.length > 0 ? args.includeScenes : undefined,
      },
      baseUrl
    );

    if (manifest.scenes.length === 0) {
      throw new Error(
        `No clips found in content/${args.folder}. Place clip01.mp4, clip02.mp4, ... matching captions.csv.`
      );
    }

    for (const s of manifest.skippedScenes) {
      console.log(`Skipping scene ${s.scene}: ${s.reason}`);
    }
    for (const scene of manifest.scenes) {
      for (const w of scene.warnings) {
        console.log(`Scene ${scene.scene}: ${w}`);
      }
      console.log(
        `Scene ${scene.scene} queued (${scene.durationSec.toFixed(1)}s, ${scene.cues.length} caption cues)`
      );
    }

    const outDir = path.join(getOutRoot(), args.folder);
    await fsp.mkdir(outDir, { recursive: true });
    const outputLocation = args.outFile
      ? path.resolve(args.outFile)
      : path.join(outDir, "final_video.mp4");

    await writeRenderStatus(args.folder, {
      status: "bundling",
      progress: 2,
      stage: "Bundling Remotion templates & fonts…",
      currentFrame: 0,
      totalFrames: manifest.totalFrames,
      pid: process.pid,
      startedAt,
    });

    console.log("Bundling Remotion composition...");
    const bundleLocation = await bundle({
      entryPoint: path.resolve(process.cwd(), "src", "remotion", "index.ts"),
    });

    const composition = await selectComposition({
      serveUrl: bundleLocation,
      id: "CityVideo",
      inputProps: { manifest },
    });

    const totalFrames = composition.durationInFrames;
    await writeRenderStatus(args.folder, {
      status: "rendering",
      progress: 4,
      stage: `Rendering ${totalFrames} frames…`,
      currentFrame: 0,
      totalFrames,
      pid: process.pid,
      startedAt,
    });

    console.log(
      `Rendering ${composition.width}x${composition.height} @ ${composition.fps}fps (${totalFrames} frames / ${manifest.totalDurationSec.toFixed(1)}s)...`
    );

    let lastLogPct = -1;
    let lastStatusWriteMs = 0;

    await renderMedia({
      composition,
      serveUrl: bundleLocation,
      codec: "h264",
      audioCodec: "aac",
      pixelFormat: "yuv420p",
      crf: q.crf,
      outputLocation,
      inputProps: { manifest },
      concurrency: args.concurrency,
      onProgress: ({ progress, renderedFrames, encodedFrames }) => {
        const pct = Math.min(100, Math.round(progress * 100));
        const now = Date.now();
        const currentFrame = Math.min(totalFrames, Math.max(renderedFrames, encodedFrames));

        if (now - lastStatusWriteMs > 900 || pct === 100) {
          lastStatusWriteMs = now;
          const stage =
            encodedFrames > 0 && encodedFrames >= renderedFrames * 0.9
              ? `Encoding MP4 (${encodedFrames} / ${totalFrames} frames)`
              : `Rendering frame ${currentFrame} / ${totalFrames}`;

          void writeRenderStatus(args.folder, {
            status: "rendering",
            progress: pct,
            stage,
            currentFrame,
            totalFrames,
            pid: process.pid,
            startedAt,
          }).catch(() => undefined);
        }

        if (pct >= lastLogPct + 10 || pct === 100) {
          lastLogPct = pct;
          console.log(`PROGRESS:${pct}`);
        }
      },
    });

    const finalStat = await fsp.stat(outputLocation);
    const finalMB = Number((finalStat.size / (1024 * 1024)).toFixed(2));
    const sizeWarning =
      finalMB > settings.maxOutputSizeMB
        ? `Output is ${finalMB} MB, exceeding configured cap of ${settings.maxOutputSizeMB} MB. Switch Quality to Compact or reduce scene count.`
        : null;
    if (sizeWarning) {
      console.log(`WARNING: ${sizeWarning}`);
    }

    await writeRenderStatus(args.folder, {
      status: "done",
      progress: 100,
      stage: sizeWarning ? `Done (${finalMB} MB — over cap)` : `Render complete! (${finalMB} MB)`,
      currentFrame: totalFrames,
      totalFrames,
      pid: null,
      startedAt,
      outputPath: outputLocation,
      error: null,
      sizeWarning,
    });

    console.log(`SAVED:${outputLocation}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await writeRenderStatus(args.folder, {
      status: "error",
      stage: "Render failed",
      pid: null,
      startedAt,
      error: message,
    });
    throw err;
  } finally {
    server.close();
  }
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
