import { describe, expect, it } from "vitest";
import {
  breakEvenSalary, computeBudget, equivalentSalary, housingOptions, oneTimeNet, project, solveSalary,
  suggestedTravelMode, TAX_RULES, type Context, type Offer,
} from "@/engine";
import { chicagoLike, costs, makeCity, makeOffer, newYorkLike, phoenixLike, profile } from "../fixtures";

const ctx: Context = { rules: TAX_RULES[2026], costs };
const cities = [phoenixLike, chicagoLike, newYorkLike];
const flat = { salaryGrowth: 0, rentGrowth: 0, inflation: 0, investmentReturn: 0 };

describe("budget", () => {
  it.each(cities)("accounts for every dollar of gross pay in $id", (city) => {
    const b = computeBudget(makeOffer(120_000), profile, city, ctx);
    expect(b.taxes.total + b.retirement + b.healthPremium + b.totalSpending + b.leftover).toBeCloseTo(120_000, 6);
  });

  it("matches a budget worked out by hand", () => {
    const b = computeBudget(makeOffer(95_000), profile, phoenixLike, ctx);
    // 401(k) 5,700; premium 1,500; payroll wages 93,500; AGI 87,800; taxable 71,700
    const federal = 1240 + 4560 + (71_700 - 50_400) * 0.22;
    const payroll = 93_500 * 0.0765;
    const state = 71_700 * 0.025;
    expect(b.takeHome).toBeCloseTo(95_000 - 5700 - 1500 - federal - payroll - state, 6);
    // rent 12,000 + phone 600 + food 300*12*1.2 + car 6,000 + health 1,000 + lifestyle 6,600
    expect(b.totalSpending).toBeCloseTo(12_000 + 600 + 4320 + 6000 + 1000 + 6600, 6);
  });

  it("caps 401(k) deferrals at the legal limit", () => {
    expect(computeBudget(makeOffer(400_000), { ...profile, retirementRate: 0.2 }, phoenixLike, ctx).retirement).toBe(24_500);
  });

  it("splits rent between roommates but lets a typed rent win", () => {
    const shared = { ...profile, bedrooms: 2, roommates: 1 };
    expect(computeBudget(makeOffer(95_000), shared, phoenixLike, ctx).spending.rent).toBeCloseTo(600 * 12 * 0.9, 6);
    expect(computeBudget(makeOffer(95_000, { monthlyRent: 800 }), shared, phoenixLike, ctx).spending.rent).toBeCloseTo(800 * 12 * 0.9, 6);
  });

  it("suggests car-free living only where residents already do it", () => {
    expect(suggestedTravelMode(phoenixLike)).toBe("car");
    expect(suggestedTravelMode(newYorkLike)).toBe("transit");
  });

  it("counts commuting time in the hourly figure", () => {
    const b = computeBudget(makeOffer(96_000), profile, phoenixLike, ctx);
    expect(b.commuteHoursPerYear).toBe(240); // 1 h/day x 5 x 48
    expect(b.grossHourly).toBe(50);
    expect(b.takeHomeHourlyWithCommute).toBeCloseTo(b.takeHome / 2160, 6);
    expect(computeBudget(makeOffer(96_000, { officeDaysPerWeek: 0 }), profile, phoenixLike, ctx).commuteHoursPerYear).toBe(0);
  });

  it("reports a shortfall as negative instead of clamping it", () => {
    expect(computeBudget(makeOffer(30_000), profile, newYorkLike, ctx).leftover).toBeLessThan(0);
  });
});

