import { computeBudget, type Budget, type Context } from "./budget";
import type { City, Offer, Profile, TravelMode } from "./types";

/**
 * How a tract's rent was reached: its own median for that size, its median for
 * all sizes, a top-coded median (the real figure is at least this), a median so
 * low it probably reflects subsidized homes, or nothing usable.
 */
export type RentBasis = "a" | "b" | "t" | "l" | "x";

export interface Area {
  id: string;
  town: string | null;
  inCity: boolean;
  /** Closest named neighborhood within a mile. A label, not a boundary. */
  near: string | null;
  /** Longitude, latitude; weighted by where people live in the tract. */
  center: [number, number];
  /** Estimated monthly rent for 0 to 4 bedrooms. */
  rent: (number | null)[];
  rentBasis: string;
  /** Counts within half a mile. */
  groceries: number;
  restaurants: number;
  cafes: number;
  bars: number;
  /** Share of the surrounding half-mile circle that is park or protected. */
  green: number;
  /** Weekday rush-hour transit departures an hour within half a mile. */
  departures: number;
}

/** Stored travel times are one byte; this value means "over two hours". */
export const UNREACHABLE = 255;

export interface AreaLimits {
  maxRent?: number;
  maxMinutes?: number;
  minGroceries?: number;
  minRestaurants?: number;
  minDepartures?: number;
  minGreen?: number;
  cityOnly?: boolean;
}

export interface AreaResult {
  area: Area;
  /** The user's share. null when no usable rent exists. */
  rent: number | null;
  basis: RentBasis;
  /** One way, to the chosen workplace. null without a workplace or a route. */
  minutes: number | null;
  /** Meets every limit. An unknown figure never counts as meeting one. */
  matches: boolean;
}

export function evaluateAreas(
  areas: Area[], times: Uint8Array | null, profile: Profile, limits: AreaLimits,
): AreaResult[] {
  const share = 1 + profile.roommates;
  return areas.map((area, i) => {
    const full = area.rent[profile.bedrooms] ?? null;
    const rent = full === null ? null : full / share;
    const basis = area.rentBasis[profile.bedrooms] as RentBasis;
    const raw = times?.[i];
    const minutes = raw === undefined || raw === UNREACHABLE ? null : raw;
    const matches =
      // A suspiciously low rent is not evidence that a newcomer could pay it.
      (limits.maxRent === undefined || (rent !== null && basis !== "l" && rent <= limits.maxRent))
      && (limits.maxMinutes === undefined || times === null || (minutes !== null && minutes <= limits.maxMinutes))
      && area.groceries >= (limits.minGroceries ?? 0)
      && area.restaurants >= (limits.minRestaurants ?? 0)
      && area.departures >= (limits.minDepartures ?? 0)
      && area.green >= (limits.minGreen ?? 0)
      && (!limits.cityOnly || area.inCity);
    return { area, rent, basis, minutes, matches };
  });
}

/** The offer's budget with this area's rent and commute in place of the averages. */
export function budgetInArea(
  result: AreaResult, mode: TravelMode, offer: Offer, profile: Profile, city: City, ctx: Context,
): Budget {
  return computeBudget({
    ...offer, travelMode: mode,
    monthlyRent: result.rent ?? offer.monthlyRent,
    oneWayCommuteMinutes: result.minutes ?? offer.oneWayCommuteMinutes,
  }, profile, city, ctx);
}
