import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { resolveProjectFolder } from "./project";

export interface ConsentRecord {
  folder: string;
  action: "ai_generate" | "render" | "voice_clone";
  rightsConfirmed: boolean;
  ownerResponsibilityAccepted: boolean;
  musicLicenseConfirmed: boolean;
  voiceCloneConsent: boolean;
  aiDisclosureAcknowledged: boolean;
  timestamp: string;
  note?: string;
}

const CONSENT_FILE = ".consent-log.json";

export async function readConsentLog(folder: string): Promise<ConsentRecord[]> {
  try {
    const filePath = path.join(resolveProjectFolder(folder), CONSENT_FILE);
    if (!fs.existsSync(/*turbopackIgnore: true*/ filePath)) return [];
    const raw = await fsp.readFile(/*turbopackIgnore: true*/ filePath, "utf-8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as ConsentRecord[]) : [];
  } catch {
    return [];
  }
}

export async function appendConsentRecord(
  record: Omit<ConsentRecord, "timestamp">
): Promise<ConsentRecord> {
  const dir = resolveProjectFolder(record.folder);
  await fsp.mkdir(/*turbopackIgnore: true*/ dir, { recursive: true });
  const existing = await readConsentLog(record.folder);
  const entry: ConsentRecord = {
    ...record,
    timestamp: new Date().toISOString(),
  };
  const next = [...existing.slice(-49), entry];
  await fsp.writeFile(
    /*turbopackIgnore: true*/ path.join(dir, CONSENT_FILE),
    JSON.stringify(next, null, 2),
    "utf-8"
  );
  return entry;
}
