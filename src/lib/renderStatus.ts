import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { getOutRoot, resolveProjectFolder } from "./project";
import type { RenderStatusInfo } from "./types";

const STATUS_FILE_NAME = ".render-status.json";

let writeChain: Promise<unknown> = Promise.resolve();
let writeSeq = 0;

export function getRenderStatusPath(folder: string): string {
  resolveProjectFolder(folder);
  return path.join(getOutRoot(), folder, STATUS_FILE_NAME);
}

export function getFinalVideoPath(folder: string): string {
  resolveProjectFolder(folder);
  return path.join(getOutRoot(), folder, "final_video.mp4");
}

function isPidAlive(pid: number | null): boolean {
  if (!pid || !Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

async function sleep(ms: number): Promise<void> {
  return new Promise((r) => setTimeout(r, ms));
}

async function atomicWriteJson(statusPath: string, data: RenderStatusInfo): Promise<void> {
  const payload = JSON.stringify(data, null, 2);
  const tmpPath = `${statusPath}.${process.pid}.${++writeSeq}.tmp`;

  try {
    await fsp.writeFile(/*turbopackIgnore: true*/ tmpPath, payload, "utf-8");

    // Windows can briefly return EPERM/EBUSY if another reader holds statusPath open.
    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        await fsp.rename(/*turbopackIgnore: true*/ tmpPath, statusPath);
        return;
      } catch (err) {
        const code = (err as NodeJS.ErrnoException)?.code;
        if ((code === "EPERM" || code === "EBUSY" || code === "EACCES") && attempt < 4) {
          await sleep(40 * (attempt + 1));
          continue;
        }
        // Fallback: direct overwrite avoids crashing Windows renders on transient rename locks
        await fsp.writeFile(/*turbopackIgnore: true*/ statusPath, payload, "utf-8");
        return;
      }
    }
  } finally {
    try {
      if (fs.existsSync(/*turbopackIgnore: true*/ tmpPath)) {
        await fsp.unlink(/*turbopackIgnore: true*/ tmpPath);
      }
    } catch {
      // ignore cleanup errors
    }
  }
}

export function writeRenderStatus(
  folder: string,
  patch: Partial<RenderStatusInfo> & { status: RenderStatusInfo["status"] }
): Promise<RenderStatusInfo> {
  const op = writeChain
    .catch(() => undefined)
    .then(async () => {
      const statusPath = getRenderStatusPath(folder);
      await fsp.mkdir(/*turbopackIgnore: true*/ path.dirname(statusPath), { recursive: true });

      const existing = await readRawStatus(folder);
      const now = new Date().toISOString();
      const next: RenderStatusInfo = {
        folder,
        status: patch.status,
        progress: patch.progress ?? existing?.progress ?? 0,
        stage: patch.stage ?? existing?.stage ?? "",
        currentFrame: patch.currentFrame ?? existing?.currentFrame ?? 0,
        totalFrames: patch.totalFrames ?? existing?.totalFrames ?? 0,
        pid: patch.pid !== undefined ? patch.pid : existing?.pid ?? null,
        startedAt: patch.startedAt !== undefined ? patch.startedAt : existing?.startedAt ?? now,
        updatedAt: now,
        outputPath: patch.outputPath !== undefined ? patch.outputPath : existing?.outputPath ?? null,
        downloadUrl:
          patch.downloadUrl !== undefined
            ? patch.downloadUrl
            : existing?.downloadUrl ??
              `/api/media?source=out&folder=${encodeURIComponent(folder)}&file=final_video.mp4&download=1`,
        error: patch.error !== undefined ? patch.error : null,
        hasExistingOutput: false,
        existingOutputSizeMB: null,
        existingOutputUpdatedAt: null,
        sizeWarning: patch.sizeWarning !== undefined ? patch.sizeWarning : existing?.sizeWarning ?? null,
      };

      await atomicWriteJson(statusPath, next);
      return next;
    });

  writeChain = op;
  return op;
}

async function readRawStatus(folder: string): Promise<Partial<RenderStatusInfo> | null> {
  try {
    const statusPath = getRenderStatusPath(folder);
    if (!fs.existsSync(/*turbopackIgnore: true*/ statusPath)) return null;
    const raw = await fsp.readFile(/*turbopackIgnore: true*/ statusPath, "utf-8");
    return JSON.parse(raw) as Partial<RenderStatusInfo>;
  } catch {
    return null;
  }
}

export async function getRenderStatus(folder: string): Promise<RenderStatusInfo> {
  const finalPath = getFinalVideoPath(folder);
  let hasExistingOutput = false;
  let existingOutputSizeMB: number | null = null;
  let existingOutputUpdatedAt: string | null = null;

  try {
    if (fs.existsSync(/*turbopackIgnore: true*/ finalPath)) {
      const stat = fs.statSync(/*turbopackIgnore: true*/ finalPath);
      hasExistingOutput = stat.size > 0;
      existingOutputSizeMB = Number((stat.size / (1024 * 1024)).toFixed(2));
      existingOutputUpdatedAt = stat.mtime.toISOString();
    }
  } catch {
    // ignore stat errors
  }

  const downloadUrl = `/api/media?source=out&folder=${encodeURIComponent(folder)}&file=final_video.mp4&download=1`;
  const raw = await readRawStatus(folder);

  if (!raw) {
    return {
      folder,
      status: "idle",
      progress: 0,
      stage: hasExistingOutput ? "Latest video ready" : "Ready to render",
      currentFrame: 0,
      totalFrames: 0,
      pid: null,
      startedAt: null,
      updatedAt: null,
      outputPath: hasExistingOutput ? finalPath : null,
      downloadUrl: hasExistingOutput ? downloadUrl : null,
      error: null,
      hasExistingOutput,
      existingOutputSizeMB,
      existingOutputUpdatedAt,
    };
  }

  const isActive =
    raw.status === "queued" ||
    raw.status === "bundling" ||
    raw.status === "rendering";

  // Detect stale crashed render whose process is no longer alive
  if (isActive && raw.pid && !isPidAlive(raw.pid)) {
    const lastUpdated = raw.updatedAt ? Date.parse(raw.updatedAt) : 0;
    const staleMs = Date.now() - lastUpdated;
    if (staleMs > 5000) {
      return {
        folder,
        status: "error",
        progress: raw.progress ?? 0,
        stage: "Previous render stopped unexpectedly",
        currentFrame: raw.currentFrame ?? 0,
        totalFrames: raw.totalFrames ?? 0,
        pid: null,
        startedAt: raw.startedAt ?? null,
        updatedAt: raw.updatedAt ?? null,
        outputPath: hasExistingOutput ? finalPath : null,
        downloadUrl: hasExistingOutput ? downloadUrl : null,
        error: "Render process exited before finishing.",
        hasExistingOutput,
        existingOutputSizeMB,
        existingOutputUpdatedAt,
      };
    }
  }

  return {
    folder,
    status: raw.status ?? "idle",
    progress: raw.progress ?? 0,
    stage: raw.stage ?? "",
    currentFrame: raw.currentFrame ?? 0,
    totalFrames: raw.totalFrames ?? 0,
    pid: raw.pid ?? null,
    startedAt: raw.startedAt ?? null,
    updatedAt: raw.updatedAt ?? null,
    outputPath: raw.outputPath ?? (hasExistingOutput ? finalPath : null),
    downloadUrl: hasExistingOutput || raw.status === "done" ? downloadUrl : null,
    error: raw.error ?? null,
    hasExistingOutput,
    existingOutputSizeMB,
    existingOutputUpdatedAt,
    sizeWarning: raw.sizeWarning ?? null,
  };
}
