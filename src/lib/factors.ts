import { FACTORS, type FactorId, type LimitId, type WeatherTaste } from "@/engine";
import { pct, usd } from "./format";

interface FactorText {
  /** Slider label. */
  label: string;
  /** What the figure is, including the area it covers. */
  measure: string;
  format: (v: number) => string;
}

const millions = (v: number) => `${(v / 1e6).toFixed(0)} million`;

export const FACTOR_TEXT: Record<FactorId, FactorText> = {
  leftover: { label: "Cash left over", measure: "left over a month, from your budget", format: (v) => (v < 0 ? `${usd(-v / 12)} short` : usd(v / 12)) },
  savings: { label: "Total savings", measure: "saved a year, with 401(k) and match", format: (v) => (v < 0 ? `${usd(-v)} short` : usd(v)) },
  housing: { label: "Affordable housing", measure: "of take-home pay goes to your home", format: (v) => pct(v) },
  transit: { label: "Public transit", measure: "of city workers commute by transit", format: (v) => pct(v) },
  commute: { label: "Short commute", measure: "minutes each way, city average unless you set it", format: (v) => v.toFixed(0) },
  weather: { label: "Weather", measure: "days a year that suit you, at one weather station", format: (v) => v.toFixed(0) },
  nightlife: { label: "Nightlife", measure: "bars per 10,000 people in the central county", format: (v) => v.toFixed(1) },
  outdoors: { label: "Parks and nature", measure: "of land within 30 miles is park or protected", format: (v) => pct(v) },
  restaurants: { label: "Restaurants", measure: "restaurants per 10,000 people in the central county", format: (v) => v.toFixed(0) },
  walkability: { label: "Walking and biking", measure: "of city workers walk or bike to work", format: (v) => pct(v) },
  airport: { label: "Airport size", measure: "passengers a year board at metro airports", format: millions },
};

export const IMPORTANCE = ["Ignore", "A little", "Some", "Quite a bit", "A lot", "Most of all"] as const;

export const WEATHER_TEXT: Record<WeatherTaste, string> = {
  mild: "Mild days, 60 to 85°F",
  "no-freeze": "Nights above freezing",
  "no-heat": "Days under 90°F",
  dry: "Dry days",
};

/** How a broken limit reads next to a city. */
export const LIMIT_TEXT: Record<LimitId, string> = {
  minLeftoverAnnual: "leaves too little",
  maxMonthlyRent: "rent is over your cap",
  maxCommuteMinutes: "average commute is too long",
  carFree: "most people need a car",
  internationalAirport: "few international flights",
  maxHotDays: "too many hot days",
  maxFreezingNights: "too many freezing nights",
  minPopulation: "too small",
  maxPopulation: "too big",
};

/** "17% of city workers commute by transit" */
export const factorSentence = (id: FactorId, value: number) => `${FACTOR_TEXT[id].format(value)} ${FACTOR_TEXT[id].measure}`;
export const lowerIsBetter = (id: FactorId) => FACTORS[id].better === "lower";
