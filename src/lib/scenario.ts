"use client";
import { useCallback, useEffect, useState } from "react";
import { z } from "./zod";
import { FACTOR_IDS, type FactorId, type Weights } from "@/engine";
import { cityById } from "./dataset";

const money = z.number().finite().min(0).max(5_000_000);
const rate = z.number().min(-0.2).max(1);

/** Importance of each factor, 0 (ignore) to 5. A starting point, not advice. */
const DEFAULT_WEIGHTS: Weights = {
  leftover: 5, savings: 0, housing: 3, transit: 2, commute: 2, weather: 2,
  nightlife: 1, outdoors: 2, restaurants: 2, walkability: 2, airport: 1,
};
const weight = z.number().min(0).max(5);
const weights = z.object(Object.fromEntries(FACTOR_IDS.map((id) => [id, weight])) as Record<FactorId, typeof weight>);
const people = z.number().int().min(0).max(100_000_000);
const days = z.number().int().min(0).max(365);

const preferencesSchema = z.object({
  weights,
  weather: z.enum(["mild", "no-freeze", "no-heat", "dry"]),
  /** Pay to assume in cities without an offer. */
  salaryElsewhere: money.optional(),
  limits: z.object({
    minLeftoverAnnual: money.optional(),
    maxMonthlyRent: money.optional(),
    maxCommuteMinutes: z.number().min(0).max(240).optional(),
    carFree: z.boolean().optional(),
    internationalAirport: z.boolean().optional(),
    maxHotDays: days.optional(),
    maxFreezingNights: days.optional(),
    minPopulation: people.optional(),
    maxPopulation: people.optional(),
  }),
});
/** Neighborhood search. The workplace is kept as a census tract, never an address. */
const searchSchema = z.object({
  cityId: z.string().refine((id) => cityById.has(id)),
  /** Missing means downtown. */
  workplaces: z.record(z.string(), z.string().regex(/^\d{11}$/)),
  mode: z.enum(["car", "transit"]),
  limits: z.object({
    maxRent: money.optional(),
    maxMinutes: z.number().min(0).max(240).optional(),
    minGroceries: z.number().min(0).max(1000).optional(),
    minRestaurants: z.number().min(0).max(10_000).optional(),
    minDepartures: z.number().min(0).max(10_000).optional(),
    minGreen: z.number().min(0).max(1).optional(),
    cityOnly: z.boolean().optional(),
  }),
});
export type Search = z.infer<typeof searchSchema>;
export const DEFAULT_SEARCH: Search = { cityId: "chicago", workplaces: {}, mode: "transit", limits: { maxMinutes: 35 } };

export type Preferences = z.infer<typeof preferencesSchema>;
export const DEFAULT_PREFERENCES: Preferences = { weights: DEFAULT_WEIGHTS, weather: "mild", limits: {} };

const scenarioSchema = z.object({
  profile: z.object({
    taxYear: z.union([z.literal(2026), z.literal(2027)]),
    filingStatus: z.enum(["single", "married", "head"]),
    children: z.number().int().min(0).max(6),
    bedrooms: z.number().int().min(0).max(4),
    roommates: z.number().int().min(0).max(4),
    retirementRate: rate,
    groceryPlan: z.enum(["low", "moderate", "liberal"]),
    lifestyle: z.number().min(0).max(3),
    monthlySavingsGoal: money,
    hoursPerWeek: z.number().min(1).max(100),
    weeksPerYear: z.number().min(1).max(52),
    carAnnualCost: money.optional(),
    healthPremiumAnnual: money.optional(),
  }),
  offers: z.array(z.object({
    id: z.string(),
    cityId: z.string().refine((id) => cityById.has(id)),
    salary: money,
    signingBonus: money,
    relocationAid: money,
    movingCost: money,
    employerMatchRate: rate,
    officeDaysPerWeek: z.number().min(0).max(7),
    monthlyRent: money.optional(),
    oneWayCommuteMinutes: z.number().min(0).max(240).optional(),
    travelMode: z.enum(["car", "transit"]).optional(),
  })).min(1).max(4),
  growth: z.object({ salaryGrowth: rate, rentGrowth: rate, inflation: rate, investmentReturn: rate }),
  // Missing in scenarios saved before rankings existed.
  preferences: preferencesSchema.default(DEFAULT_PREFERENCES),
  search: searchSchema.default(DEFAULT_SEARCH),
});

export type Scenario = z.infer<typeof scenarioSchema>;

export const newOffer = (id: string, cityId: string, salary: number): Scenario["offers"][number] => ({
  id, cityId, salary, signingBonus: 0, relocationAid: 0, movingCost: 0, employerMatchRate: 0, officeDaysPerWeek: 5,
});

export const EXAMPLE: Scenario = {
  profile: {
    taxYear: 2027, filingStatus: "single", children: 0, bedrooms: 1, roommates: 0, retirementRate: 0.06,
    groceryPlan: "moderate", lifestyle: 1, monthlySavingsGoal: 500, hoursPerWeek: 40, weeksPerYear: 48,
  },
  offers: [newOffer("a", "phoenix", 95_000), newOffer("b", "chicago", 115_000), newOffer("c", "new-york", 140_000)],
  growth: { salaryGrowth: 0.03, rentGrowth: 0.03, inflation: 0.025, investmentReturn: 0 },
  preferences: DEFAULT_PREFERENCES,
  search: DEFAULT_SEARCH,
};

const KEY = "citydna.scenario.v1";

/** Parse saved state, returning null if it is missing, corrupt or from an old shape. */
export function parseScenario(text: string | null): Scenario | null {
  if (!text) return null;
  try {
    const result = scenarioSchema.safeParse(JSON.parse(text));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

/** Scenario state, kept only in this browser's local storage. */
export function useScenario() {
  const [scenario, setScenario] = useState<Scenario>(EXAMPLE);
  const [isExample, setIsExample] = useState(true);

  useEffect(() => {
    // Read after mount: the page is pre-rendered without access to storage.
    let saved: Scenario | null = null;
    try { saved = parseScenario(localStorage.getItem(KEY)); } catch { /* storage blocked */ }
    if (saved) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setScenario(saved);
      setIsExample(false);
    }
  }, []);

  const update = useCallback((change: (s: Scenario) => Scenario) => {
    setScenario((current) => {
      const next = change(current);
      try { localStorage.setItem(KEY, JSON.stringify(next)); } catch { /* storage blocked */ }
      return next;
    });
    setIsExample(false);
  }, []);

  const reset = useCallback(() => {
    try { localStorage.removeItem(KEY); } catch { /* storage blocked */ }
    setScenario(EXAMPLE);
    setIsExample(true);
  }, []);

  return { scenario, update, reset, isExample };
}
