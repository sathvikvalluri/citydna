export type FilingStatus = "single" | "married" | "head";
export type ByStatus<T> = Record<FilingStatus, T>;
/** [lower bound of the bracket, marginal rate]; ascending, first bound is 0. */
export type Bracket = readonly [number, number];

/** The geography a number actually describes. Shown next to it in the UI. */
export type GeoLevel = "national" | "state" | "metro" | "county" | "city" | "station";

export type StateCode = "AZ" | "CA" | "GA" | "IL" | "IN" | "MA" | "NY" | "TX" | "WA";
export type LocalityId = "nyc" | "marion-county";

export interface City {
  id: string;
  name: string;
  state: StateCode;
  /** Set where residents also pay a city or county income tax. */
  locality?: LocalityId;
  placeGeoid: string;
  cbsa: string;
  hudArea: string;
  /** HUD Fair Market Rent for 0-4 bedrooms, monthly, including basic utilities. */
  fairMarketRent: number[];
  /** Census median gross rent for the city proper: a cross-check, not a model input. */
  cityMedianGrossRent: number;
  /** Share of gross rent that is contract rent; the rest is utilities. */
  contractRentShare: number;
  /** BEA regional price parities, US = 100. */
  priceParity: { all: number; goods: number; services: number };
  commute: {
    meanOneWayMinutes: number;
    transitShare: number;
    driveShare: number;
    noVehicleHouseholdShare: number;
  };
  transitPassMonthly: number;
  population: number;
  /** Share of workers who walk or bike to work (city). */
  walkBikeShare: number;
  /** Businesses per 10,000 residents of the central county. */
  restaurantsPer10k: number;
  barsPer10k: number;
  climate: {
    /** Days a year whose normal high is 60 to 85 F. */
    comfortableDays: number;
    /** Days at or above 90 F. */
    hotDays: number;
    /** Nights at or below 32 F. */
    freezingNights: number;
    /** Days with at least 0.01 inch of rain or melted snow. */
    wetDays: number;
    julyHigh: number;
    januaryLow: number;
    station: string;
  };
  /** Share of land within 30 miles of city hall that is park or protected. */
  openLandShare: number;
  airports: {
    codes: string[];
    annualBoardings: number;
    /** null: no metro airport is among the 40 busiest US gateways, so the count is not published. */
    internationalPassengers: number | null;
  };
}

/** US-average annual spending for a household of a given size (BLS). */
export interface SpendingBaseline {
  diningOut: number;
  entertainment: number;
  other: number;
  phone: number;
  outOfPocketHealth: number;
}

export type GroceryPlan = "low" | "moderate" | "liberal";

export interface NationalCosts {
  spendingByHouseholdSize: SpendingBaseline[];
  carAnnualCost: number;
  groceryAdultMonthly: Record<GroceryPlan, number>;
  groceryChildMonthly: Record<GroceryPlan, number>;
  healthPremiumAnnual: { single: number; family: number };
}

export interface Profile {
  taxYear: 2026 | 2027;
  filingStatus: FilingStatus;
  children: number;
  bedrooms: number;
  roommates: number;
  retirementRate: number;
  groceryPlan: GroceryPlan;
  /** Multiplier on dining, entertainment and other spending; 1 = US average. */
  lifestyle: number;
  monthlySavingsGoal: number;
  hoursPerWeek: number;
  weeksPerYear: number;
  /** Edited US-average assumptions; undefined means "use the sourced default". */
  carAnnualCost?: number;
  healthPremiumAnnual?: number;
}

export type TravelMode = "car" | "transit";

export interface Offer {
  id: string;
  cityId: string;
  salary: number;
  signingBonus: number;
  relocationAid: number;
  movingCost: number;
  employerMatchRate: number;
  officeDaysPerWeek: number;
  /** undefined means "use the sourced or suggested default for this city". */
  monthlyRent?: number;
  oneWayCommuteMinutes?: number;
  travelMode?: TravelMode;
}
