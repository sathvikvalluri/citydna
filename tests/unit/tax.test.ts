import { describe, expect, it } from "vitest";
import sources from "@data/sources.json";
import { computeTaxes, TAX_RULES, type FilingStatus } from "@/engine";
import { marginalRate, progressiveTax } from "@/engine/tax/brackets";
import { childCredit, stateIncomeTax } from "@/engine/tax";

const STATUSES: FilingStatus[] = ["single", "married", "head"];
const YEARS = [2026, 2027] as const;
const input = (wages: number, over = {}) => ({
  wages, retirement: 0, healthPremium: 0, filingStatus: "single" as FilingStatus, children: 0, ...over,
});

describe("progressive brackets", () => {
  it("taxes only the slice inside each bracket", () => {
    // 2026 single: 12,400 x 10% + 38,000 x 12% + 9,600 x 22%
    expect(progressiveTax(60_000, TAX_RULES[2026].federal.brackets.single)).toBeCloseTo(1240 + 4560 + 2112, 6);
  });

  for (const year of YEARS)
    for (const status of STATUSES)
      it(`is continuous and changes slope exactly at every ${year} ${status} boundary`, () => {
        const sets = [
          TAX_RULES[year].federal.brackets[status],
          TAX_RULES[year].states.NY.brackets[status],
          TAX_RULES[year].localities.nyc.brackets[status],
        ];
        for (const brackets of sets) {
          brackets.forEach(([bound, rate], i) => {
            if (i === 0) return;
            const below = brackets[i - 1]![1];
            expect(progressiveTax(bound, brackets) - progressiveTax(bound - 1, brackets)).toBeCloseTo(below, 4);
            expect(progressiveTax(bound + 1, brackets) - progressiveTax(bound, brackets)).toBeCloseTo(rate, 4);
            expect(marginalRate(bound, brackets)).toBe(below);
            expect(marginalRate(bound + 1, brackets)).toBe(rate);
          });
        }
      });

  it("handles zero income", () => {
    expect(progressiveTax(0, TAX_RULES[2026].federal.brackets.single)).toBe(0);
    expect(computeTaxes(input(0), { state: "NY", locality: "nyc" }, TAX_RULES[2026]).total).toBe(0);
  });
});

describe("child tax credits", () => {
  const { federal, states } = TAX_RULES[2026];
  it("match the federal amount and its $50 per $1,000 cut, counting part of a thousand", () => {
    const at = (agi: number, status: FilingStatus) => childCredit(2, agi, status, federal.childCredit);
    expect(at(200_000, "single")).toBe(4400);
    expect(at(200_001, "single")).toBe(4350);
    expect(at(210_000, "head")).toBe(3900);
    expect(at(400_000, "married")).toBe(4400);
    expect(at(488_000, "married")).toBe(0);
    expect(childCredit(1, 100_000, "single", TAX_RULES[2027].federal.childCredit)).toBe(2300);
  });
  it("lower federal tax by the full credit at a middle income", () => {
    const at = (children: number) => computeTaxes(input(120_000, { filingStatus: "married", children }), { state: "TX" }, TAX_RULES[2026]).federal;
    expect(at(0) - at(2)).toBeCloseTo(4400, 6);
  });
  it("pay out beyond the tax, up to the cap and 15% of earnings above $2,500", () => {
    const at = (wages: number, children = 2) => computeTaxes(input(wages, { filingStatus: "head", children }), { state: "TX" }, TAX_RULES[2026]).federal;
    expect(at(2_500)).toBeCloseTo(0, 6);
    expect(at(12_500)).toBeCloseTo(-1500, 6);
    // Tax is zero at $24,150, so 15% of $21,650 is held to 2 x $1,700.
    expect(at(24_150)).toBeCloseTo(-3247.5, 6);
    expect(at(26_150)).toBeCloseTo(-3400, 6);
  });
  it("follow New York's worksheet: $16.50 per full $1,000", () => {
    const ny = states.NY.childCredit!;
    expect(childCredit(2, 75_999, "head", ny)).toBe(1000);
    expect(childCredit(2, 110_999, "head", ny)).toBeCloseTo(1000 - 35 * 16.5, 6);
    expect(childCredit(1, 141_000, "married", ny)).toBe(0);
  });
  it("follow Arizona's printed factors", () => {
    const az = states.AZ.childCredit!;
    expect(childCredit(1, 200_500, "single", az)).toBeCloseTo(125 * 0.95, 6);
    expect(childCredit(1, 409_500, "married", az)).toBeCloseTo(125 * 0.5, 6);
    expect(childCredit(1, 219_001, "single", az)).toBeCloseTo(0, 6);
  });
  it("never pay out Arizona's credit, but do pay out Massachusetts's", () => {
    const low = input(16_000, { filingStatus: "married", children: 2 });
    expect(computeTaxes(low, { state: "AZ" }, TAX_RULES[2026]).state).toBe(0);
    expect(computeTaxes(low, { state: "MA" }, TAX_RULES[2026]).state).toBeLessThan(0);
  });
});

