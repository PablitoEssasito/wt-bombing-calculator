import type { BaseHp, Nation, VehicleCategory } from "./constants";
import type { WeaponCategory, WeaponTag } from "./weapon-tags";

export type BombKind =
  | "GP"
  | "AP"
  | "DRAG"
  | "INC"
  | "MINE"
  | "GNSS"
  | "LAS"
  | "TV"
  | "IR"
  | "RC"
  | "ROCKET"
  | "AGM"
  | "AAM"
  | "TORPEDO"
  | "GUN"
  | "OTHER";

/** Where a row's damage to a base comes from. */
export type DamageSource =
  /** `weaponDamage` in the game's own wpcost.blkx — a store's, or a fixed setup's over its bombs. */
  | "game"
  /** Worked out from the game's own explosion model, for what the game does not price (see base-damage.ts). */
  | "estimate";

export type Bomb = {
  id: string;
  /**
   * Short name used by the loadout tabs — the join key between the two datasets.
   * Empty for a row that comes from the game's files alone.
   */
  chartName: string;
  fullName: string;
  /**
   * The sheet's kind column for its own rows — except a guided bomb's, which
   * follows the seeker the game's files give it (the sheet files the AASM's
   * laser and IR versions under GNSS beside the GPS one). A row from the game
   * alone takes its kind from its file.
   */
  kind: BombKind;
  /**
   * The key the game labels a guided weapon's guidance by
   * (`missile/guidance/<key>` in its lang files): "laser+IOG+GNSS" for a
   * Paveway IV, "tv+IOG+GNSS" for a KD-88, "sns" for a JDAM. Absent for
   * anything unguided.
   */
  guidance?: string;
  /**
   * What the armament pages file it under and filter it by, from the game's
   * file (see weapon-tags.ts) — or, for a sheet row the game has none for,
   * from its kind. Set by the armament import.
   */
  category?: WeaponCategory;
  tags?: WeaponTag[];
  /** Present, as "game", only on a row the sheet has no entry for. */
  source?: "game";
  /**
   * A sheet row no file of the game's ties to, standing for the weapon the game
   * has under the same name — its figures that weapon's. Gets no page of its
   * own: it is that weapon's, twice.
   */
  aliasOf?: string;
  /**
   * The nation block of the Bomb Chart tab this row was printed under. Null for
   * anything with no chart row at all — every rocket (see scripts/etl/rockets.ts)
   * and the bomb the chart is missing.
   *
   * Several nations reuse each other's bombs — the block says where it was
   * first catalogued, not an exhaustive list of who can carry it.
   */
  nation: Nation | null;
  massKg: number | null;
  /** Mass as printed in the source, e.g. "110 lb" — nations use different units. */
  massLabel: string;
  tntKg: number | null;
  /**
   * Damage one of these does to a base, in base hitpoints: the game's own price
   * wherever it states one — the weapon's, or a fixed setup's over its rounds —
   * else an estimate from the game's explosion model; never the sheet's figure.
   * `damageSource` says which. Null for what cannot hurt a base at all as far as
   * anything says — air-to-air missiles, guns.
   */
  damageValue: number | null;
  damageSource?: DamageSource;
  /** damageValue per kg of carried mass; the 💡 column of the source chart, or derived. */
  efficiency: number | null;
  /**
   * Bombs-per-base as printed in the source chart, one entry per BASE_HP_TIERS
   * value. Kept so the test suite can check our formula against the source.
   */
  sheetCounts: number[] | null;
  /**
   * What the sheet itself printed, for each figure the game's files overrule —
   * kept so the difference can be shown and reported, and so a rerun of the
   * import compares against the sheet rather than its own last answer.
   */
  sheet?: Partial<Pick<Bomb, "kind" | "massKg" | "massLabel" | "tntKg" | "damageValue" | "efficiency">>;
  /**
   * Every nation whose aircraft actually carry this bomb in their loadouts —
   * read off the loadout data itself (`scripts/etl/index.ts`), not the chart's
   * `nation` column above. That column is "first catalogued under", which
   * leaves every rocket empty (the chart never priced them at all) and misses
   * the ordinary bombs that cross nations through lend-lease and licence-built
   * aircraft. This is the field the bomb chart's own nation filter reads.
   */
  usedByNations: Nation[];
};

