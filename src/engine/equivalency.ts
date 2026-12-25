import { computeBudget, type Budget, type Context } from "./budget";
import type { City, Offer, Profile } from "./types";

/** What has to stay the same between the two cities. */
export type EquivalencyMetric = "leftover" | "totalSavings";

export type SolveResult =
  | { status: "solved"; salary: number; budget: Budget; iterations: number }
  | { status: "out-of-range"; limit: number };

export const MAX_SALARY = 5_000_000;

/**
 * Whole-dollar salary at which `metric` first reaches `target`
 * (first within the search bracket; see the note on cliffs).
 *
 * Bisection rather than Newton's method: the budget is piecewise linear with a
 * kink at every bracket and small downward steps where a benefit vanishes at an
 * income limit (Illinois exemptions, New York City school tax credits), so derivatives are unreliable. Bisection only needs a bracket where
 * value(lo) < target <= value(hi), and it keeps that true at every step, so it
 * always lands on an upward crossing. Near a
 * cliff there can be more than one crossing; whichever it finds meets the target.
 */
export function solveSalary(
  target: number, metric: EquivalencyMetric, offer: Offer, profile: Profile, city: City, ctx: Context,
): SolveResult {
  const at = (salary: number) => computeBudget({ ...offer, salary }, profile, city, ctx);
  let lo = 0;
  let hi = 50_000;
  let iterations = 0;
  if (at(lo)[metric] >= target) return { status: "solved", salary: 0, budget: at(0), iterations };
  while (at(hi)[metric] < target) {
    lo = hi;
    hi *= 2;
    iterations++;
    if (lo >= MAX_SALARY) return { status: "out-of-range", limit: MAX_SALARY };
  }
  while (hi - lo > 1) {
    const mid = Math.floor((lo + hi) / 2);
    if (at(mid)[metric] >= target) hi = mid;
    else lo = mid;
    iterations++;
  }
  return { status: "solved", salary: hi, budget: at(hi), iterations };
}

/** Salary in `toOffer`'s city that preserves `fromBudget`'s metric. */
export function equivalentSalary(
  fromBudget: Budget, metric: EquivalencyMetric, toOffer: Offer, profile: Profile, toCity: City, ctx: Context,
): SolveResult {
  return solveSalary(fromBudget[metric], metric, toOffer, profile, toCity, ctx);
}

/** Salary at which modelled spending and the monthly savings goal are just covered. */
export function breakEvenSalary(offer: Offer, profile: Profile, city: City, ctx: Context): SolveResult {
  return solveSalary(profile.monthlySavingsGoal * 12, "leftover", offer, profile, city, ctx);
}
