// SYNTHETIC fixtures. Round numbers chosen to make arithmetic easy to check by
// hand. They are not real prices and are never imported by the application.
import type { City, NationalCosts, Offer, Profile } from "@/engine";

export const makeCity = (over: Partial<City> = {}): City => ({
  id: "testville", name: "Testville", state: "AZ", placeGeoid: "0", cbsa: "0", hudArea: "Synthetic",
  fairMarketRent: [900, 1000, 1200, 1600, 2000], cityMedianGrossRent: 1100, contractRentShare: 0.9,
  priceParity: { all: 100, goods: 100, services: 100 },
  commute: { meanOneWayMinutes: 30, transitShare: 0.05, driveShare: 0.8, noVehicleHouseholdShare: 0.05 },
  transitPassMonthly: 100, population: 500_000, walkBikeShare: 0.05, restaurantsPer10k: 20, barsPer10k: 2,
  climate: { comfortableDays: 200, hotDays: 30, freezingNights: 30, wetDays: 100, julyHigh: 88, januaryLow: 30, station: "Synthetic" },
  openLandShare: 0.1, airports: { codes: ["TST"], annualBoardings: 10_000_000, internationalPassengers: 2_000_000 }, ...over,
});

export const phoenixLike = makeCity({ id: "az" });
export const chicagoLike = makeCity({ id: "il", state: "IL" });
export const newYorkLike = makeCity({
  id: "ny", state: "NY", locality: "nyc", fairMarketRent: [2000, 2200, 2500, 3100, 3400],
  priceParity: { all: 112, goods: 108, services: 105 },
  commute: { meanOneWayMinutes: 40, transitShare: 0.5, driveShare: 0.25, noVehicleHouseholdShare: 0.55 },
});

export const costs: NationalCosts = {
  spendingByHouseholdSize: [1, 2, 3, 4, 5].map((n) => ({
    diningOut: 2400 * n, entertainment: 1200 * n, other: 3000 * n, phone: 600 * n, outOfPocketHealth: 1000 * n,
  })),
  carAnnualCost: 6000,
  groceryAdultMonthly: { low: 250, moderate: 300, liberal: 400 },
  groceryChildMonthly: { low: 150, moderate: 200, liberal: 250 },
  healthPremiumAnnual: { single: 1500, family: 7000 },
};

export const profile: Profile = {
  taxYear: 2026, filingStatus: "single", children: 0, bedrooms: 1, roommates: 0, retirementRate: 0.06,
  groceryPlan: "moderate", lifestyle: 1, monthlySavingsGoal: 500, hoursPerWeek: 40, weeksPerYear: 48,
};

export const makeOffer = (salary: number, over: Partial<Offer> = {}): Offer => ({
  id: "o", cityId: "testville", salary, signingBonus: 0, relocationAid: 0, movingCost: 0,
  employerMatchRate: 0, officeDaysPerWeek: 5, ...over,
});