describe("New York State against published figures", () => {
  // Base tax printed in Tax Law section 601(a)-(c), rounded there to the dollar.
  const published: Record<number, Record<FilingStatus, [number, number][]>> = {
    2026: {
      single: [[13900, 586], [80650, 4191], [215400, 12141], [1077550, 71198], [5000000, 449714]],
      married: [[27900, 1174], [161550, 8391], [323200, 17928], [2155350, 143430], [5000000, 417939]],
      head: [[20900, 879], [107650, 5564], [269300, 15101], [1616450, 107381], [5000000, 433894]],
    },
    2027: {
      single: [[13900, 572], [80650, 4110], [215400, 11926], [1077550, 70983], [5000000, 449499]],
      married: [[27900, 1146], [161550, 8229], [323200, 17605], [2155350, 143107], [5000000, 417616]],
      head: [[20900, 859], [107650, 5457], [269300, 14833], [1616450, 107113], [5000000, 433626]],
    },
  };
  for (const year of YEARS)
    for (const status of STATUSES)
      it(`matches the ${year} ${status} rate schedule`, () => {
        for (const [income, tax] of published[year]![status])
          expect(Math.abs(progressiveTax(income, TAX_RULES[year].states.NY.brackets[status]) - tax)).toBeLessThanOrEqual(1.5);
      });

  it("matches rows of the 2026 IT-201 tax table", () => {
    // Taxable income 41,950-42,000 (the table uses the midpoint). The state
    // builds the table from whole-dollar base amounts, hence the $1 tolerance.
    const at = (s: FilingStatus) => progressiveTax(41_975, TAX_RULES[2026].states.NY.brackets[s]);
    expect(Math.abs(at("single") - 2102)).toBeLessThan(1.05);
    expect(Math.abs(at("married") - 1934)).toBeLessThan(1.05);
    expect(Math.abs(at("head") - 2017)).toBeLessThan(1.05);
  });

  // Section 601(d-5): full recapture (income far enough above each threshold)
  // equals recapture base + incremental benefit.
  const recapture: [FilingStatus, number, number][] = [
    ["married", 161_550, 333], ["married", 323_200, 333 + 807], ["married", 2_155_350, 1140 + 3071],
    ["head", 269_300, 787], ["head", 1_616_450, 787 + 2559],
    ["single", 215_400, 567], ["single", 1_077_550, 567 + 2047], ["single", 5_000_000, 2614 + 30172],
  ];
  it.each(recapture)("derives the published recapture for %s at %d", (status, taxable, expected) => {
    const r = TAX_RULES[2026].states.NY;
    const extra = stateIncomeTax(taxable + 60_000, taxable, status, r) - progressiveTax(taxable, r.brackets[status]);
    expect(Math.abs(extra - expected)).toBeLessThanOrEqual(2);
  });

  it("phases recapture in linearly from $107,650", () => {
    const r = TAX_RULES[2026].states.NY;
    const extra = (agi: number) => stateIncomeTax(agi, 100_000, "single", r) - progressiveTax(100_000, r.brackets.single);
    expect(extra(107_650)).toBe(0);
    expect(extra(132_650)).toBeCloseTo(extra(157_650) / 2, 6);
    expect(extra(200_000)).toBeCloseTo(extra(157_650), 6);
  });

  it("applies one flat rate once recapture is complete", () => {
    const r = TAX_RULES[2027].states.NY;
    expect(stateIncomeTax(180_000, 170_000, "single", r)).toBeCloseTo(170_000 * 0.058, 6);
  });
});