/**
 * One round's figures as the game's weapon tooltip shows them
 * (gui/scripts/weaponry/weaponryinfo.nut), in the game's own units.
 */
export type WeaponStats = {
  massKg?: number;
  massLbs?: number;
  caliberMm?: number;
  /** Rounds a minute, for a gun. */
  fireRate?: number;
  /** See `Bomb.guidance`. */
  guidance?: string;
  /** How a wire- or radio-steered weapon is flown, where it is. */
  aiming?: "manual" | "semiautomatic" | "beamRiding";
  launchRangeM?: number;
  seekerRangeM?: number;
  seekerRangeRearM?: number;
  seekerRangeAllM?: number;
  allAspect?: boolean;
  /** A seeker that shrugs flares off: a rejected band, or a gate narrower than its view. */
  irccm?: boolean;
  guaranteedRangeM?: number;
  operatedDistM?: number;
  machMax?: number;
  maxSpeedMs?: number;
  loadFactorMax?: number;
  /** Guidance time for a guided weapon, self-destruct time for anything else. */
  timeLifeS?: number;
  armDistanceM?: number;
  proximityFuseM?: number;
  explosiveType?: string;
  explosiveMassKg?: number;
  tntKg?: number;
  warhead?: "multidart" | "smoke" | "tandem" | "heat" | "aphe" | "he" | "ap";
  /** A shaped charge's penetration. */
  penetrationMm?: number;
  /** A bomb blast's own armour penetration, and what it wrecks around it. */
  blastPenetrationMm?: number;
  destroyRadiusArmoredM?: number;
  destroyRadiusUnarmoredM?: number;
  nuclearYieldKt?: number;
  speedInWaterMs?: number;
  distToLiveM?: number;
  diveDepthM?: number;
  dropSpeedRange?: [number, number];
  dropHeightRange?: [number, number];
};

export type LoadoutItem = {
  bombId: string;
  count: number;
  /**
   * The bomb the sheet named, where the aircraft cannot hang it in the game
   * and `bombId` is the one it does (scripts/armament/rebind.ts) — what the
   * sheet's own figures for the plan were.
   */
  sheetBombId?: string;
  /**
   * A name the sheet's bomb chart has no row for, left for the game's files to
   * place among what the aircraft hangs (scripts/armament/rebind.ts). Only
   * between the sheet's import and the armament one; never in the site's data.
   */
  sheetName?: string;
};

export type BaseLoadout = { items: LoadoutItem[] };

/** Which match BRs a schedule applies to, from the ▲/▼ markers. */
export type BrBracket = { kind: "max" | "min"; br: number };

/** What to drop on each base, for one BR bracket. */
export type Schedule = {
  bracket: BrBracket | null;
  baseHp: BaseHp;
  bases: BaseLoadout[];
  /** 🎯 — bases this payload fully flattens. Only the sheet's own figure; null when it does not state one. */
  basesDestroyed: number | null;
  /** The source's explanation of which matches this schedule is for. */
  bracketNote: string | null;
  /**
   * The reward multiplier for bases this schedule's own payload earns — a
   * loadout's bombs can differ from one bracket to the next — by the game's
   * formula; the sheet's one figure for the loadout only where that can't be
   * had. Worked out by src/lib/dataset.ts; the import leaves it out.
   */
  rewardMultiplier?: number | null;
  /**
   * The sheet's own plan, where the aircraft cannot carry it as written and
   * the import put the nearest one it can in its place (scripts/armament, see
   * src/domain/fit.ts): for pylons, the part of it the hardpoints take exactly
   * that brings down the most bases; for fixed setups, the game's setup that
   * does. Kept so every import starts again from the sheet's.
   */
  sheetPlan?: { bases: BaseLoadout[]; basesDestroyed: number | null };
  /**
   * For an aircraft that takes whole setups only: none of them carries this
   * payload and none hangs a bomb to put in its place (scripts/armament). One
   * with pylons is held to them where the planner shows a load, since a load
   * cut down to fewer bases may fit.
   */
  noSetup?: true;
};

