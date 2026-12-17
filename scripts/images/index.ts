import { mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import sharp from "sharp";
import type { Aircraft, Meta } from "../../src/domain/types";
import { loadLangCsv } from "../shared/lang";
import { loadWpcost } from "../shared/wpcost";
import { langColumns, parseLangCsv } from "../localize/parse";
import { GAME_ONLY_UNITS, gameOnlyAircraft } from "./game-only";
import { matchAircraft, parseUnitList, type WikiUnit } from "./match";

const WIKI_INDEX = "https://wiki.warthunder.com/aviation";
/** The encyclopedia's full render: 512x256, the aircraft alone on transparency. */
const RENDER = (id: string) => `https://static.encyclopedia.warthunder.com/images/${id}.png`;
/** The small tech-tree slot icon — what the source spreadsheet itself used. */
const ICON = (id: string) => `https://static.encyclopedia.warthunder.com/slots/${id}.png`;

const OUT_RENDERS = path.join(process.cwd(), "public", "aircraft", "renders");
const OUT_ICONS = path.join(process.cwd(), "public", "aircraft", "icons");
/** Written again with the game's aircraft the sheet has no row for yet after its own (game-only.ts). */
const OUT_AIRCRAFT = path.join(process.cwd(), "src", "data", "aircraft.json");
const OUT_META = path.join(process.cwd(), "src", "data", "meta.json");
const OUT_DATA = path.join(process.cwd(), "src", "data", "images.json");
/**
 * Shipped: aircraft ids the wiki marks a squadron vehicle — earned through a
 * squadron's own activity rather than research or purchase, the same set the
 * game's tech tree colours green. Premium needs no file of its own; the sheet
 * already states it per aircraft, in `category` (see `src/domain/constants.ts`).
 */
const OUT_SQUADRON = path.join(process.cwd(), "src", "data", "squadron.json");
/**
 * Shipped: aircraft id to the wiki's own class (fighter / bomber / strike
 * aircraft) — the same grouping the game's tech tree itself uses, read
 * straight off the unit list rather than guessed from the sheet's loadouts.
 */
const OUT_TYPES = path.join(process.cwd(), "src", "data", "vehicle-types.json");
const CACHE = path.join(process.cwd(), ".cache", "wiki-aviation.html");

const useCache = process.argv.includes("--cache");

async function loadUnits(): Promise<WikiUnit[]> {
  if (useCache && existsSync(CACHE)) return parseUnitList(await readFile(CACHE, "utf8"));

  const response = await fetch(WIKI_INDEX, { headers: { "user-agent": "Mozilla/5.0" } });
  if (!response.ok) throw new Error(`Wiki index: HTTP ${response.status}`);
  const html = await response.text();

  await mkdir(path.dirname(CACHE), { recursive: true });
  await writeFile(CACHE, html, "utf8");
  return parseUnitList(html);
}

/**
 * Downloads one image and re-encodes it as WebP without resizing.
 *
 * Both sources are already the size they need to be — the render is 512x256, the
 * icon a tiny 122x66 — so the only thing sharp does here is switch container.
 * Quality 95 is close enough to lossless that re-encoding twice (once here, once
 * if the source is ever re-fetched) will not show, while still cutting the PNG's
 * size by two thirds or more.
 */
async function fetchAsWebp(url: string, outFile: string): Promise<boolean> {
  const response = await fetch(url, { headers: { "user-agent": "Mozilla/5.0" } });
  if (!response.ok) return false;
  const source = Buffer.from(await response.arrayBuffer());
  await sharp(source).webp({ quality: 95 }).toFile(outFile);
  return true;
}

async function main() {
  // The sheet's rows only: the ones a last run added are made again below.
  const sheetAircraft = (JSON.parse(await readFile(OUT_AIRCRAFT, "utf8")) as Aircraft[]).filter(
    (plane) => plane.source !== "game",
  );

  const units = await loadUnits();
  console.log(`Wiki lists ${units.length} units`);

  const { matches, unmatched } = matchAircraft(sheetAircraft, units);
  const byMethod = new Map<string, number>();
  for (const { method } of matches.values()) {
    byMethod.set(method, (byMethod.get(method) ?? 0) + 1);
  }
  console.log(
    `Matched ${matches.size}/${sheetAircraft.length} ` +
      `(${[...byMethod].map(([m, n]) => `${m} ${n}`).join(", ")})`,
  );
  if (unmatched.length > 0) {
    console.log(`No wiki entry for ${unmatched.length}:`);
    for (const plane of unmatched) console.log(`   ${plane.nation}/${plane.name}`);
  }

  // The game's aircraft the sheet has no row for yet, after its own.
  const { units: costs } = await loadWpcost(useCache);
  const unitNames = langColumns(parseLangCsv(await loadLangCsv("units.csv", useCache)), "English", "English");
  const extra = gameOnlyAircraft(
    GAME_ONLY_UNITS,
    new Set([...matches.values()].map((match) => match.unit.id)),
    new Set(sheetAircraft.map((plane) => plane.id)),
    (unit) => costs[unit],
    (unit) => (unitNames.get(`${unit}_shop`) ?? unitNames.get(`${unit}_0`))?.english || undefined,
  );
  const aircraft = [...sheetAircraft, ...extra.aircraft];
  await writeFile(OUT_AIRCRAFT, JSON.stringify(aircraft));
  // The count the home and about pages give: every aircraft the site lists.
  const meta = JSON.parse(await readFile(OUT_META, "utf8")) as Meta;
  await writeFile(OUT_META, JSON.stringify({ ...meta, aircraftCount: aircraft.length }, null, 2));
  console.log(
    `Added ${extra.aircraft.length} aircraft the sheet does not list yet` +
      (extra.listed.length > 0 ? `; the sheet lists ${extra.listed.join(", ")} now — drop them from game-only.ts` : ""),
  );

  await mkdir(OUT_RENDERS, { recursive: true });
  await mkdir(OUT_ICONS, { recursive: true });

  // In the sheet's order, so the files keep one order whichever pass matched each.
  const wanted = new Map<string, string>();
  for (const plane of aircraft) {
    const unit = matches.get(plane.id)?.unit.id ?? extra.unitOf.get(plane.id);
    if (unit) wanted.set(plane.id, unit);
  }

  // Several of the sheet's aircraft can share one wiki unit, so fetch each once.
  const unitIds = [...new Set(wanted.values())];
  let done = 0;
  const failed: string[] = [];

  for (const unitId of unitIds) {
    const renderFile = path.join(OUT_RENDERS, `${unitId}.webp`);
    const iconFile = path.join(OUT_ICONS, `${unitId}.webp`);

    try {
      if (!existsSync(renderFile)) {
        const ok = await fetchAsWebp(RENDER(unitId), renderFile);
        if (!ok) throw new Error(`render: HTTP not ok for ${unitId}`);
      }
      if (!existsSync(iconFile)) {
        const ok = await fetchAsWebp(ICON(unitId), iconFile);
        if (!ok) throw new Error(`icon: HTTP not ok for ${unitId}`);
      }
      done++;
      if (done % 50 === 0) console.log(`   ${done}/${unitIds.length}…`);
    } catch (error) {
      failed.push(`${unitId}: ${(error as Error).message}`);
    }
  }

  console.log(`\nImages: ${done} complete, ${failed.length} failed`);
  for (const f of failed.slice(0, 10)) console.log(`   ${f}`);

  // Only keep aircraft whose pair of images actually landed on disk.
  const map: Record<string, string> = {};
  for (const [aircraftId, unitId] of wanted) {
    const hasBoth =
      existsSync(path.join(OUT_RENDERS, `${unitId}.webp`)) &&
      existsSync(path.join(OUT_ICONS, `${unitId}.webp`));
    if (hasBoth) map[aircraftId] = unitId;
  }
  await writeFile(OUT_DATA, JSON.stringify(map));
  console.log(`Wrote ${Object.keys(map).length} image references to src/data/images.json`);

  const wikiUnits = new Map(units.map((unit) => [unit.id, unit]));
  const squadron = [...wanted]
    .filter(([aircraftId, unitId]) => aircraftId in map && wikiUnits.get(unitId)?.rewardKind === 2)
    .map(([aircraftId]) => aircraftId)
    .sort();
  await writeFile(OUT_SQUADRON, JSON.stringify(squadron));
  console.log(`Wrote ${squadron.length} squadron-vehicle ids to src/data/squadron.json`);

  const types: Record<string, string> = {};
  for (const aircraftId of wanted.keys()) {
    const type = matches.get(aircraftId)?.unit.vehicleType ?? extra.typeOf.get(aircraftId);
    if (aircraftId in map && type) types[aircraftId] = type;
  }
  await writeFile(OUT_TYPES, JSON.stringify(types));
  console.log(`Wrote ${Object.keys(types).length} vehicle classes to src/data/vehicle-types.json`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
