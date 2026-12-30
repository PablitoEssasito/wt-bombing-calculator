import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, readFile, readdir, realpath, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

/**
 * The game's own files, from a sparse checkout of the datamine rather than one
 * request per file: an import reads some ten thousand of them, and
 * raw.githubusercontent.com turned that away with 503s and 429s for longer than
 * any retry could wait out. One pull also means every script of an import reads
 * the same patch, even when a new one lands halfway through.
 */
const URL = "https://github.com/gszabi99/War-Thunder-Datamine.git";
const DIR = path.join(process.cwd(), ".cache", "datamine");
/** Everything the import reads, as sparse-checkout patterns: a folder is taken whole. */
const PATHS = [
  "/version",
  "/aces.vromfs.bin_u/gamedata/flightmodels/*.blkx",
  "/aces.vromfs.bin_u/gamedata/flightmodels/weaponpresets/",
  "/aces.vromfs.bin_u/gamedata/weapons/",
  "/aces.vromfs.bin_u/gamedata/damage_model/explosive.blkx",
  "/aces.vromfs.bin_u/gamedata/damage_model/armor_classes.blkx",
  "/char.vromfs.bin_u/config/wpcost.blkx",
  "/char.vromfs.bin_u/config/warpoints.blkx",
  "/char.vromfs.bin_u/config/rank.blkx",
  "/char.vromfs.bin_u/config/items.blkx",
  "/lang.vromfs.bin_u/lang/units.csv",
  "/lang.vromfs.bin_u/lang/units_weaponry.csv",
  "/lang.vromfs.bin_u/lang/menu.csv",
  "/mis.vromfs.bin_u/gamedata/missions/templates/destroy_bomb_areas_template.blkx",
  "/mis.vromfs.bin_u/gamedata/missions/templates/enduring_confrontation/bdt_bases_destroy_template.blkx",
];
/** How long a pull is reused without asking for a newer patch: one import's worth. */
const FRESH_MS = 60 * 60 * 1000;
const ATTEMPTS = 4;

const run = promisify(execFile);

export type Checkout = {
  /** A file's bytes, or null when the datamine has none by that path. */
  read: (file: string) => Promise<Buffer | null>;
  /** The names of the files in a folder. */
  list: (folder: string) => Promise<string[]>;
};

export async function checkout(source: { url: string; dir: string; paths: string[]; freshMs: number }): Promise<Checkout> {
  const { url, dir, paths, freshMs } = source;
  // Written only once a pull is wholly on disk, so one cut short is done again.
  const stamp = path.join(dir, ".git", "import-pulled");
  if (!existsSync(stamp) || Date.now() - (await stat(stamp)).mtimeMs >= freshMs) {
    await mkdir(dir, { recursive: true });
    const git = (...args: string[]) => run("git", ["-C", dir, ...args], { maxBuffer: 1 << 26 });
    await git("init", "-q");
    // As the datamine has them: Windows would rewrite line endings, and stops at 260-character paths.
    await git("config", "core.autocrlf", "false");
    await git("config", "core.longpaths", "true");
    // Someone else's repo: a link in it must not lead an import to this machine's own files, secrets included.
    await git("config", "core.symlinks", "false");
    await git("config", "remote.origin.url", url);
    await git("sparse-checkout", "set", "--no-cone", ...paths);
    for (let attempt = 1; ; attempt++) {
      try {
        await git("fetch", "-q", "--depth", "1", "--filter=blob:none", "origin", "master");
        await git("checkout", "-q", "--force", "--detach", "FETCH_HEAD");
        break;
      } catch (error) {
        if (attempt === ATTEMPTS) throw error;
        console.warn(`retry ${attempt}/${ATTEMPTS - 1}  ${url}: ${String(error)}`);
        await new Promise((resolve) => setTimeout(resolve, 10_000 * 2 ** (attempt - 1)));
      }
    }
    await writeFile(stamp, "");
  }
  // Nor may a path, some of which are written in the datamine's own files.
  const root = await realpath(dir);
  const inside = async (name: string) => {
    const at = path.resolve(root, name);
    const real = existsSync(at) ? await realpath(at) : at;
    if (!real.startsWith(root + path.sep)) throw new Error(`${name}: leads out of the datamine`);
    return real;
  };
  return {
    read: async (file) => {
      const at = await inside(file);
      return existsSync(at) ? readFile(at) : null;
    },
    list: async (folder) =>
      (await readdir(await inside(folder), { withFileTypes: true })).filter((e) => e.isFile()).map((e) => e.name),
  };
}

let datamine: Promise<Checkout> | null = null;
const opened = () => (datamine ??= checkout({ url: URL, dir: DIR, paths: PATHS, freshMs: FRESH_MS }));

/**
 * One of the datamine's files, or null when it has none by that path. A new
 * folder has to be added to `PATHS` first.
 */
export const datamineFile = async (file: string) => (await opened()).read(file);

/** The names of the files in one of the datamine's folders. */
export const datamineList = async (folder: string) => (await opened()).list(folder);
