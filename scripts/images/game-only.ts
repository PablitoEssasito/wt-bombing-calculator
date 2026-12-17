import type { VehicleCategory } from "../../src/domain/constants";
import type { Aircraft } from "../../src/domain/types";
import { nationOfCountry } from "../armament/reconcile";
import { economyOf, rankToBr, type UnitCost } from "../battle-ratings/parse";
import { slugify } from "../etl/parse-nations";
import type { VehicleType } from "./match";

/**
 * The game's aircraft the site lists before the sheet has a row for them: the
 * bombers and strike aircraft of a patch the sheet has not caught up with yet,
 * by the game's unit name. Their loadouts are worked out from what they hang
 * in the game (src/domain/game-plans.ts). Once the sheet lists one, its row
 * takes the unit and this entry drops out on its own.
 */
export const GAME_ONLY_UNITS = [
  // 2.62–2.63
  "f_16bm_indonesia",
  "f_35a",
  "f_35a_finland",
  "f_35a_germany",
  "f_35a_italy",
  "f_35a_japan",
  "f_35a_netherlands",
  "f_35a_raaf",
  "f_35i_adir",
  "f_4f_kws_lv_wtd61",
  "j_15",
  "j_35",
  "mig_29k_india",
  "mig_29m2_egypt",
  "mirage_2000_9ead_uae",
  "su_22m4_iriaf",
  "su_35s",
] as const;

/** The game's class for a unit, as the wiki's three name it. */
const CLASS_OF: Record<string, VehicleType> = {
  exp_fighter: "fighter",
  exp_bomber: "bomber",
  exp_assault: "assault",
};

/**
 * One aircraft for each unit of `units` no sheet row has claimed, named as the
 * game's tech tree names it and filed by its price list — the BR and category
 * `battle-ratings` writes again anyway. Its id is made the way the sheet's are,
 * `<nation>-<name>`, so a link to it still works once the sheet lists it.
 *
 * Throws on a unit the game has no price, nation or name for: a list entry
 * that names nothing is a mistake to fix, not one to skip.
 */
export function gameOnlyAircraft(
  units: readonly string[],
  claimed: ReadonlySet<string>,
  takenIds: ReadonlySet<string>,
  costOf: (unit: string) => UnitCost | undefined,
  nameOf: (unit: string) => string | undefined,
): { aircraft: Aircraft[]; unitOf: Map<string, string>; typeOf: Map<string, VehicleType>; listed: string[] } {
  const aircraft: Aircraft[] = [];
  const unitOf = new Map<string, string>();
  const typeOf = new Map<string, VehicleType>();
  const listed: string[] = [];
  const used = new Set(takenIds);
  for (const unit of units) {
    if (claimed.has(unit)) {
      listed.push(unit);
      continue;
    }
    const cost = costOf(unit);
    const nation = nationOfCountry(cost?.country);
    const name = nameOf(unit);
    const rank = cost?.economicRankHistorical;
    if (!cost || !nation || !name || rank === undefined || cost.rank === undefined) {
      throw new Error(`${unit}: the game gives no price, nation or name for it`);
    }
    const base = `${nation}-${slugify(name)}`;
    let id = base;
    for (let n = 2; used.has(id); n++) id = `${base}-${n}`;
    used.add(id);
    const { special, fighter } = economyOf(cost);
    const category: VehicleCategory = `${special ? "premium" : "tt"}-${fighter ? "fighter" : "bomber"}`;
    aircraft.push({ id, name, nation, rank: cost.rank, br: rankToBr(rank), category, options: [], source: "game" });
    unitOf.set(id, unit);
    const type = CLASS_OF[cost.unitClass ?? ""];
    if (type) typeOf.set(id, type);
  }
  return { aircraft, unitOf, typeOf, listed };
}
