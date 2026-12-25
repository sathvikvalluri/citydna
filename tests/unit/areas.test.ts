import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { budgetInArea, evaluateAreas, TAX_RULES, UNREACHABLE, type Area } from "@/engine";
import { dataset } from "@/lib/dataset";
import { areaFileSchema } from "@/lib/areas";
import { costs, makeCity, makeOffer, profile } from "../fixtures";

const area = (over: Partial<Area> = {}): Area => ({
  id: "1", town: "Testville", inCity: true, near: null, center: [0, 0], rent: [800, 1000, 1200, 1500, 1800], rentBasis: "aaaaa",
  groceries: 2, restaurants: 5, cafes: 1, bars: 1, green: 0.1, departures: 12, ...over,
});
const one = (a: Area, limits = {}, times: number[] | null = [20], p = profile) =>
  evaluateAreas([a], times && Uint8Array.from(times), p, limits)[0]!;

describe("area limits", () => {
  it("accept a value exactly at the limit and reject one past it", () => {
    expect(one(area(), { maxRent: 1000, maxMinutes: 20, minGroceries: 2, minRestaurants: 5, minDepartures: 12, minGreen: 0.1 }).matches).toBe(true);
    for (const limits of [{ maxRent: 999 }, { maxMinutes: 19 }, { minGroceries: 3 }, { minRestaurants: 6 }, { minDepartures: 13 }, { minGreen: 0.11 }])
      expect(one(area(), limits).matches, JSON.stringify(limits)).toBe(false);
    expect(one(area({ inCity: false }), { cityOnly: true }).matches).toBe(false);
  });
  it("split rent between roommates", () => expect(one(area(), {}, [20], { ...profile, roommates: 1 }).rent).toBe(500));
  it("never treat an unknown figure as a match", () => {
    const blank = area({ rent: [null, null, null, null, null], rentBasis: "xxxxx" });
    expect(one(blank).matches).toBe(true);
    expect(one(blank, { maxRent: 9999 }).matches).toBe(false);
    expect(one(area(), { maxMinutes: 120 }, [UNREACHABLE])).toMatchObject({ minutes: null, matches: false });
  });
  it("do not count a suspiciously low rent as affordable", () => {
    expect(one(area({ rentBasis: "aLaaa".toLowerCase() }), { maxRent: 5000 }).matches).toBe(false);
  });
  it("ignore commute until a workplace is chosen", () => expect(one(area(), { maxMinutes: 5 }, null).matches).toBe(true));
  it("feed the area's rent and commute into the full budget", () => {
    const ctx = { rules: TAX_RULES[2026], costs };
    const b = budgetInArea(one(area()), "car", makeOffer(100_000), profile, makeCity(), ctx);
    expect(b.spending.rent + b.spending.utilities - 600).toBeCloseTo(12_000, 6);
    expect(b.oneWayCommuteMinutes).toBe(20);
  });
});

describe.each(dataset.cities.map((c) => c.id))("neighborhood files for %s", (id) => {
  const folder = `public/areas/${id}`;
  it("are complete and consistent", () => {
    expect(existsSync(folder)).toBe(true);
    const data = areaFileSchema.parse(JSON.parse(readFileSync(`${folder}/areas.json`, "utf8")));
    const n = data.tracts.length;
    expect(n).toBeGreaterThan(100);
    expect(new Set(data.tracts.map((t) => t.id)).size).toBe(n);
    for (const mode of ["drive", "transit"]) {
      const files = readdirSync(folder).filter((f) => f.startsWith(`${mode}-`));
      expect(files).toHaveLength(Math.ceil(n / data.chunk));
      expect(files.reduce((sum, f) => sum + statSync(`${folder}/${f}`).size, 0)).toBe(n * n);
    }
    const rented = data.tracts.filter((t) => t.rent[1] !== null).length;
    expect(rented / n).toBeGreaterThan(0.6);
    // Most of the city should be reachable from its first tract by road.
    const times = readFileSync(`${folder}/drive-0.bin`).subarray(0, n);
    expect(times.filter((m) => m !== UNREACHABLE).length / n).toBeGreaterThan(0.97);
  });
});
