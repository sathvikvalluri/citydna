import { computeBudget, monthlyHousing, suggestedTravelMode, type Budget, type Context } from "./budget";
import type { City, Offer, Profile } from "./types";

export type FactorId =
  | "leftover" | "savings" | "housing" | "transit" | "commute" | "weather"
  | "nightlife" | "outdoors" | "restaurants" | "walkability" | "airport";

/** What "good weather" means to this person. Each maps to one measured figure. */
export type WeatherTaste = "mild" | "no-freeze" | "no-heat" | "dry";

/** One city as this person would live in it. */
export interface Candidate {
  city: City;
  offer: Offer;
  budget: Budget;
}

export type Weights = Record<FactorId, number>;
export interface Limits {
  minLeftoverAnnual?: number;
  maxMonthlyRent?: number;
  maxCommuteMinutes?: number;
  /** Only cities where living without a car is common. */
  carFree?: boolean;
  /** At least a million international passengers a year. */
  internationalAirport?: boolean;
  maxHotDays?: number;
  maxFreezingNights?: number;
  minPopulation?: number;
  maxPopulation?: number;
}

interface Factor {
  better: "higher" | "lower";
  /**
   * Smallest spread between cities worth a full 0-to-100 swing. Without it, a
   * $300 gap between ten similar cities would look as decisive as a $30,000 one.
   */
  minSpread: number;
  value: (c: Candidate, taste: WeatherTaste) => number | null;
}

export const FACTORS: Record<FactorId, Factor> = {
  leftover: { better: "higher", minSpread: 12_000, value: (c) => c.budget.leftover },
  savings: { better: "higher", minSpread: 12_000, value: (c) => c.budget.totalSavings },
  housing: {
    better: "lower", minSpread: 0.15,
    value: (c) => (c.budget.takeHome > 0 ? (c.budget.spending.rent + c.budget.spending.utilities) / c.budget.takeHome : null),
  },
  transit: { better: "higher", minSpread: 0.2, value: (c) => c.city.commute.transitShare },
  commute: { better: "lower", minSpread: 15, value: (c) => c.budget.oneWayCommuteMinutes },
  weather: { better: "higher", minSpread: 90, value: (c, taste) => weatherDays(c.city, taste) },
  nightlife: { better: "higher", minSpread: 2, value: (c) => c.city.barsPer10k },
  outdoors: { better: "higher", minSpread: 0.15, value: (c) => c.city.openLandShare },
  restaurants: { better: "higher", minSpread: 15, value: (c) => c.city.restaurantsPer10k },
  walkability: { better: "higher", minSpread: 0.1, value: (c) => c.city.walkBikeShare },
  airport: { better: "higher", minSpread: 20_000_000, value: (c) => c.city.airports.annualBoardings },
};
export const FACTOR_IDS = Object.keys(FACTORS) as FactorId[];

/** Days a year that suit the stated taste, so every taste shares one unit. */
export function weatherDays(city: City, taste: WeatherTaste): number {
  const { comfortableDays, freezingNights, hotDays, wetDays } = city.climate;
  if (taste === "mild") return comfortableDays;
  return 365 - (taste === "no-freeze" ? freezingNights : taste === "no-heat" ? hotDays : wetDays);
}

export interface FactorScore {
  id: FactorId;
  value: number | null;
  /** 0 to 1 among all candidates; for a missing value, the average of the known ones. */
  score: number;
  /** Share of total weight, 0 to 1. */
  weight: number;
}

export type LimitId = keyof Limits;

export interface Ranked extends Candidate {
  /** 0 to 100. */
  score: number;
  /** The score if every missing figure were the worst or the best seen. */
  range: [number, number];
  /** Share of the user's weight backed by data. */
  coverage: number;
  factors: FactorScore[];
  /** Limits this city breaks. Never mixed into the score. */
  broken: LimitId[];
}

/** Below this share of known weight, a score would mostly be guesswork. */
export const MIN_COVERAGE = 0.6;

function normalize(values: (number | null)[], factor: Factor): (number | null)[] {
  const known = values.filter((v) => v !== null);
  if (known.length === 0) return values.map(() => null);
  const low = Math.min(...known);
  const high = Math.max(...known);
  const spread = Math.max(high - low, factor.minSpread);
  const middle = (high + low) / 2;
  return values.map((v) => {
    if (v === null) return null;
    const position = 0.5 + (v - middle) / spread;
    return factor.better === "higher" ? position : 1 - position;
  });
}

