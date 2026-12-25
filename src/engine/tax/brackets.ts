import type { Bracket } from "../types";

/** Tax on `income` where each rate applies only to the slice inside its bracket. */
export function progressiveTax(income: number, brackets: readonly Bracket[]): number {
  let tax = 0;
  for (let i = 0; i < brackets.length; i++) {
    const [lower, rate] = brackets[i]!;
    if (income <= lower) break;
    const upper = brackets[i + 1]?.[0] ?? Infinity;
    tax += (Math.min(income, upper) - lower) * rate;
  }
  return tax;
}

export function marginalRate(income: number, brackets: readonly Bracket[]): number {
  let rate = 0;
  for (const [lower, r] of brackets) if (income > lower) rate = r;
  return rate;
}
