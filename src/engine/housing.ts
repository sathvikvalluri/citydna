import { computeBudget, monthlyHousing, type Context } from "./budget";
import type { City, Offer, Profile } from "./types";

export type HousingVerdict = "comfortable" | "stretch" | "out-of-reach";

export interface HousingOption {
  bedrooms: number;
  monthly: number;
  shareOfGross: number;
  monthlyLeftover: number;
  verdict: HousingVerdict;
}

/**
 * Comfortable: at most 30% of gross pay (HUD's cost-burden line) and the savings
 * goal is met. Stretch: the goal is met but rent passes 30%. Out of reach: the
 * budget misses the savings goal.
 */
export function housingOptions(offer: Offer, profile: Profile, city: City, ctx: Context): HousingOption[] {
  return city.fairMarketRent.map((_, bedrooms) => {
    const monthly = monthlyHousing({ ...offer, monthlyRent: undefined }, profile, city, bedrooms);
    const { leftover } = computeBudget({ ...offer, monthlyRent: monthly }, profile, city, ctx);
    const shareOfGross = offer.salary > 0 ? (monthly * 12) / offer.salary : Infinity;
    const meetsGoal = leftover >= profile.monthlySavingsGoal * 12;
    const verdict = !meetsGoal ? "out-of-reach" : shareOfGross <= 0.3 ? "comfortable" : "stretch";
    return { bedrooms, monthly, shareOfGross, monthlyLeftover: leftover / 12, verdict };
  });
}