export function brokenLimits(c: Candidate, profile: Profile, limits: Limits): LimitId[] {
  const { city, budget, offer } = c;
  const broken: Record<LimitId, boolean> = {
    minLeftoverAnnual: limits.minLeftoverAnnual !== undefined && budget.leftover < limits.minLeftoverAnnual,
    maxMonthlyRent: limits.maxMonthlyRent !== undefined && monthlyHousing(offer, profile, city) > limits.maxMonthlyRent,
    maxCommuteMinutes: limits.maxCommuteMinutes !== undefined && budget.oneWayCommuteMinutes > limits.maxCommuteMinutes,
    carFree: limits.carFree === true && suggestedTravelMode(city) !== "transit",
    // The smallest gateway in the source has under a million passengers, so an
    // unlisted airport is known to miss this limit even though its count is not.
    internationalAirport: limits.internationalAirport === true && (city.airports.internationalPassengers ?? 0) < 1_000_000,
    maxHotDays: limits.maxHotDays !== undefined && city.climate.hotDays > limits.maxHotDays,
    maxFreezingNights: limits.maxFreezingNights !== undefined && city.climate.freezingNights > limits.maxFreezingNights,
    minPopulation: limits.minPopulation !== undefined && city.population < limits.minPopulation,
    maxPopulation: limits.maxPopulation !== undefined && city.population > limits.maxPopulation,
  };
  return (Object.keys(broken) as LimitId[]).filter((id) => broken[id]);
}

/**
 * Weighted average of normalized factors.
 *
 * Scores are normalized over every candidate before limits apply, so tightening
 * a limit removes cities without reshuffling the ones that remain.
 */
export function rankCities(
  candidates: Candidate[], profile: Profile, weights: Weights, taste: WeatherTaste, limits: Limits,
): Ranked[] {
  const totalWeight = FACTOR_IDS.reduce((sum, id) => sum + Math.max(0, weights[id]), 0);
  const columns = new Map(FACTOR_IDS.map((id) => {
    const values = candidates.map((c) => FACTORS[id].value(c, taste));
    return [id, { values, scores: normalize(values, FACTORS[id]) }];
  }));

  const ranked = candidates.map((candidate, i): Ranked => {
    let score = 0;
    let low = 0;
    let high = 0;
    let coverage = 0;
    const factors = FACTOR_IDS.map((id): FactorScore => {
      const { values, scores } = columns.get(id)!;
      const weight = totalWeight === 0 ? 0 : Math.max(0, weights[id]) / totalWeight;
      const own = scores[i]!;
      const known = scores.filter((s) => s !== null);
      const filled = own ?? (known.length ? known.reduce((a, b) => a + b, 0) / known.length : 0.5);
      score += weight * filled;
      low += weight * (own ?? 0);
      high += weight * (own ?? 1);
      if (own !== null) coverage += weight;
      return { id, value: values[i]!, score: filled, weight };
    });
    return {
      ...candidate, score: score * 100, range: [low * 100, high * 100], coverage, factors,
      broken: brokenLimits(candidate, profile, limits),
    };
  });
  // Ties fall back to the id so the order never depends on input order.
  return ranked.sort((a, b) =>
    Number(a.broken.length > 0) - Number(b.broken.length > 0)
    || Number(a.coverage < MIN_COVERAGE) - Number(b.coverage < MIN_COVERAGE)
    || b.score - a.score || a.city.id.localeCompare(b.city.id));
}

/** The factors that lift a city above a neutral score, and those that hold it back. */
export function reasons(r: Ranked, count = 2): { for: FactorScore[]; against: FactorScore[] } {
  const known = r.factors.filter((f) => f.weight > 0 && f.value !== null);
  const pull = (f: FactorScore) => (f.score - 0.5) * f.weight;
  return {
    for: known.filter((f) => f.score >= 0.6).sort((a, b) => pull(b) - pull(a)).slice(0, count),
    against: known.filter((f) => f.score <= 0.4).sort((a, b) => pull(a) - pull(b)).slice(0, count),
  };
}

export function candidateFor(city: City, offer: Offer, profile: Profile, ctx: Context): Candidate {
  return { city, offer, budget: computeBudget(offer, profile, city, ctx) };
}
