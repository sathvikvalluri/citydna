import { describe, expect, it } from "vitest";
import { computeBudget, equivalentSalary, FACTOR_IDS, type FactorId, type Weights } from "@/engine";
import { cityById, dataset, usMap } from "@/lib/dataset";
import { contextFor, evaluate, rankAll } from "@/lib/model";
import { EXAMPLE, newOffer, parseScenario, type Scenario } from "@/lib/scenario";

// Reference figures were computed by a separate script from the printed 2027
// tax tables (base amount + rate over the threshold), sharing no code with the
// engine. Whole-dollar rounding inside those tables explains the $3 tolerance.
// A data refresh changes the spending column; recompute it when that happens.
const REFERENCE = {
  // federal, payroll, state, city, take-home, spending, left over
  phoenix: [10168, 7140, 1776, 0, 68545, 40914, 27631],
  chicago: [14304, 8670, 5118, 0, 78336, 39820, 38516],
  "new-york": [19558, 10582, 6757, 4266, 88313, 52961, 35351],
} as const;

describe("the three-offer scenario on real data", () => {
  const items = evaluate(EXAMPLE);
  it.each(Object.keys(REFERENCE) as (keyof typeof REFERENCE)[])("%s matches the reference calculation", (id) => {
    const { budget: b } = items.find((i) => i.city.id === id)!;
    const actual = [b.taxes.federal, b.taxes.socialSecurity + b.taxes.medicare, b.taxes.state, b.taxes.local, b.takeHome, b.totalSpending, b.leftover];
    actual.forEach((v, i) => expect(Math.abs(v - REFERENCE[id][i]!), `column ${i}: ${v}`).toBeLessThanOrEqual(3));
  });

  // $120,000 in each city added in Phase 2: federal, payroll, state, local,
  // state insurance, take-home, spending, left over. Same separate script.
  const AT_120K = {
    atlanta: [15338, 9052, 4797, 0, 0, 81941, 42441, 39501],
    austin: [15338, 9052, 0, 0, 0, 86738, 40290, 46448],
    boston: [15338, 9052, 5236, 0, 552, 80950, 48669, 32281],
    dallas: [15338, 9052, 0, 0, 0, 86738, 41993, 44745],
    indianapolis: [15338, 9052, 3194, 2225, 0, 81320, 38478, 42842],
    "san-francisco": [15338, 9052, 5946, 0, 1680, 79112, 55042, 24071],
    seattle: [15338, 9052, 0, 0, 1714, 85024, 51243, 33781],
  };
  it.each(Object.entries(AT_120K))("%s matches the reference calculation at $120,000", (id, expected) => {
    const b = computeBudget(newOffer("x", id, 120_000), EXAMPLE.profile, cityById.get(id)!, contextFor(EXAMPLE));
    const t = b.taxes;
    const actual = [t.federal, t.socialSecurity + t.medicare, t.state, t.local, t.stateInsurance, b.takeHome, b.totalSpending, b.leftover];
    actual.forEach((v, i) => expect(Math.abs(v - expected[i]!), `column ${i}: ${v}`).toBeLessThanOrEqual(3));
  });

  it("covers all ten launch cities and draws each on the map", () => {
    expect(dataset.cities).toHaveLength(10);
    for (const { id } of dataset.cities) {
      const [x, y] = usMap.cities[id]!;
      expect(x > 0 && x < usMap.width && y > 0 && y < usMap.height).toBe(true);
    }
    expect(usMap.cities["seattle"]![1]).toBeLessThan(usMap.cities["austin"]![1]);
    expect(usMap.cities["san-francisco"]![0]).toBeLessThan(usMap.cities["boston"]![0]);
  });

  it("uses real data", () => expect(dataset.synthetic).toBe(false));

  it("finds matching salaries on real data", () => {
    const [phoenix] = items;
    const ny = items[2]!;
    const r = equivalentSalary(phoenix!.budget, "leftover", ny.offer, EXAMPLE.profile, ny.city, contextFor(EXAMPLE));
    if (r.status !== "solved") throw new Error();
    const check = computeBudget({ ...ny.offer, salary: r.salary }, EXAMPLE.profile, cityById.get("new-york")!, contextFor(EXAMPLE));
    expect(Math.abs(check.leftover - phoenix!.budget.leftover)).toBeLessThan(1);
  });
});

describe("ranking real cities", () => {
  const order = (s: Scenario) => rankAll(s).map((r) => r.city.id);
  const weigh = (id: FactorId): Scenario => ({
    ...EXAMPLE,
    preferences: { ...EXAMPLE.preferences, weights: { ...(Object.fromEntries(FACTOR_IDS.map((f) => [f, 0])) as Weights), [id]: 5 } },
  });
  it("puts the leader on a single factor first", () => {
    expect(order(weigh("transit"))[0]).toBe("new-york");
    expect(order(weigh("restaurants"))[0]).toBe("san-francisco");
    expect(order(weigh("commute"))[0]).toBe("austin");
  });
  it("one slider notch only changes the leader when the top two were nearly tied", () => {
    const { weights } = EXAMPLE.preferences;
    const before = rankAll(EXAMPLE);
    for (const id of FACTOR_IDS)
      for (const step of [-1, 1]) {
        const w = Math.min(5, Math.max(0, weights[id] + step));
        const [leader] = order({ ...EXAMPLE, preferences: { ...EXAMPLE.preferences, weights: { ...weights, [id]: w } } });
        const was = before.find((r) => r.city.id === leader)!;
        expect(before[0]!.score - was.score, `${id} ${step}`).toBeLessThan(5);
      }
  });
  it("uses the offer where there is one and the assumed salary elsewhere", () => {
    const pay = Object.fromEntries(rankAll(EXAMPLE).map((r) => [r.city.id, r.offer.salary]));
    expect(pay).toMatchObject({ phoenix: 95_000, chicago: 115_000, "new-york": 140_000, seattle: 115_000 });
  });
});

describe("saved scenarios", () => {
  it("from before rankings keep their offers and get default preferences", () => {
    const old = { ...EXAMPLE, preferences: undefined };
    expect(parseScenario(JSON.stringify(old))).toEqual(EXAMPLE);
  });
  it("round-trip", () => expect(parseScenario(JSON.stringify(EXAMPLE))).toEqual(EXAMPLE));
  it.each([null, "", "{", "[]", '{"offers":[]}', JSON.stringify({ ...EXAMPLE, offers: [{ ...EXAMPLE.offers[0], cityId: "gone" }] })])(
    "reject %s", (text) => expect(parseScenario(text)).toBeNull(),
  );
});