describe("salary equivalency", () => {
  it("returns the same salary for the same city", () => {
    const from = computeBudget(makeOffer(95_000), profile, phoenixLike, ctx);
    const r = equivalentSalary(from, "leftover", makeOffer(1), profile, phoenixLike, ctx);
    expect(r).toMatchObject({ status: "solved", salary: 95_000 });
  });

  it.each(["leftover", "totalSavings"] as const)("is the lowest dollar that preserves %s", (metric) => {
    for (const a of cities) for (const b of cities) for (const salary of [55_000, 95_000, 140_000, 210_000]) {
      const from = computeBudget(makeOffer(salary), profile, a, ctx);
      const r = equivalentSalary(from, metric, makeOffer(0), profile, b, ctx);
      if (r.status !== "solved") throw new Error("expected a solution");
      expect(r.budget[metric]).toBeGreaterThanOrEqual(from[metric]);
      const below = computeBudget(makeOffer(r.salary - 1), profile, b, ctx)[metric];
      expect(below).toBeLessThan(from[metric]);
    }
  });

  it("round-trips to within two dollars", () => {
    const from = computeBudget(makeOffer(95_000), profile, phoenixLike, ctx);
    const there = equivalentSalary(from, "leftover", makeOffer(0), profile, newYorkLike, ctx);
    if (there.status !== "solved") throw new Error();
    const back = equivalentSalary(there.budget, "leftover", makeOffer(0), profile, phoenixLike, ctx);
    if (back.status !== "solved") throw new Error();
    expect(Math.abs(back.salary - 95_000)).toBeLessThanOrEqual(2);
  });

  it("reaches targets around the Illinois exemption cliff", () => {
    for (let salary = 255_000; salary <= 285_000; salary += 500) {
      const target = computeBudget(makeOffer(salary), profile, chicagoLike, ctx).leftover;
      const r = solveSalary(target, "leftover", makeOffer(0), profile, chicagoLike, ctx);
      if (r.status !== "solved") throw new Error();
      expect(r.budget.leftover).toBeGreaterThanOrEqual(target);
      expect(Math.abs(r.salary - salary)).toBeLessThan(400);
    }
  });

  it("says so when no salary can reach the target", () => {
    expect(solveSalary(1e9, "leftover", makeOffer(0), profile, phoenixLike, ctx).status).toBe("out-of-range");
  });

  it("break-even covers spending and the savings goal", () => {
    const r = breakEvenSalary(makeOffer(0), profile, chicagoLike, ctx);
    if (r.status !== "solved") throw new Error();
    expect(r.budget.leftover).toBeGreaterThanOrEqual(6000);
    expect(r.budget.leftover).toBeLessThan(6001);
  });
});

describe("more pay leaves more money, except at known cliffs", () => {
  // Some benefits vanish outright at an income limit instead of phasing out:
  // Illinois exemptions ($250k/$500k of AGI) and two New York City credits
  // ($250k of AGI, $500k of taxable income). New York State recapture also jumps
  // at each bracket start, because section 601(d-5) restarts the phase-in from AGI
  // while the bracket is chosen by taxable income. Any other drop is a bug.
  const cliffs: Record<string, number> = { az: 0, il: 1, ny: 3 };
  for (const city of cities)
    for (const filingStatus of ["single", "married", "head"] as const)
      it(`${city.id} ${filingStatus}`, () => {
        const at = (s: number) => computeBudget(makeOffer(s), { ...profile, filingStatus }, city, ctx).leftover;
        const drops: number[] = [];
        for (let s = 20_000; s < 600_000; s += 250) if (at(s + 250) <= at(s)) drops.push(at(s) - at(s + 250));
        expect(drops.length).toBeLessThanOrEqual(cliffs[city.id]!);
        for (const d of drops) expect(d).toBeLessThan(1_200);
      });
});

describe("projection", () => {
  const offer: Offer = makeOffer(95_000, { employerMatchRate: 0.04 });
  it("is a straight line when nothing grows", () => {
    const b = computeBudget(offer, profile, phoenixLike, ctx);
    const p = project(offer, profile, phoenixLike, ctx, flat, 10);
    expect(p).toHaveLength(10);
    expect(p[0]!.cumulative).toBeCloseTo(b.totalSavings, 6);
    expect(p[9]!.cumulative).toBeCloseTo(b.totalSavings * 10, 4);
  });
  it("keeps real savings flat when pay, rent and prices rise together", () => {
    const p = project(offer, profile, phoenixLike, ctx, { ...flat, salaryGrowth: 0.03, rentGrowth: 0.03, inflation: 0.03 }, 10);
    expect(p[9]!.savedThisYear / 1.03 ** 9).toBeCloseTo(p[0]!.savedThisYear, 4);
  });
  it("falls when only rent grows", () => {
    const p = project(offer, profile, phoenixLike, ctx, { ...flat, rentGrowth: 0.05 }, 5);
    expect(p[4]!.savedThisYear).toBeLessThan(p[0]!.savedThisYear);
  });
  it("taxes one-time pay and subtracts moving costs", () => {
    const net = oneTimeNet({ ...offer, signingBonus: 10_000, movingCost: 3_000 }, profile, phoenixLike, ctx);
    // 22% federal + 7.65% payroll + 2.5% state
    expect(net).toBeCloseTo(10_000 * (1 - 0.22 - 0.0765 - 0.025) - 3_000, 4);
  });
});

describe("housing options", () => {
  it("labels each size against the 30% line and the savings goal", () => {
    const city = makeCity({ fairMarketRent: [1000, 1500, 2600, 3500, 9000] });
    const verdicts = housingOptions(makeOffer(95_000), profile, city, ctx).map((o) => o.verdict);
    expect(verdicts[0]).toBe("comfortable");
    expect(verdicts[2]).toBe("stretch");
    expect(verdicts[4]).toBe("out-of-reach");
  });
});
