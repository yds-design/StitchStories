import type { CsvSceneRow } from "./types";

/**
 * RFC-4180 CSV parser supporting UTF-8 BOM, quoted commas,
 * escaped quotes (""), and multiline quoted fields.
 */
export function parseCsvRecords(input: string): string[][] {
  const text = input.replace(/^\uFEFF/, "");
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\r") {
      if (text[i + 1] === "\n") i++;
      row.push(field);
      field = "";
      if (row.some((cell) => cell.trim() !== "")) {
        rows.push(row);
      }
      row = [];
    } else if (ch === "\n") {
      row.push(field);
      field = "";
      if (row.some((cell) => cell.trim() !== "")) {
        rows.push(row);
      }
      row = [];
    } else {
      field += ch;
    }
  }

  row.push(field);
  if (row.some((cell) => cell.trim() !== "")) {
    rows.push(row);
  }

  return rows;
}

export function parseCaptionsCsv(content: string): CsvSceneRow[] {
  const records = parseCsvRecords(content);
  if (records.length < 2) return [];

  const headers = records[0].map((h) => h.trim().toLowerCase());
  const sceneIdx = headers.indexOf("scene");
  const titleIdx = headers.indexOf("title");
  const captionsIdx = headers.indexOf("captions");
  const hindiIdx = headers.indexOf("voice_text_hindi");

  if (sceneIdx === -1) {
    throw new Error('captions.csv is missing required "scene" column.');
  }

  const parsed: CsvSceneRow[] = [];
  for (let i = 1; i < records.length; i++) {
    const r = records[i];
    const sceneNum = Number.parseInt((r[sceneIdx] ?? "").trim(), 10);
    if (!Number.isFinite(sceneNum)) continue;

    parsed.push({
      scene: sceneNum,
      title: (titleIdx >= 0 ? r[titleIdx] : "")?.trim() ?? "",
      captions: (captionsIdx >= 0 ? r[captionsIdx] : "")?.trim() ?? "",
      voiceTextHindi: (hindiIdx >= 0 ? r[hindiIdx] : "")?.trim() ?? "",
    });
  }

  return parsed;
}
