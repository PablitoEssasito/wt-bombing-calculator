import { existsSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fetchFile } from "./fetch-file";

/**
 * One of the game's localisation files (lang.vromfs.bin_u/lang), from the
 * cache when asked to. Read by `localize`, and by `images` for the names of
 * the aircraft the sheet does not list.
 */
const LANG_URL = (file: string) =>
  `https://raw.githubusercontent.com/gszabi99/War-Thunder-Datamine/master/lang.vromfs.bin_u/lang/${file}`;
const CACHE_DIR = path.join(process.cwd(), ".cache", "lang");

export async function loadLangCsv(file: string, useCache: boolean): Promise<string> {
  const cached = path.join(CACHE_DIR, file);
  if (useCache && existsSync(cached)) return readFile(cached, "utf8");
  const csv = await fetchFile(LANG_URL(file));
  if (!csv) throw new Error(`${file}: HTTP 404`);
  const text = csv.toString("utf8");
  await mkdir(CACHE_DIR, { recursive: true });
  await writeFile(cached, text, "utf8");
  return text;
}
