import { spawn } from "node:child_process";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { resolveProjectFolder } from "@/lib/project";
import { writeProjectLog } from "@/lib/projectLogs";
import { DEFAULT_FOLDER } from "@/lib/themes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const META_FILE_NAME = "youtube-meta.json";

const YoutubeMetaSchema = z.object({
  title: z.string().max(100).default(""),
  description: z.string().max(5000).default(""),
  tags: z.string().max(500).default(""),
  madeForKids: z.enum(["unset", "true", "false"]).default("unset"),
  privacy: z.enum(["private", "unlisted", "public"]).default("private"),
  scheduleLocal: z.string().max(32).default(""), // YYYY-MM-DDTHH:mm in IST
  categoryId: z.string().regex(/^\d{1,3}$/).default("22"),
  language: z.enum(["hi", "en"]).default("hi"),
  playlistId: z.string().max(80).default(""),
});

export type YoutubeMetaDraft = z.infer<typeof YoutubeMetaSchema>;

function getMetaPath(folder: string): string {
  return path.join(resolveProjectFolder(folder), META_FILE_NAME);
}

function getFinalVideoPath(folder: string): string {
  const safeFolder = path.basename(folder);
  return path.join(process.cwd(), "out", safeFolder, "final_video.mp4");
}

function getIstTodayKey(): string {
  // Shift UTC ms by +5:30 to match yt_manager.py's IST date bucket
  const istNow = new Date(Date.now() + (5 * 60 + 30) * 60 * 1000);
  return istNow.toISOString().slice(0, 10);
}

async function readQuotaSnapshot(): Promise<{
  dateIst: string;
  uploads: number;
  uploadCap: number;
  sharedUnits: number;
  sharedCap: number;
}> {
  const dateIst = getIstTodayKey();
  const quotaPath = path.join(process.cwd(), "data", "yt_quota_log.json");
  try {
    if (!fs.existsSync(/*turbopackIgnore: true*/ quotaPath)) {
      return { dateIst, uploads: 0, uploadCap: 100, sharedUnits: 0, sharedCap: 10000 };
    }
    const raw = JSON.parse(
      await fsp.readFile(/*turbopackIgnore: true*/ quotaPath, "utf-8")
    ) as Record<string, { uploads?: number; shared_units?: number }>;
    const today = raw[dateIst] ?? {};
    return {
      dateIst,
      uploads: Number(today.uploads ?? 0),
      uploadCap: 100,
      sharedUnits: Number(today.shared_units ?? 0),
      sharedCap: 10000,
    };
  } catch {
    return { dateIst, uploads: 0, uploadCap: 100, sharedUnits: 0, sharedCap: 10000 };
  }
}

function runYtManager(
  args: string[],
  stdinText?: string,
  timeoutMs = 180_000
): Promise<{ code: number; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    const scriptPath = path.join(process.cwd(), "scripts", "yt_manager.py");
    const child = spawn("python", [scriptPath, ...args], {
      cwd: process.cwd(),
      stdio: ["pipe", "pipe", "pipe"],
      env: { ...process.env, PYTHONIOENCODING: "utf-8" },
    });

    let stdout = "";
    let stderr = "";
    let settled = false;

    const timer = setTimeout(() => {
      if (settled) return;
      settled = true;
      child.kill();
      resolve({ code: -1, stdout, stderr: `${stderr}\nTimed out after ${timeoutMs / 1000}s.` });
    }, timeoutMs);

    child.stdout.on("data", (d) => {
      stdout += d.toString("utf-8");
    });
    child.stderr.on("data", (d) => {
      stderr += d.toString("utf-8");
    });
    child.on("error", (err) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code: -1, stdout, stderr: err.message });
    });
    child.on("close", (code) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ code: code ?? -1, stdout, stderr });
    });

    if (stdinText != null) {
      child.stdin.write(stdinText);
    }
    child.stdin.end();
  });
}

function toIstIso(scheduleLocal: string): string | null {
  const clean = scheduleLocal.trim();
  if (!clean) return null;
  // Accept YYYY-MM-DDTHH:mm or YYYY-MM-DDTHH:mm:ss
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(clean)) {
    return `${clean}:00+05:30`;
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(clean)) {
    return `${clean}+05:30`;
  }
  if (/[+-]\d{2}:\d{2}$/.test(clean) || clean.endsWith("Z")) {
    return clean;
  }
  return null;
}

