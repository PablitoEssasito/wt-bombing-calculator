import type { Rounds } from "./fit";
import {
  buildWithMissiles,
  carriedWithin,
  compareMissiles,
  missileScoreOf,
  type Armament,
  type MissileScore,
} from "./loadout";
import type { BaseHp } from "./constants";
import type { LoadoutOption, Schedule } from "./types";

/**
 * Drop plans for an aircraft the sheet has no row for yet, laid out the way
 * the sheet lays out its own for most jets: one pack that brings a base down,
 * the one that brings down the most bases, and a loadout for each number of
 * bases up to that, every base given the same pack. Between packs that reach
 * as many, the one that leaves room for the most air-to-air missiles
 * (`buildWithMissiles`), then the sheet's own leaning: one weapon before two,
 * fewer rounds before more, then the lighter — which pays the better multiplier.
 *
 * Checked against the sheet's own top-tier plans at patch 2.63, the rule gets the most
 * bases right on 243 of 292 jets and the pack (by damage and rounds) on 130 of
 * the 191 that keep one pack throughout; the rest are the author's own calls.
 */

/** A weapon a pack may be made of: what one round does to a base, and what it weighs (0 where unknown). */
export type PackWeapon = { bombId: string; damage: number; massKg: number };

/** Bases a pack is tried for at most: more than any map holds at once. */
const MAX_BASES = 12;

/**
 * Every pack of one or two weapons — the sheet's own never mix more — that
 * brings down a base of `threshold` hitpoints with no round to spare (take any
 * one away and the base stands), in the order the sheet leans to: one weapon
 * first, then fewest rounds, then lightest, then by name, so the same weapons
 * always give the same order.
 */
export function packsFor(weapons: readonly PackWeapon[], threshold: number): Rounds[][] {
  const usable = weapons.filter((w) => w.damage > 0).sort((a, b) => a.bombId.localeCompare(b.bombId));
  const byId = new Map(usable.map((w) => [w.bombId, w]));
  const packs: Rounds[][] = [];
  for (const w of usable) packs.push([{ bombId: w.bombId, count: Math.ceil(threshold / w.damage) }]);
  usable.forEach((a, i) => {
    for (const b of usable.slice(i + 1)) {
      for (let na = 1; na * a.damage < threshold; na++) {
        const nb = Math.ceil((threshold - na * a.damage) / b.damage);
        const total = na * a.damage + nb * b.damage;
        // A round of either that could go and leave the base still coming down is one too many.
        if (total - a.damage >= threshold || total - b.damage >= threshold) continue;
        packs.push([
          { bombId: a.bombId, count: na },
          { bombId: b.bombId, count: nb },
        ]);
      }
    }
  });
  const damage = (pack: readonly Rounds[]) => pack.reduce((sum, r) => sum + byId.get(r.bombId)!.damage * r.count, 0);
  const rounds = (pack: readonly Rounds[]) => pack.reduce((n, r) => n + r.count, 0);
  const key = (pack: readonly Rounds[]) => pack.map((r) => `${r.bombId}×${r.count}`).join("+");
  return packs.sort(
    (x, y) =>
      x.length - y.length || rounds(x) - rounds(y) || damage(x) - damage(y) || key(x).localeCompare(key(y)),
  );
}

/**
 * The pack the aircraft can hang the most times over, exactly — no spare
 * round, within its load limit, the game's exclusions kept — and how many
 * times; among those that reach as many, the one that leaves room for the
 * best air-to-air missiles, then the first of `packs`. Null where none hangs
 * even once.
 */
export function bestPack(
  armament: Armament,
  packs: readonly (readonly Rounds[])[],
  byId: Map<string, PackWeapon>,
): { pack: Rounds[]; bases: number } | null {
  // The most rounds of each weapon all the hardpoints together could take, to rule counts out cheaply.
  const most = new Map<string, number>();
  for (const hardpoint of armament.hardpoints) {
    const here = new Map<string, number>();
    for (const option of hardpoint.options) {
      for (const { store, count } of option.stores) {
        if (!store.bomb) continue;
        const n = store.bomb.count * count;
        here.set(store.bomb.id, Math.max(here.get(store.bomb.id) ?? 0, n));
      }
    }
    for (const [id, n] of here) most.set(id, (most.get(id) ?? 0) + n);
  }
  const hangs = (pack: readonly Rounds[], bases: number) => {
    const load = pack.map((r) => ({ bombId: r.bombId, count: r.count * bases }));
    // The rounds alone, racks left out: never more than the build weighs.
    const kg = load.reduce((sum, r) => sum + byId.get(r.bombId)!.massKg * r.count, 0);
    if (armament.maxLoadKg !== null && kg > armament.maxLoadKg) return false;
    return carriedWithin(armament, load, () => false, true) !== null;
  };

  const missilesBeside = (pack: readonly Rounds[], bases: number): MissileScore => {
    const load = pack.map((r) => ({ bombId: r.bombId, count: r.count * bases }));
    const build = buildWithMissiles(armament, load, () => false);
    return build ? missileScoreOf(build, armament) : { total: 0, ir: 0, rangeM: 0 };
  };

  let best: { pack: Rounds[]; bases: number; missiles: MissileScore } | null = null;
  for (const pack of packs) {
    const room = Math.min(MAX_BASES, ...pack.map((r) => Math.floor((most.get(r.bombId) ?? 0) / r.count)));
    if (room < Math.max(1, best?.bases ?? 0)) continue;
    let bases = 0;
    while (bases < room && hangs(pack, bases + 1)) bases++;
    if (bases === 0 || (best && bases < best.bases)) continue;
    const missiles = missilesBeside(pack, bases);
    if (!best || bases > best.bases || compareMissiles(missiles, best.missiles) > 0) {
      best = { pack: [...pack], bases, missiles };
    }
  }
  return best && { pack: best.pack, bases: best.bases };
}

/**
 * One loadout per number of bases up to the most the best pack brings down,
 * most first as the sheet orders them, each with a schedule for every base
 * tier the aircraft meets (`thresholdOf` the damage a base of it takes). A
 * loadout keeps only the tiers it reaches that many bases at.
 */
export function gamePlans(
  armament: Armament,
  weapons: readonly PackWeapon[],
  tiers: readonly BaseHp[],
  thresholdOf: (baseHp: BaseHp) => number,
): LoadoutOption[] {
  const byId = new Map(weapons.map((w) => [w.bombId, w]));
  const byBases = new Map<number, Schedule[]>();
  for (const baseHp of tiers) {
    const best = bestPack(armament, packsFor(weapons, thresholdOf(baseHp)), byId);
    for (let bases = 1; best && bases <= best.bases; bases++) {
      const schedules = byBases.get(bases) ?? [];
      schedules.push({
        bracket: null,
        baseHp,
        bases: Array.from({ length: bases }, () => ({ items: best.pack.map((r) => ({ ...r })) })),
        basesDestroyed: bases,
        bracketNote: null,
      });
      byBases.set(bases, schedules);
    }
  }
  return [...byBases]
    .sort(([a], [b]) => b - a)
    .map(([, schedules]) => ({
      rewardMultiplier: null,
      noteMarker: null,
      note: null,
      discouraged: false,
      schedules,
    }));
}
