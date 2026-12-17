import { describe, expect, it } from "vitest";
import { bestPack, gamePlans, packsFor, type PackWeapon } from "../game-plans";
import type { Armament, SlotOption } from "../loadout";

const WEAPONS: PackWeapon[] = [
  { bombId: "big", damage: 5, massKg: 200 },
  { bombId: "small", damage: 2, massKg: 50 },
];
const byId = new Map(WEAPONS.map((w) => [w.bombId, w]));

const option = (name: string, bombId: string, count: number, massKg: number): SlotOption => ({
  name,
  stores: [
    {
      store: { name, short: null, massKg, kind: "bomb", bomb: { id: bombId, count }, holds: count, iconType: null, damage: null },
      count: 1,
    },
  ],
  iconType: null,
  machLimit: null,
});

/** Two stations for one big bomb or one small one, a third for a pair of small ones: four small at most. */
const armament = (maxLoadKg: number | null): Armament => ({
  maxLoadKg,
  perWingKg: null,
  disbalanceKg: null,
  hardpoints: [
    { index: 1, options: [option("big", "big", 1, 200), option("small", "small", 1, 50)] },
    { index: 2, options: [option("big", "big", 1, 200), option("small", "small", 1, 50)] },
    { index: 3, options: [option("small_x2", "small", 2, 100)] },
  ],
  exclusions: [],
  dependencies: [],
});

describe("packsFor", () => {
  it("lists every pack that just brings a base down, one weapon first, then fewest rounds", () => {
    // 6 HP: 2 big (10), 3 small (6), 1 big + 1 small (7).
    expect(packsFor(WEAPONS, 6)).toEqual([
      [{ bombId: "big", count: 2 }],
      [{ bombId: "small", count: 3 }],
      [
        { bombId: "big", count: 1 },
        { bombId: "small", count: 1 },
      ],
    ]);
  });

  it("leaves out a mix with a round to spare", () => {
    // 4 HP: 1 big alone does it, so 1 big + 1 small is never offered.
    expect(packsFor(WEAPONS, 4)).toEqual([[{ bombId: "big", count: 1 }], [{ bombId: "small", count: 2 }]]);
  });
});

describe("bestPack", () => {
  const packs = packsFor(WEAPONS, 6);

  it("takes the pack that hangs the most times over, exactly", () => {
    // 2 big hangs once, 3 small once (4 small at most), 1 big + 1 small twice.
    expect(bestPack(armament(null), packs, byId)).toEqual({
      pack: [
        { bombId: "big", count: 1 },
        { bombId: "small", count: 1 },
      ],
      bases: 2,
    });
  });

  it("keeps to the load limit", () => {
    // 300 kg: two big are past it, alone or in two packs, so 3 small, once.
    expect(bestPack(armament(300), packs, byId)).toEqual({ pack: [{ bombId: "small", count: 3 }], bases: 1 });
  });

  it("between packs that reach as many bases, takes the one that leaves room for missiles", () => {
    const aim: SlotOption = {
      name: "aim120",
      stores: [
        {
          store: {
            name: "AIM-120D",
            short: "AIM-120D",
            massKg: 150,
            kind: "missile",
            bomb: null,
            holds: 1,
            iconType: null,
            damage: null,
            missile: { id: "aim-120d", count: 1, ir: false, rangeM: 180000 },
          },
          count: 1,
        },
      ],
      iconType: null,
      machLimit: null,
    };
    // 1 big comes first, but it takes the only pylon an AIM-120 hangs on; 2 small don't.
    const shared: Armament = {
      ...armament(null),
      hardpoints: [
        { index: 1, options: [option("big", "big", 1, 200), aim] },
        { index: 2, options: [option("small_x2", "small", 2, 100)] },
      ],
    };
    expect(packsFor(WEAPONS, 4)[0]).toEqual([{ bombId: "big", count: 1 }]);
    expect(bestPack(shared, packsFor(WEAPONS, 4), byId)).toEqual({ pack: [{ bombId: "small", count: 2 }], bases: 1 });
  });

  it("is null where nothing brings a base down", () => {
    expect(bestPack(armament(null), packsFor(WEAPONS, 100), byId)).toBeNull();
  });
});

describe("gamePlans", () => {
  it("gives one loadout per number of bases, most first, the same pack on every base", () => {
    const options = gamePlans(armament(null), WEAPONS, [4000], () => 6);
    const pack = [
      { bombId: "big", count: 1 },
      { bombId: "small", count: 1 },
    ];
    expect(options.map((o) => o.schedules[0].basesDestroyed)).toEqual([2, 1]);
    expect(options[0].schedules[0].bases).toEqual([{ items: pack }, { items: pack }]);
    expect(options[1].schedules[0].bases).toEqual([{ items: pack }]);
    expect(options.every((o) => o.noteMarker === null && !o.discouraged)).toBe(true);
  });

  it("gives nothing to an aircraft that cannot bring a base down", () => {
    expect(gamePlans(armament(null), WEAPONS, [4000], () => 100)).toEqual([]);
  });
});
