import fs from "node:fs";
import fsp from "node:fs/promises";
import path from "node:path";
import { resolveProjectFolder } from "./project";
import type { ActivePackPalette } from "./types";

const GLOBAL_DESIGN_MD = path.resolve(process.cwd(), "config", "design.md");
const MAX_DESIGN_MD_BYTES = 1024 * 1024; // 1 MB

export interface ParsedDesignMd {
  source: "project" | "global";
  filePath: string;
  content: string;
  colors: string[];
  fontMentions: string[];
  palette: ActivePackPalette | null;
  updatedAt: string;
}

const HEX_REGEX = /#[0-9a-fA-F]{6}\b/g;
const KNOWN_FONTS = [
  "Playfair Display",
  "Bebas Neue",
  "Caveat",
  "Montserrat",
  "Poppins",
  "Noto Sans Devanagari",
  "Inter",
  "Lora",
  "Oswald",
  "Roboto",
];

export function extractColorsFromMarkdown(content: string): string[] {
  const matches = content.match(HEX_REGEX) ?? [];
  const unique: string[] = [];
  for (const hex of matches) {
    const upper = hex.toUpperCase();
    if (!unique.includes(upper)) unique.push(upper);
    if (unique.length >= 12) break;
  }
  return unique;
}

export function extractFontsFromMarkdown(content: string): string[] {
  const lower = content.toLowerCase();
  return KNOWN_FONTS.filter((f) => lower.includes(f.toLowerCase()));
}

export function buildPaletteFromColors(colors: string[], label: string): ActivePackPalette | null {
  if (colors.length < 2) return null;
  const primary = colors[0];
  const secondary = colors[1] ?? "#00F5D4";
  const tertiary = colors[2] ?? "#FF477E";
  const cream = colors[3] ?? "#FFF8EB";
  return {
    id: "design-md-custom",
    name: `${label} (design.md)`,
    primary,
    secondary,
    tertiary,
    cream,
    cardBg: "rgba(15, 18, 28, 0.78)",
    titleAccents: [
      { primary, badge: secondary, bg: "rgba(15, 18, 28, 0.84)" },
      { primary: secondary, badge: tertiary, bg: "rgba(15, 18, 28, 0.84)" },
      { primary: tertiary, badge: primary, bg: "rgba(15, 18, 28, 0.84)" },
      { primary: cream, badge: secondary, bg: "rgba(15, 18, 28, 0.84)" },
    ],
  };
}

export function validateDesignMdContent(content: string): { ok: boolean; error?: string } {
  const bytes = Buffer.byteLength(content, "utf-8");
  if (bytes === 0) return { ok: false, error: "design.md is empty." };
  if (bytes > MAX_DESIGN_MD_BYTES) {
    return { ok: false, error: "design.md exceeds max size of 1 MB." };
  }
  return { ok: true };
}

export async function readDesignMd(folder?: string): Promise<ParsedDesignMd | null> {
  // Prefer project-specific content/<folder>/design.md, fallback to global config/design.md
  if (folder?.trim()) {
    try {
      const pPath = path.join(resolveProjectFolder(folder), "design.md");
      if (fs.existsSync(/*turbopackIgnore: true*/ pPath)) {
        const content = await fsp.readFile(/*turbopackIgnore: true*/ pPath, "utf-8");
        const stat = await fsp.stat(/*turbopackIgnore: true*/ pPath);
        const colors = extractColorsFromMarkdown(content);
        return {
          source: "project",
          filePath: pPath,
          content,
          colors,
          fontMentions: extractFontsFromMarkdown(content),
          palette: buildPaletteFromColors(colors, folder),
          updatedAt: stat.mtime.toISOString(),
        };
      }
    } catch {
      // fall through to global
    }
  }

  try {
    if (fs.existsSync(/*turbopackIgnore: true*/ GLOBAL_DESIGN_MD)) {
      const content = await fsp.readFile(/*turbopackIgnore: true*/ GLOBAL_DESIGN_MD, "utf-8");
      const stat = await fsp.stat(/*turbopackIgnore: true*/ GLOBAL_DESIGN_MD);
      const colors = extractColorsFromMarkdown(content);
      return {
        source: "global",
        filePath: GLOBAL_DESIGN_MD,
        content,
        colors,
        fontMentions: extractFontsFromMarkdown(content),
        palette: buildPaletteFromColors(colors, "Global"),
        updatedAt: stat.mtime.toISOString(),
      };
    }
  } catch {
    return null;
  }

  return null;
}

export async function saveDesignMd(
  content: string,
  scope: "project" | "global",
  folder?: string
): Promise<ParsedDesignMd> {
  const check = validateDesignMdContent(content);
  if (!check.ok) throw new Error(check.error);

  let targetPath: string;
  let label: string;
  if (scope === "project") {
    if (!folder?.trim()) throw new Error("Project folder is required for project design.md.");
    const dir = resolveProjectFolder(folder);
    await fsp.mkdir(/*turbopackIgnore: true*/ dir, { recursive: true });
    targetPath = path.join(dir, "design.md");
    label = folder;
  } else {
    await fsp.mkdir(/*turbopackIgnore: true*/ path.dirname(GLOBAL_DESIGN_MD), {
      recursive: true,
    });
    targetPath = GLOBAL_DESIGN_MD;
    label = "Global";
  }

  await fsp.writeFile(/*turbopackIgnore: true*/ targetPath, content, "utf-8");
  const colors = extractColorsFromMarkdown(content);
  return {
    source: scope,
    filePath: targetPath,
    content,
    colors,
    fontMentions: extractFontsFromMarkdown(content),
    palette: buildPaletteFromColors(colors, label),
    updatedAt: new Date().toISOString(),
  };
}

export async function deleteDesignMd(
  scope: "project" | "global",
  folder?: string
): Promise<void> {
  const targetPath =
    scope === "project" && folder?.trim()
      ? path.join(resolveProjectFolder(folder), "design.md")
      : GLOBAL_DESIGN_MD;
  if (fs.existsSync(/*turbopackIgnore: true*/ targetPath)) {
    await fsp.unlink(/*turbopackIgnore: true*/ targetPath);
  }
}
