import { describe, expect, it } from "vitest";
import { buildWithMissiles, missilesIn, type Armament, type SlotOption, type Store } from "../loadout";

const store = (name: string, massKg: number, extra: Partial<Store>): Store => ({
  name,
  short: name,
  massKg,
  kind: extra.missile ? "missile" : "bomb",
  bomb: null,
  holds: 1,
  iconType: null,
  damage: null,
  ...extra,
});

const bomb = (name: string): SlotOption => ({
  name,
  stores: [{ store: store(name, 900, { bomb: { id: "gbu-31", count: 1 } }), count: 1 }],
  iconType: null,
  machLimit: null,
});

const missile = (name: string, ir: boolean, rangeM: number): SlotOption => ({
  name,
  stores: [{ store: store(name, 100, { missile: { id: name.toLowerCase(), count: 1, ir, rangeM } }), count: 1 }],
  iconType: null,
  machLimit: null,
});

const AIM9 = () => missile("AIM-9X", true, 20000);
const AIM120 = () => missile("AIM-120D", false, 180000);

const armament = (hardpoints: Armament["hardpoints"], maxLoadKg: number | null = null): Armament => ({
  maxLoadKg,
  perWingKg: null,
  disbalanceKg: null,
  hardpoints,
  exclusions: [],
  dependencies: [],
});

const noVariants = () => false;
const ONE_BOMB = [{ bombId: "gbu-31", count: 1 }];

describe("buildWithMissiles", () => {
  // Wingtips for heat-seekers only, two pylons for a bomb or an AIM-120.
  const f35 = armament([
    { index: 1, options: [AIM9()] },
    { index: 2, options: [bomb("gbu31_a"), AIM120()] },
    { index: 3, options: [bomb("gbu31_b"), AIM120()] },
    { index: 4, options: [AIM9()] },
  ]);

  it("hangs the bombs and fills every pylon they leave free", () => {
    const build = buildWithMissiles(f35, ONE_BOMB, noVariants)!;
    expect(build.get(2)).toBe("gbu31_a");
    expect(missilesIn(build, f35)).toEqual([
      { id: "aim-9x", name: "AIM-9X", count: 2 },
      { id: "aim-120d", name: "AIM-120D", count: 1 },
    ]);
  });

  it("keeps a pair of heat-seekers where a shared rail could take either", () => {
    const shared = armament([
      { index: 1, options: [bomb("gbu31")] },
      { index: 2, options: [AIM120(), AIM9()] },
      { index: 3, options: [AIM120(), AIM9()] },
      { index: 4, options: [AIM120(), AIM9()] },
    ]);
    const counts = missilesIn(buildWithMissiles(shared, ONE_BOMB, noVariants)!, shared);
    expect(counts).toEqual([
      { id: "aim-9x", name: "AIM-9X", count: 2 },
      { id: "aim-120d", name: "AIM-120D", count: 1 },
    ]);
  });

  it("keeps to the load limit", () => {
    // 900 kg of bomb and room for two missiles more.
    const build = buildWithMissiles(armament(f35.hardpoints, 1100), ONE_BOMB, noVariants)!;
    expect(missilesIn(build, f35).reduce((n, m) => n + m.count, 0)).toBe(2);
  });

  it("keeps the game's exclusions", () => {
    const banned: Armament = { ...f35, exclusions: [{ slot: 2, option: "gbu31_a", otherSlot: 1, otherOption: "AIM-9X" }] };
    const build = buildWithMissiles(banned, ONE_BOMB, noVariants)!;
    // The bomb moves to pylon 3 so that both wingtips stay armed.
    expect(build.get(3)).toBe("gbu31_b");
    expect(missilesIn(build, banned).reduce((n, m) => n + m.count, 0)).toBe(3);
  });

  it("is null for an aircraft with no missiles, or bombs it cannot hang", () => {
    expect(buildWithMissiles(armament([{ index: 1, options: [bomb("gbu31")] }]), ONE_BOMB, noVariants)).toBeNull();
    expect(buildWithMissiles(f35, [{ bombId: "gbu-31", count: 3 }], noVariants)).toBeNull();
  });
});