/**
 * One way to arm the aircraft.
 *
 * Aircraft usually have several, trading bases hit against the reward multiplier:
 * a lighter loadout earns more per base, so the source recommends taking only as
 * much as the number of bases you actually intend to bomb.
 */
export type LoadoutOption = {
  /**
   * 💡 — the sheet's reward multiplier for bases, capped at 10 for bombers and
   * 8 for fighters: one figure for the whole loadout. What the site shows is
   * each schedule's own, `Schedule.rewardMultiplier`.
   */
  rewardMultiplier: number | null;
  /** The marker the source puts on this loadout: a caveat, a warning, or a recommendation. */
  noteMarker: "?" | "!" | "star" | null;
  /**
   * What that marker says, when the import had an API key to read cell notes
   * with — empty once what it said had no bearing on the loadout (see the ETL's
   * `shownNote`), so a star shows as its heading alone.
   */
  note: string | null;
  /**
   * The note tells the reader not to take this loadout — "I wouldn't recommend
   * using this loadout", or a pointer at a different one.
   *
   * Read from the note's wording rather than its marker, which flags anything
   * worth reading twice; false whenever the import could not read notes at all.
   */
  discouraged: boolean;
  /** One entry per BR bracket this loadout is described for, lowest first. */
  schedules: Schedule[];
  /**
   * Not one of the sheet's: another of the game's fixed setups that brings
   * down as many bases as the one put in place of a plan the aircraft cannot
   * carry (scripts/armament `fitPlans`), so the planner can offer both and
   * take whichever pays more. Dropped and worked out again on every import.
   */
  gameSetup?: true;
};

export type Aircraft = {
  id: string;
  name: string;
  nation: Nation;
  rank: number;
  br: number;
  category: VehicleCategory;
  options: LoadoutOption[];
  /**
   * Present, as "game", only on an aircraft the sheet has no row for yet
   * (scripts/images/game-only.ts): its loadouts are worked out on every import
   * from what it hangs in the game (src/domain/game-plans.ts).
   */
  source?: "game";
};

/** AB, RB, SB — null where the aircraft can't be flown in that mode. */
type ModeRatings = [number | null, number | null, number | null];

/** An aircraft's battle ratings in air and ground battles, read from the game's files. */
export type BattleRatings = { air: ModeRatings; ground: ModeRatings };

export const BATTLE_MODES = ["air-ab", "air-rb", "air-sb", "ground-ab", "ground-rb", "ground-sb"] as const;
export type BattleMode = (typeof BATTLE_MODES)[number];

type AircraftRef = { id: string; name: string; nation: Nation };
type BombRef = { id: string; name: string };

/** A weapon's figure a changelog entry reports: its row's, or one off its own file (armament-stats.json). */
export type ChangedField =
  | "damageValue"
  | "tntKg"
  | "massKg"
  | "launchRangeM"
  | "seekerRangeM"
  | "machMax"
  | "maxSpeedMs"
  | "explosiveMassKg";

/**
 * What one import changed, worked out by `npm run changelog` from the data it
 * replaced — see scripts/changelog/diff.ts.
 */
export type ChangelogEntry = {
  /** The day that patch went live, YYYY-MM-DD — the import's own date where it cannot be found. */
  date: string;
  /** The War Thunder patch the data was read at, e.g. "2.59.0.32". */
  gameVersion: string | null;
  /** The highest Air RB BR of any aircraft, only where the patch moved it. */
  brCap?: { from: number; to: number };
  aircraft: {
    added: AircraftRef[];
    removed: AircraftRef[];
    br: (AircraftRef & { from: number; to: number })[];
    /** Any change to the loadouts, their schedules or their notes. */
    loadouts: AircraftRef[];
  };
  bombs: {
    added: BombRef[];
    removed: BombRef[];
    changed: (BombRef & {
      fields: { field: ChangedField; from: number | null; to: number | null }[];
    })[];
  };
};

export type Meta = {
  sourceUrl: string;
  /** The source's own commentary on a nation's bombing, keyed by nation. */
  nationNotes: Record<string, string>;
  /** Whether this import could read cell notes, which need an API key. */
  hasNotes: boolean;
  sheetVersion: string | null;
  generatedAt: string;
  aircraftCount: number;
};
