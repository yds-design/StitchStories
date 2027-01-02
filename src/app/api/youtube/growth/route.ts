import { spawn } from "node:child_process";
import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export interface ChannelVideoRow {
  video_id: string;
  title: string;
  published_at: string;
  privacy_status: string;
  made_for_kids: string;
  duration: string;
  views: number;
  likes: number;
  comments: number;
}

function getStatsCsvPath(): string {
  return path.join(process.cwd(), "data", "channel_stats.csv");
}

/** RFC-4180 aware single CSV line parser (handles quoted commas & escaped quotes). */
function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

async function readStatsCsv(): Promise<{
  csvExists: boolean;
  updatedAt: string | null;
  rows: ChannelVideoRow[];
  totalViews: number;
  totalLikes: number;
  totalComments: number;
}> {
  const csvPath = getStatsCsvPath();
  if (!fs.existsSync(/*turbopackIgnore: true*/ csvPath)) {
    return {
      csvExists: false,
      updatedAt: null,
      rows: [],
      totalViews: 0,
      totalLikes: 0,
      totalComments: 0,
    };
  }

  const [text, stat] = await Promise.all([
    fsp.readFile(/*turbopackIgnore: true*/ csvPath, "utf-8"),
    fsp.stat(/*turbopackIgnore: true*/ csvPath),
  ]);

  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);
  if (lines.length <= 1) {
    return {
      csvExists: true,
      updatedAt: stat.mtime.toISOString(),
      rows: [],
      totalViews: 0,
      totalLikes: 0,
      totalComments: 0,
    };
  }

  const header = parseCsvLine(lines[0]).map((h) => h.trim());
  const idx = (name: string) => header.indexOf(name);

  const rows: ChannelVideoRow[] = lines.slice(1).map((line) => {
    const cols = parseCsvLine(line);
    const get = (name: string) => {
      const i = idx(name);
      return i >= 0 ? (cols[i] ?? "").trim() : "";
    };
    return {
      video_id: get("video_id"),
      title: get("title"),
      published_at: get("published_at"),
      privacy_status: get("privacy_status"),
      made_for_kids: get("made_for_kids"),
      duration: get("duration"),
      views: Number(get("views") || 0) || 0,
      likes: Number(get("likes") || 0) || 0,
      comments: Number(get("comments") || 0) || 0,
    };
  });

  return {
    csvExists: true,
    updatedAt: stat.mtime.toISOString(),
    rows,
    totalViews: rows.reduce((s, r) => s + r.views, 0),
    totalLikes: rows.reduce((s, r) => s + r.likes, 0),
    totalComments: rows.reduce((s, r) => s + r.comments, 0),
  };
}

function runYtManager(
  args: string[],
  stdinText?: string,
  timeoutMs = 60_000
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
      resolve({ code: -1, stdout, stderr: `${stderr}\nTimed out.` });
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

    if (stdinText != null) child.stdin.write(stdinText);
    child.stdin.end();
  });
}

export async function GET() {
  try {
    const data = await readStatsCsv();
    return NextResponse.json(data);
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Failed to read channel_stats.csv" },
      { status: 500 }
    );
  }
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      action?: "refresh_stats" | "list_comments" | "reply_comment" | "update_title";
      dryRun?: boolean;
      confirmText?: string;
      videoId?: string;
      title?: string;
      parentId?: string;
      text?: string;
    };

    const action = body.action;

    if (action === "refresh_stats") {
      const res = await runYtManager(["stats", "--max-videos", "50"]);
      const output = [res.stdout, res.stderr].filter(Boolean).join("\n").trim();
      if (res.code !== 0) {
        return NextResponse.json({ ok: false, error: output, output }, { status: 400 });
      }
      const data = await readStatsCsv();
      return NextResponse.json({ ok: true, output, ...data });
    }

    if (action === "list_comments") {
      const res = await runYtManager(["comments", "--max-threads", "30", "--json"]);
      if (res.code !== 0) {
        const output = [res.stdout, res.stderr].filter(Boolean).join("\n").trim();
        return NextResponse.json({ ok: false, error: output, output }, { status: 400 });
      }
      try {
        const parsed = JSON.parse(res.stdout.trim()) as {
          channel?: string;
          commentsDisabled?: boolean;
          threads?: unknown[];
        };
        return NextResponse.json({ ok: true, ...parsed });
      } catch {
        return NextResponse.json({
          ok: true,
          commentsDisabled: false,
          threads: [],
          output: res.stdout,
        });
      }
    }

    if (action === "reply_comment") {
      const parentId = (body.parentId || "").trim();
      const text = (body.text || "").trim();
      const dryRun = body.dryRun !== false;
      if (!parentId || !text) {
        return NextResponse.json(
          { error: "parentId and reply text are required." },
          { status: 400 }
        );
      }
      if (!dryRun && body.confirmText !== "YES") {
        return NextResponse.json(
          { error: 'Human-in-the-loop gate: type exact "YES" to post reply.' },
          { status: 400 }
        );
      }
      const args = ["reply-comment", "--parent-id", parentId, "--text", text];
      if (dryRun) args.push("--dry-run");
      const res = await runYtManager(args, dryRun ? undefined : "YES\n");
      const output = [res.stdout, res.stderr].filter(Boolean).join("\n").trim();
      return NextResponse.json(
        { ok: res.code === 0, dryRun, output, error: res.code === 0 ? undefined : output },
        { status: res.code === 0 ? 200 : 400 }
      );
    }

    if (action === "update_title") {
      const videoId = (body.videoId || "").trim();
      const title = (body.title || "").trim();
      const dryRun = body.dryRun !== false;
      if (!videoId || !title) {
        return NextResponse.json(
          { error: "videoId and title are required." },
          { status: 400 }
        );
      }
      if (title.length > 100) {
        return NextResponse.json(
          { error: "Title must be <= 100 characters." },
          { status: 400 }
        );
      }
      if (!dryRun && body.confirmText !== "YES") {
        return NextResponse.json(
          { error: 'Human-in-the-loop gate: type exact "YES" to update title.' },
          { status: 400 }
        );
      }
      const args = ["update-title", "--video-id", videoId, "--title", title];
      if (dryRun) args.push("--dry-run");
      const res = await runYtManager(args, dryRun ? undefined : "YES\n");
      const output = [res.stdout, res.stderr].filter(Boolean).join("\n").trim();
      if (res.code !== 0) {
        return NextResponse.json({ ok: false, dryRun, error: output, output }, { status: 400 });
      }
      // Refresh CSV automatically after a live title update so the table stays accurate
      if (!dryRun) {
        await runYtManager(["stats", "--max-videos", "50"]);
      }
      const data = await readStatsCsv();
      return NextResponse.json({ ok: true, dryRun, output, ...data });
    }

    return NextResponse.json({ error: "Unsupported action." }, { status: 400 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Growth action failed" },
      { status: 500 }
    );
  }
}
