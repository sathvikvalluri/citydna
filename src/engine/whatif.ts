import { computeBudget, monthlyHousing, suggestedTravelMode, type Budget, type Context } from "./budget";
import type { City, Offer, Profile } from "./types";

/** Changes to try. Anything left undefined stays as it is today. */
export interface Changes {
  addRoommates?: number;
  /** New one-way commute, and what the shorter trip adds to rent. */
  moveCloser?: { minutes: number; rentIncrease: number };
  remote?: boolean;
  sellCar?: boolean;
  raise?: number;
  /** New 401(k) contribution as a share of pay. */
  retirementRate?: number;
  /** New monthly rent, the user's own share. */
  rentBudget?: number;
  cityId?: string;
}
export type ChangeId = keyof Changes;

export interface Situation {
  offer: Offer;
  profile: Profile;
  city: City;
}

/**
 * Apply changes in a fixed order, so the result does not depend on the order
 * they were switched on: city first (it resets city-specific edits), then the
 * things that set rent, then the things that adjust it.
 */
export function applyChanges(now: Situation, changes: Changes, cities: ReadonlyMap<string, City>): Situation {
  let { city } = now;
  const offer = { ...now.offer };
  const profile = { ...now.profile };

  if (changes.cityId !== undefined && changes.cityId !== city.id) {
    city = cities.get(changes.cityId) ?? city;
    offer.cityId = city.id;
    // These described the old city.
    offer.monthlyRent = undefined;
    offer.oneWayCommuteMinutes = undefined;
    offer.travelMode = undefined;
  }
  if (changes.addRoommates) {
    const before = 1 + profile.roommates;
    profile.roommates += changes.addRoommates;
    // A typed-in rent is already a share, so split it the same way.
    if (offer.monthlyRent !== undefined) offer.monthlyRent *= before / (1 + profile.roommates);
  }
  if (changes.rentBudget !== undefined) offer.monthlyRent = changes.rentBudget;
  if (changes.moveCloser) {
    offer.oneWayCommuteMinutes = changes.moveCloser.minutes;
    offer.monthlyRent = monthlyHousing(offer, profile, city) * (1 + changes.moveCloser.rentIncrease);
  }
  if (changes.remote) offer.officeDaysPerWeek = 0;
  if (changes.sellCar) offer.travelMode = "transit";
  if (changes.raise) offer.salary *= 1 + changes.raise;
  if (changes.retirementRate !== undefined) profile.retirementRate = changes.retirementRate;
  return { offer, profile, city };
}

const budgetOf = (s: Situation, ctx: Context): Budget => computeBudget(s.offer, s.profile, s.city, ctx);

export interface Outcome {
  situation: Situation;
  budget: Budget;
}

export interface WhatIf {
  before: Outcome;
  after: Outcome;
  /** Yearly change in cash left over from each change on its own. */
  alone: { id: ChangeId; leftover: number; savings: number }[];
  /** What the changes add up to beyond the sum of each alone (they interact). */
  interaction: number;
}

export function whatIf(now: Situation, changes: Changes, cities: ReadonlyMap<string, City>, ctx: Context): WhatIf {
  const outcome = (situation: Situation): Outcome => ({ situation, budget: budgetOf(situation, ctx) });
  const before = outcome(now);
  const after = outcome(applyChanges(now, changes, cities));
  const alone = (Object.keys(changes) as ChangeId[])
    .filter((id) => changes[id] !== undefined && changes[id] !== false)
    .map((id) => {
      const { budget } = outcome(applyChanges(now, { [id]: changes[id] }, cities));
      return {
        id, leftover: budget.leftover - before.budget.leftover,
        savings: budget.totalSavings - before.budget.totalSavings,
      };
    });
  const sum = alone.reduce((total, a) => total + a.leftover, 0);
  return { before, after, alone, interaction: after.budget.leftover - before.budget.leftover - sum };
}

/** True when the plan already has no car, so selling one changes nothing. */
export const isCarFree = ({ offer, city }: Situation) => (offer.travelMode ?? suggestedTravelMode(city)) === "transit";