describe("New York City", () => {
  it("matches the published base amounts", () => {
    const b = TAX_RULES[2026].localities.nyc.brackets;
    expect(Math.round(progressiveTax(12_000, b.single))).toBe(369);
    expect(Math.round(progressiveTax(25_000, b.single))).toBe(858);
    expect(Math.round(progressiveTax(50_000, b.single))).toBe(1813);
    expect(Math.round(progressiveTax(90_000, b.married))).toBe(3264);
    expect(Math.round(progressiveTax(60_000, b.head))).toBe(2176);
  });
  it("applies only to city residents", () => {
    const rules = TAX_RULES[2026];
    expect(computeTaxes(input(140_000), { state: "NY" }, rules).local).toBe(0);
    expect(computeTaxes(input(140_000), { state: "NY", locality: "nyc" }, rules).local).toBeGreaterThan(4000);
  });
});

describe("flat-tax states", () => {
  it("Arizona: 2.5% above the standard deduction", () => {
    const t = computeTaxes(input(95_000), { state: "AZ" }, TAX_RULES[2026]);
    expect(t.state).toBeCloseTo((95_000 - 16_100) * 0.025, 6);
    expect(t.local).toBe(0);
  });
  it("Illinois: 4.95% above one exemption per person, with no standard deduction", () => {
    expect(computeTaxes(input(115_000), { state: "IL" }, TAX_RULES[2026]).state).toBeCloseTo((115_000 - 2925) * 0.0495, 6);
    const family = computeTaxes(input(115_000, { filingStatus: "married", children: 2 }), { state: "IL" }, TAX_RULES[2027]);
    expect(family.state).toBeCloseTo((115_000 - 4 * 3025) * 0.0495, 6);
  });
  it("Illinois: the exemption disappears just past the income limit", () => {
    const at = (w: number) => computeTaxes(input(w), { state: "IL" }, TAX_RULES[2026]).state;
    expect(at(250_001) - at(250_000)).toBeCloseTo((1 + 2925) * 0.0495, 4);
  });
});

describe("payroll taxes", () => {
  it("stops Social Security at the wage base", () => {
    const at = (w: number) => computeTaxes(input(w), { state: "AZ" }, TAX_RULES[2026]).socialSecurity;
    expect(at(184_500)).toBeCloseTo(11_439, 6);
    expect(at(300_000)).toBe(at(184_500));
  });
  it("adds the 0.9% Medicare surtax above the filing-status threshold", () => {
    const at = (w: number, filingStatus: FilingStatus) =>
      computeTaxes(input(w, { filingStatus }), { state: "AZ" }, TAX_RULES[2026]).medicare;
    expect(at(210_000, "single")).toBeCloseTo(210_000 * 0.0145 + 90, 6);
    expect(at(210_000, "married")).toBeCloseTo(210_000 * 0.0145, 6);
  });
  it("401(k) deferrals avoid income tax but not payroll tax; premiums avoid both", () => {
    const base = computeTaxes(input(100_000), { state: "AZ" }, TAX_RULES[2026]);
    const k401 = computeTaxes(input(100_000, { retirement: 10_000 }), { state: "AZ" }, TAX_RULES[2026]);
    const premium = computeTaxes(input(100_000, { healthPremium: 2_000 }), { state: "AZ" }, TAX_RULES[2026]);
    expect(k401.socialSecurity).toBe(base.socialSecurity);
    expect(base.federal - k401.federal).toBeCloseTo(2_200, 6);
    expect(base.socialSecurity - premium.socialSecurity).toBeCloseTo(124, 6);
  });
  it("caps New York Paid Family Leave", () => {
    const at = (w: number) => computeTaxes(input(w), { state: "NY" }, TAX_RULES[2026]).stateInsurance;
    expect(at(50_000)).toBeCloseTo(216, 6);
    expect(at(140_000)).toBe(411.91);
  });
});

