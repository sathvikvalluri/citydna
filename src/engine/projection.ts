import { computeBudget, computeSpending, type Context } from "./budget";
import type { City, Offer, Profile } from "./types";

export interface GrowthAssumptions {
  salaryGrowth: number;
  rentGrowth: number;
  inflation: number;
  investmentReturn: number;
}

export interface ProjectionYear {
  year: number;
  salary: number;
  leftover: number;
  savedThisYear: number;
  /** Running total in future dollars. */
  cumulative: number;
  /** Running total in today's dollars. */
  cumulativeReal: number;
}

/** After-tax value of one-time pay. Bonuses and relocation aid are both taxable wages. */
export function oneTimeNet(offer: Offer, profile: Profile, city: City, ctx: Context): number {
  const extra = offer.signingBonus + offer.relocationAid;
  const before = computeBudget(offer, profile, city, ctx);
  // A one-time payment should not raise the 401(k) deferral, so hold it fixed.
  const after = computeBudget(
    { ...offer, salary: offer.salary + extra },
    { ...profile, retirementRate: offer.salary + extra > 0 ? before.retirement / (offer.salary + extra) : 0 },
    city, ctx,
  );
  return after.takeHome - before.takeHome - offer.movingCost;
}

/**
 * Tax brackets are assumed to rise with inflation: each year's salary is deflated
 * to today's dollars, taxed under today's rules, and inflated back. Without that,
 * bracket creep would overstate tax by a growing amount every year.
 */
export function project(
  offer: Offer, profile: Profile, city: City, ctx: Context, growth: GrowthAssumptions, years: number,
): ProjectionYear[] {
  const out: ProjectionYear[] = [];
  let cumulative = oneTimeNet(offer, profile, city, ctx);
  const today = computeSpending(offer, profile, city, ctx.costs);
  for (let year = 1; year <= years; year++) {
    const n = year - 1;
    const prices = (1 + growth.inflation) ** n;
    const salary = offer.salary * (1 + growth.salaryGrowth) ** n;
    const b = computeBudget({ ...offer, salary: salary / prices }, profile, city, ctx);
    const extraRent = today.rent * ((1 + growth.rentGrowth) ** n - prices);
    const leftover = b.leftover * prices - extraRent;
    const savedThisYear = leftover + (b.retirement + b.employerMatch) * prices;
    cumulative = (year === 1 ? cumulative : cumulative * (1 + growth.investmentReturn)) + savedThisYear;
    out.push({ year, salary, leftover, savedThisYear, cumulative, cumulativeReal: cumulative / prices });
  }
  return out;
}
