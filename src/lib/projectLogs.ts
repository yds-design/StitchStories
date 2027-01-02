import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { resolveProjectFolder } from "./project";

export interface ProjectLogEntry {
  folder: string;
  fileName: string;
  downloadUrl: string;
  createdAt: string;
  sizeBytes: number;
}

export function getProjectLogsDir(folder: string): string {
  return path.join(resolveProjectFolder(folder), "logs");
}

/** Writes a timestamped plain-text diagnostic log inside content/<folder>/logs/. */
export async function writeProjectLog(
  folder: string,
  prefix: string,
  details: {
    title: string;
    endpoint?: string;
    scene?: number;
    error?: string;
    context?: Record<string, unknown>;
  }
): Promise<{ fileName: string; downloadUrl: string }> {
  const safePrefix = prefix.replace(/[^a-z0-9_-]/gi, "-").toLowerCase() || "error";
  const logsDir = getProjectLogsDir(folder);
  await fsp.mkdir(/*turbopackIgnore: true*/ logsDir, { recursive: true });

  const ts = Date.now();
  const fileName = `${safePrefix}-${ts}.log`;
  const filePath = path.join(logsDir, fileName);

  const lines = [
    `=== StitchStories Diagnostic Log ===`,
    `Timestamp : ${new Date(ts).toISOString()}`,
    `Folder    : ${folder}`,
    details.endpoint ? `Endpoint  : ${details.endpoint}` : "",
    details.scene != null ? `Scene     : ${String(details.scene).padStart(2, "0")}` : "",
    `Title     : ${details.title}`,
    "",
    "--- Error / Message ---",
    details.error || "(none)",
    "",
    ...(details.context
      ? ["--- Context ---", JSON.stringify(details.context, null, 2), ""]
      : []),
  ].filter((l) => l !== "");

  await fsp.writeFile(/*turbopackIgnore: true*/ filePath, lines.join("\n"), "utf-8");

  return {
    fileName,
    downloadUrl: `/api/logs?folder=${encodeURIComponent(folder)}&file=${encodeURIComponent(fileName)}&download=1`,
  };
}

export async function listProjectLogs(folder: string): Promise<ProjectLogEntry[]> {
  try {
    const logsDir = getProjectLogsDir(folder);
    if (!fs.existsSync(/*turbopackIgnore: true*/ logsDir)) return [];
    const entries = await fsp.readdir(/*turbopackIgnore: true*/ logsDir);
    const out: ProjectLogEntry[] = [];
    for (const fileName of entries) {
      if (!fileName.endsWith(".log") && !fileName.endsWith(".txt")) continue;
      const stat = await fsp.stat(/*turbopackIgnore: true*/ path.join(logsDir, fileName));
      out.push({
        folder,
        fileName,
        downloadUrl: `/api/logs?folder=${encodeURIComponent(folder)}&file=${encodeURIComponent(fileName)}&download=1`,
        createdAt: stat.mtime.toISOString(),
        sizeBytes: stat.size,
      });
    }
    return out.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt)).slice(0, 20);
  } catch {
    return [];
  }
}
