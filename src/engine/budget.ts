import { computeTaxes, type TaxResult } from "./tax";
import type { TaxRules } from "./tax/rules";
import type { City, NationalCosts, Offer, Profile, TravelMode } from "./types";

/** Everything the model needs besides the user's own inputs. */
export interface Context {
  rules: TaxRules;
  costs: NationalCosts;
}

export interface Spending {
  rent: number;
  utilities: number;
  groceries: number;
  transport: number;
  health: number;
  dining: number;
  entertainment: number;
  other: number;
}

/** All amounts are annual dollars unless the name says otherwise. */
export interface Budget {
  gross: number;
  retirement: number;
  employerMatch: number;
  healthPremium: number;
  taxes: TaxResult;
  takeHome: number;
  spending: Spending;
  totalSpending: number;
  /** Take-home pay minus all modelled spending. Negative means a shortfall. */
  leftover: number;
  /** Leftover cash plus the employee's and employer's retirement contributions. */
  totalSavings: number;
  /** Take-home pay in US-average prices. */
  purchasingPower: number;
  travelMode: TravelMode;
  oneWayCommuteMinutes: number;
  commuteHoursPerYear: number;
  grossHourly: number;
  /** Take-home pay per hour of work and commuting combined. */
  takeHomeHourlyWithCommute: number;
}

/**
 * Suggest going car-free only where plenty of residents already do: at least a
 * fifth of workers commute by transit, or a quarter of households have no car.
 * It is a default the user can flip, not a claim about their own trip.
 */
export function suggestedTravelMode(city: City): TravelMode {
  const { transitShare, noVehicleHouseholdShare } = city.commute;
  return transitShare >= 0.2 || noVehicleHouseholdShare >= 0.25 ? "transit" : "car";
}

export function householdSize(profile: Profile): number {
  return (profile.filingStatus === "married" ? 2 : 1) + profile.children;
}

/** USDA publishes per-person costs for a family of four, plus these adjustments. */
const GROCERY_SIZE_ADJUSTMENT = [1.2, 1.1, 1.05, 1, 0.95, 0.95, 0.9];

function groceriesAnnual(profile: Profile, costs: NationalCosts): number {
  const size = householdSize(profile);
  const adults = size - profile.children;
  const monthly =
    adults * costs.groceryAdultMonthly[profile.groceryPlan] +
    profile.children * costs.groceryChildMonthly[profile.groceryPlan];
  return monthly * 12 * (GROCERY_SIZE_ADJUSTMENT[Math.min(size, 7) - 1] ?? 1);
}

/** The user's share of the monthly gross rent (rent plus basic utilities). */
export function monthlyHousing(offer: Offer, profile: Profile, city: City, bedrooms = profile.bedrooms): number {
  if (offer.monthlyRent !== undefined) return offer.monthlyRent;
  return city.fairMarketRent[bedrooms]! / (1 + profile.roommates);
}

export function computeSpending(offer: Offer, profile: Profile, city: City, costs: NationalCosts): Spending {
  const size = householdSize(profile);
  const base = costs.spendingByHouseholdSize[Math.min(size, costs.spendingByHouseholdSize.length) - 1]!;
  const adults = size - profile.children;
  const goods = city.priceParity.goods / 100;
  const services = city.priceParity.services / 100;
  const housing = monthlyHousing(offer, profile, city) * 12;
  const mode = offer.travelMode ?? suggestedTravelMode(city);
  return {
    rent: housing * city.contractRentShare,
    utilities: housing * (1 - city.contractRentShare) + base.phone * services,
    groceries: groceriesAnnual(profile, costs) * goods,
    transport:
      mode === "car"
        ? (profile.carAnnualCost ?? costs.carAnnualCost) * goods
        : city.transitPassMonthly * 12 * adults,
    health: base.outOfPocketHealth * services,
    dining: base.diningOut * services * profile.lifestyle,
    entertainment: base.entertainment * services * profile.lifestyle,
    other: base.other * goods * profile.lifestyle,
  };
}

export function computeBudget(offer: Offer, profile: Profile, city: City, ctx: Context): Budget {
  const gross = offer.salary;
  const retirement = Math.min(gross * profile.retirementRate, ctx.rules.retirement.employeeDeferralLimit);
  const employerMatch = gross * offer.employerMatchRate;
  const premium = ctx.costs.healthPremiumAnnual[householdSize(profile) > 1 ? "family" : "single"];
  const healthPremium = Math.min(gross, profile.healthPremiumAnnual ?? premium);
  const taxes = computeTaxes(
    { wages: gross, retirement, healthPremium, filingStatus: profile.filingStatus, children: profile.children },
    city,
    ctx.rules,
  );
  const takeHome = gross - retirement - healthPremium - taxes.total;
  const spending = computeSpending(offer, profile, city, ctx.costs);
  const totalSpending = Object.values(spending).reduce((sum, v) => sum + v, 0);
  const leftover = takeHome - totalSpending;

  const oneWayCommuteMinutes = offer.oneWayCommuteMinutes ?? city.commute.meanOneWayMinutes;
  const commuteHoursPerYear =
    (oneWayCommuteMinutes * 2 * offer.officeDaysPerWeek * profile.weeksPerYear) / 60;
  const workHours = profile.hoursPerWeek * profile.weeksPerYear;

  return {
    gross, retirement, employerMatch, healthPremium, taxes, takeHome, spending, totalSpending, leftover,
    totalSavings: leftover + retirement + employerMatch,
    purchasingPower: takeHome / (city.priceParity.all / 100),
    travelMode: offer.travelMode ?? suggestedTravelMode(city),
    oneWayCommuteMinutes, commuteHoursPerYear,
    grossHourly: gross / workHours,
    takeHomeHourlyWithCommute: takeHome / (workHours + commuteHoursPerYear),
  };
}