describe("states added in Phase 2", () => {
  // Base amounts printed in the Franchise Tax Board's 2026 rate schedules.
  const california: Record<FilingStatus, [number, number][]> = {
    single: [[11456, 114.56], [27157, 428.58], [42861, 1056.74], [59498, 2054.96], [75197, 3310.88], [384109, 32039.7], [460927, 39951.95], [768213, 74675.27]],
    married: [[22912, 229.12], [54314, 857.16], [85722, 2113.48], [118996, 4109.92], [150394, 6621.76], [768218, 64079.39], [921854, 79903.9]],
    head: [[22927, 229.27], [54316, 857.05], [70018, 1485.13], [86654, 2483.29], [102356, 3739.45], [522385, 42802.15], [626864, 53563.49]],
  };
  it.each(STATUSES)("California matches the published %s schedule", (status) => {
    for (const [income, tax] of california[status])
      expect(Math.abs(progressiveTax(income, TAX_RULES[2026].states.CA.brackets[status]) - tax)).toBeLessThan(0.02);
  });
  it("California adds 1% above $1 million for every filing status", () => {
    // The schedule's own base at the top bracket plus 1% of the part over $1 million.
    const b = TAX_RULES[2026].states.CA.brackets;
    expect(progressiveTax(1_536_426, b.married)).toBeCloseTo(149_350.54 + 5_364.26, 1);
    expect(progressiveTax(1_044_771, b.head)).toBeCloseTo(100_786.98 + 447.71, 1);
    expect(marginalRate(1_100_000, b.single)).toBeCloseTo(0.133, 10);
  });
  it("California takes exemption credits off the tax, not the income", () => {
    const at = (children: number) => computeTaxes(input(120_000, { children }), { state: "CA" }, TAX_RULES[2026]).state;
    expect(at(0)).toBeCloseTo(3310.88 + (120_000 - 5_900 - 75_197) * 0.093 - 158, 1);
    expect(at(0) - at(1)).toBeCloseTo(491, 6);
    expect(computeTaxes(input(12_000), { state: "CA" }, TAX_RULES[2026]).state).toBe(0);
  });
  it("Massachusetts deducts payroll tax only up to $2,000, and adds its surtax", () => {
    const at = (w: number) => computeTaxes(input(w), { state: "MA" }, TAX_RULES[2026]).state;
    expect(at(100_000)).toBeCloseTo((100_000 - 4_400 - 2_000) * 0.05, 6);
    expect(at(20_000)).toBeCloseTo((20_000 - 4_400 - 1_530) * 0.05, 6);
    const taxable = 1_300_000 - 6_400;
    expect(at(1_300_000)).toBeCloseTo(taxable * 0.05 + (taxable - 1_107_750) * 0.04, 6);
  });
  it("Georgia and Indiana are flat above their deductions", () => {
    expect(computeTaxes(input(90_000), { state: "GA" }, TAX_RULES[2026]).state).toBeCloseTo(75_000 * 0.0499, 6);
    const family = { filingStatus: "married", children: 2 } as const;
    const indiana = computeTaxes(input(90_000, family), { state: "IN", locality: "marion-county" }, TAX_RULES[2027]);
    expect(indiana.state).toBeCloseTo((90_000 - 7_000) * 0.029, 6);
    expect(indiana.local).toBeCloseTo((90_000 - 7_000) * 0.0202, 6);
  });
  it("Texas and Washington tax no wages, but Washington charges for two insurance plans", () => {
    const at = (state: "TX" | "WA", w: number) => computeTaxes(input(w), { state }, TAX_RULES[2027]);
    expect(at("TX", 200_000).state + at("TX", 200_000).stateInsurance).toBe(0);
    expect(at("WA", 200_000).state).toBe(0);
    // $1,631.47 is the state's published 2027 maximum for Paid Leave.
    expect(at("WA", 300_000).stateInsurance - 300_000 * 0.0058).toBeCloseTo(1631.47, 2);
  });
  it("California disability insurance has no wage limit", () => {
    expect(computeTaxes(input(500_000), { state: "CA" }, TAX_RULES[2027]).stateInsurance).toBeCloseTo(7_000, 6);
  });
  it("cites a known source for every rule", () => {
    for (const year of YEARS) {
      const r = TAX_RULES[year];
      const plans = Object.values(r.states).flatMap((x) => x.insurance);
      for (const { sourceIds } of [...Object.values(r.states), ...Object.values(r.localities), ...plans]) {
        expect(sourceIds.length).toBeGreaterThan(0);
        for (const id of sourceIds) expect(sources, id).toHaveProperty(id);
      }
    }
  });
});
