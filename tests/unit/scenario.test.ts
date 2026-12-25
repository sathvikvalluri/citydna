import { describe, expect, it } from "vitest";
import { computeBudget, equivalentSalary } from "@/engine";
import { cityById, dataset } from "@/lib/dataset";
import { contextFor, evaluate } from "@/lib/model";
import { EXAMPLE, parseScenario } from "@/lib/scenario";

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

describe("saved scenarios", () => {
  it("round-trip", () => expect(parseScenario(JSON.stringify(EXAMPLE))).toEqual(EXAMPLE));
  it.each([null, "", "{", "[]", '{"offers":[]}', JSON.stringify({ ...EXAMPLE, offers: [{ ...EXAMPLE.offers[0], cityId: "gone" }] })])(
    "reject %s", (text) => expect(parseScenario(text)).toBeNull(),
  );
});
