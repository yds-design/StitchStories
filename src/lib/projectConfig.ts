import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { resolveProjectFolder } from "./project";
import type {
  MasterPlanData,
  PipelineStateFile,
  ProjectMetadata,
  ProjectPipelineConfig,
  StoryboardScene,
} from "./types";

const CONFIG_FILE = "project-config.json";
const SCENES_FILE = "scenes.json";
const METADATA_FILE = "metadata.json";
const MASTER_PLAN_FILE = "master-plan.json";
const PIPELINE_STATE_FILE = ".pipeline-state.json";

export function defaultProjectConfig(folder: string): ProjectPipelineConfig {
  return {
    folder,
    scriptSource: "ai_prompt",
    defaultVisualSource: "upload_video",
    defaultAudioSource: "free_tts",
    musicSource: "upload_audio",
    captionSource: "csv_or_script",
    clipAudioMode: "mute",
    languageMode: "auto_mix",
    nichePreset: "Indian Travel Tots",
    defaultVoiceId: "hi-IN-MadhurNeural",
    outputDestination: "local",
    driveFolderId: "",
    autoPurgeAfterUpload: false,
    updatedAt: new Date().toISOString(),
  };
}

export async function readProjectConfig(folder: string): Promise<ProjectPipelineConfig> {
  const fp = path.join(resolveProjectFolder(folder), CONFIG_FILE);
  try {
    if (!fs.existsSync(/*turbopackIgnore: true*/ fp)) return defaultProjectConfig(folder);
    const raw = JSON.parse(await fsp.readFile(/*turbopackIgnore: true*/ fp, "utf-8"));
    return { ...defaultProjectConfig(folder), ...raw, folder };
  } catch {
    return defaultProjectConfig(folder);
  }
}

export async function saveProjectConfig(
  folder: string,
  patch: Partial<ProjectPipelineConfig>
): Promise<ProjectPipelineConfig> {
  const dir = resolveProjectFolder(folder);
  await fsp.mkdir(/*turbopackIgnore: true*/ dir, { recursive: true });
  const current = await readProjectConfig(folder);
  const next: ProjectPipelineConfig = {
    ...current,
    ...patch,
    folder,
    updatedAt: new Date().toISOString(),
  };
  await fsp.writeFile(
    /*turbopackIgnore: true*/ path.join(dir, CONFIG_FILE),
    JSON.stringify(next, null, 2),
    "utf-8"
  );
  return next;
}

export async function readStoryboardScenes(folder: string): Promise<StoryboardScene[]> {
  const fp = path.join(resolveProjectFolder(folder), SCENES_FILE);
  try {
    if (!fs.existsSync(/*turbopackIgnore: true*/ fp)) return [];
    const parsed = JSON.parse(await fsp.readFile(/*turbopackIgnore: true*/ fp, "utf-8"));
    return Array.isArray(parsed) ? (parsed as StoryboardScene[]) : [];
  } catch {
    return [];
  }
}

function csvCell(val: string): string {
  const s = (val ?? "").replace(/\r?\n/g, " ");
  if (s.includes(",") || s.includes('"') || s.includes("\n")) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

/** Saves scenes.json AND syncs captions.csv so the existing Stitcher works immediately. */
export async function saveStoryboardScenes(
  folder: string,
  scenes: StoryboardScene[]
): Promise<void> {
  const dir = resolveProjectFolder(folder);
  await fsp.mkdir(/*turbopackIgnore: true*/ dir, { recursive: true });

  await fsp.writeFile(
    /*turbopackIgnore: true*/ path.join(dir, SCENES_FILE),
    JSON.stringify(scenes, null, 2),
    "utf-8"
  );

  const header = "scene,title,captions,voice_text_hindi";
  const rows = scenes.map((s, idx) => {
    const n = Number.isFinite(s.scene) ? s.scene : idx + 1;
    return [
      String(n),
      csvCell(s.title),
      csvCell(s.captions),
      csvCell(s.voice_text_hindi),
    ].join(",");
  });
  // Write UTF-8 with BOM matching the original Google Drive CSV convention
  const csvContent = "\uFEFF" + [header, ...rows].join("\r\n");
  await fsp.writeFile(
    /*turbopackIgnore: true*/ path.join(dir, "captions.csv"),
    csvContent,
    "utf-8"
  );
}

export async function readProjectMetadata(folder: string): Promise<ProjectMetadata | null> {
  const fp = path.join(resolveProjectFolder(folder), METADATA_FILE);
  try {
    if (!fs.existsSync(/*turbopackIgnore: true*/ fp)) return null;
    return JSON.parse(await fsp.readFile(/*turbopackIgnore: true*/ fp, "utf-8")) as ProjectMetadata;
  } catch {
    return null;
  }
}

export async function saveProjectMetadata(
  folder: string,
  metadata: ProjectMetadata
): Promise<void> {
  const dir = resolveProjectFolder(folder);
  await fsp.mkdir(/*turbopackIgnore: true*/ dir, { recursive: true });
  await fsp.writeFile(
    /*turbopackIgnore: true*/ path.join(dir, METADATA_FILE),
    JSON.stringify(metadata, null, 2),
    "utf-8"
  );
}

export async function readMasterPlan(folder: string): Promise<MasterPlanData | null> {
  const fp = path.join(resolveProjectFolder(folder), MASTER_PLAN_FILE);
  try {
    if (!fs.existsSync(/*turbopackIgnore: true*/ fp)) return null;
    return JSON.parse(await fsp.readFile(/*turbopackIgnore: true*/ fp, "utf-8")) as MasterPlanData;
  } catch {
    return null;
  }
}

export async function saveMasterPlan(
  folder: string,
  plan: MasterPlanData
): Promise<void> {
  const dir = resolveProjectFolder(folder);
  await fsp.mkdir(/*turbopackIgnore: true*/ dir, { recursive: true });
  await fsp.writeFile(
    /*turbopackIgnore: true*/ path.join(dir, MASTER_PLAN_FILE),
    JSON.stringify(plan, null, 2),
    "utf-8"
  );
}

export async function readPipelineState(folder: string): Promise<PipelineStateFile> {
  const fp = path.join(resolveProjectFolder(folder), PIPELINE_STATE_FILE);
  try {
    if (!fs.existsSync(/*turbopackIgnore: true*/ fp)) {
      return { folder, scenes: {}, updatedAt: new Date().toISOString() };
    }
    return JSON.parse(await fsp.readFile(/*turbopackIgnore: true*/ fp, "utf-8")) as PipelineStateFile;
  } catch {
    return { folder, scenes: {}, updatedAt: new Date().toISOString() };
  }
}

export async function updatePipelineSceneState(
  folder: string,
  sceneNum: number,
  patch: Partial<PipelineStateFile["scenes"][number]>
): Promise<PipelineStateFile> {
  const dir = resolveProjectFolder(folder);
  await fsp.mkdir(/*turbopackIgnore: true*/ dir, { recursive: true });
  const current = await readPipelineState(folder);
  const existing = current.scenes[sceneNum] ?? {
    scene: sceneNum,
    voiceStatus: "idle" as const,
    visualStatus: "idle" as const,
    updatedAt: new Date().toISOString(),
  };
  current.scenes[sceneNum] = {
    ...existing,
    ...patch,
    scene: sceneNum,
    updatedAt: new Date().toISOString(),
  };
  current.updatedAt = new Date().toISOString();
  await fsp.writeFile(
    /*turbopackIgnore: true*/ path.join(dir, PIPELINE_STATE_FILE),
    JSON.stringify(current, null, 2),
    "utf-8"
  );
  return current;
}
