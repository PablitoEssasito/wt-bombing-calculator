import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { datamineFile } from "./datamine";

/**
 * One of the game's localisation files (lang.vromfs.bin_u/lang), from the
 * cache when asked to. Read by `localize`, and by `images` for the names of
 * the aircraft the sheet does not list.
 */
const CACHE_DIR = path.join(process.cwd(), ".cache", "lang");

export async function loadLangCsv(file: string, useCache: boolean): Promise<string> {
  const cached = path.join(CACHE_DIR, file);
  if (useCache && existsSync(cached)) return readFile(cached, "utf8");
  const csv = await datamineFile(`lang.vromfs.bin_u/lang/${file}`);
  if (!csv) throw new Error(`${file}: not in the datamine`);
  const text = csv.toString("utf8");
  await mkdir(CACHE_DIR, { recursive: true });
  await writeFile(cached, text, "utf8");
  return text;
}