export async function GET(req: NextRequest) {
  try {
    const folder = (req.nextUrl.searchParams.get("folder") || DEFAULT_FOLDER).trim();
    const safeFolder = path.basename(folder);
    const metaPath = getMetaPath(safeFolder);
    const finalVideoPath = getFinalVideoPath(safeFolder);

    const clientSecretExists = fs.existsSync(
      /*turbopackIgnore: true*/ path.join(process.cwd(), "credentials", "client_secret.json")
    );
    const tokenExists = fs.existsSync(
      /*turbopackIgnore: true*/ path.join(process.cwd(), "credentials", "token.json")
    );
    const finalVideoExists = fs.existsSync(/*turbopackIgnore: true*/ finalVideoPath);
    let finalVideoSizeMB: number | null = null;
    if (finalVideoExists) {
      const stat = await fsp.stat(/*turbopackIgnore: true*/ finalVideoPath);
      finalVideoSizeMB = Number((stat.size / (1024 * 1024)).toFixed(2));
    }

    let draft: YoutubeMetaDraft = YoutubeMetaSchema.parse({});
    if (fs.existsSync(/*turbopackIgnore: true*/ metaPath)) {
      try {
        const parsed = JSON.parse(
          await fsp.readFile(/*turbopackIgnore: true*/ metaPath, "utf-8")
        );
        draft = YoutubeMetaSchema.parse(parsed);
      } catch {
        // fallback to defaults
      }
    }

    const quota = await readQuotaSnapshot();
    const statsCsvPath = path.join(process.cwd(), "data", "channel_stats.csv");
    const statsCsvExists = fs.existsSync(/*turbopackIgnore: true*/ statsCsvPath);

    return NextResponse.json({
      folder: safeFolder,
      expectedHandle: "@IndianTravelTots",
      clientSecretExists,
      tokenExists,
      finalVideoExists,
      finalVideoSizeMB,
      finalVideoRelPath: `out/${safeFolder}/final_video.mp4`,
      statsCsvExists,
      quota,
      draft,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to load YouTube status" },
      { status: 400 }
    );
  }
}

export async function PUT(req: Request) {
  try {
    const body = (await req.json()) as { folder?: string; draft?: unknown };
    const folder = path.basename((body.folder || "").trim());
    if (!folder) {
      return NextResponse.json({ error: "folder is required." }, { status: 400 });
    }
    const parsed = YoutubeMetaSchema.safeParse(body.draft ?? {});
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid YouTube metadata draft." },
        { status: 400 }
      );
    }
    const dir = resolveProjectFolder(folder);
    await fsp.mkdir(/*turbopackIgnore: true*/ dir, { recursive: true });
    await fsp.writeFile(
      /*turbopackIgnore: true*/ getMetaPath(folder),
      JSON.stringify(parsed.data, null, 2),
      "utf-8"
    );
    return NextResponse.json({ ok: true, draft: parsed.data });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to save YouTube draft" },
      { status: 400 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      folder?: string;
      action?: "verify" | "stats" | "upload";
      mode?: "dry_run" | "upload";
      confirmText?: string;
      draft?: unknown;
    };
    const folder = path.basename((body.folder || DEFAULT_FOLDER).trim());
    const action = body.action || "upload";

    if (action === "verify") {
      const res = await runYtManager(["auth", "--verify"], undefined, 30_000);
      const output = [res.stdout, res.stderr].filter(Boolean).join("\n").trim();
      const ok = res.code === 0 && output.includes("Channel lock verified");
      const quota = await readQuotaSnapshot();
      return NextResponse.json({ ok, output, quota }, { status: ok ? 200 : 400 });
    }

    if (action === "stats") {
      const res = await runYtManager(["stats", "--max-videos", "50"], undefined, 60_000);
      const output = [res.stdout, res.stderr].filter(Boolean).join("\n").trim();
      const ok = res.code === 0;
      const quota = await readQuotaSnapshot();
      return NextResponse.json({ ok, output, quota }, { status: ok ? 200 : 400 });
    }

    // Upload or Dry-Run
    const mode: "dry_run" | "upload" = body.mode === "upload" ? "upload" : "dry_run";
    const parsed = YoutubeMetaSchema.safeParse(body.draft ?? {});
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid YouTube metadata." },
        { status: 400 }
      );
    }
    const draft = parsed.data;

    if (!draft.title.trim()) {
      return NextResponse.json({ error: "Title is required." }, { status: 400 });
    }
    if (draft.madeForKids !== "true" && draft.madeForKids !== "false") {
      return NextResponse.json(
        { error: "Please explicitly select Made for Kids (Yes or No) for COPPA compliance." },
        { status: 400 }
      );
    }

    const finalVideoPath = getFinalVideoPath(folder);
    if (!fs.existsSync(/*turbopackIgnore: true*/ finalVideoPath)) {
      return NextResponse.json(
        { error: `Rendered video not found at out/${folder}/final_video.mp4. Render your video first.` },
        { status: 400 }
      );
    }

    const publishAtIso = draft.scheduleLocal ? toIstIso(draft.scheduleLocal) : null;
    if (draft.scheduleLocal && !publishAtIso) {
      return NextResponse.json(
        { error: "Invalid IST schedule date/time format." },
        { status: 400 }
      );
    }

    if (mode === "upload" && body.confirmText !== "YES") {
      return NextResponse.json(
        { error: 'Human-in-the-loop gate: type exact "YES" to confirm live upload.' },
        { status: 400 }
      );
    }

    const args = [
      "upload",
      "--file",
      `out/${folder}/final_video.mp4`,
      "--title",
      draft.title.trim(),
      "--description",
      draft.description.trim(),
      "--tags",
      draft.tags.trim(),
      "--made-for-kids",
      draft.madeForKids,
      "--privacy",
      publishAtIso ? "private" : draft.privacy,
      "--category-id",
      draft.categoryId,
      "--language",
      draft.language,
    ];
    if (publishAtIso) {
      args.push("--publish-at", publishAtIso);
    }
    if (draft.playlistId.trim()) {
      args.push("--playlist-id", draft.playlistId.trim());
    }
    if (mode === "dry_run") {
      args.push("--dry-run");
    }

    const res = await runYtManager(
      args,
      mode === "upload" ? "YES\n" : undefined,
      mode === "upload" ? 300_000 : 30_000
    );
    const output = [res.stdout, res.stderr].filter(Boolean).join("\n").trim();
    const ok = res.code === 0;
    const quota = await readQuotaSnapshot();

    const urlMatch = output.match(/https:\/\/youtu\.be\/([A-Za-z0-9_-]{6,})/);
    const videoUrl = urlMatch ? urlMatch[0] : null;
    const videoId = urlMatch ? urlMatch[1] : null;

    if (!ok) {
      const logInfo = await writeProjectLog(folder, "youtube-upload", {
        title: mode === "dry_run" ? "YouTube Dry-Run Error" : "YouTube Upload Error",
        endpoint: "POST /api/youtube/publish",
        error: output || `yt_manager exited with code ${res.code}`,
        context: { mode, privacy: draft.privacy, publishAtIso, madeForKids: draft.madeForKids },
      }).catch(() => null);

      return NextResponse.json(
        {
          ok: false,
          dryRun: mode === "dry_run",
          error: output || `yt_manager exited with code ${res.code}`,
          output,
          quota,
          logFile: logInfo?.fileName ?? null,
          logUrl: logInfo?.downloadUrl ?? null,
        },
        { status: 400 }
      );
    }

    // Persist latest validated draft automatically
    try {
      const dir = resolveProjectFolder(folder);
      await fsp.mkdir(/*turbopackIgnore: true*/ dir, { recursive: true });
      await fsp.writeFile(
        /*turbopackIgnore: true*/ getMetaPath(folder),
        JSON.stringify(draft, null, 2),
        "utf-8"
      );
    } catch {
      // non-fatal
    }

    return NextResponse.json({
      ok: true,
      dryRun: mode === "dry_run",
      videoId,
      videoUrl,
      output,
      quota,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "YouTube publish action failed" },
      { status: 500 }
    );
  }
}
