import {
  candidateFor, computeBudget, rankCities, TAX_RULES, type Budget, type City, type Context, type Ranked,
} from "@/engine";
import { cityById, dataset } from "./dataset";
import { newOffer, type Scenario } from "./scenario";

export interface Evaluated {
  offer: Scenario["offers"][number];
  city: City;
  budget: Budget;
}

export const contextFor = (scenario: Scenario): Context => ({
  rules: TAX_RULES[scenario.profile.taxYear],
  costs: dataset.costs,
});

export function evaluate(scenario: Scenario): Evaluated[] {
  const ctx = contextFor(scenario);
  return scenario.offers.map((offer) => {
    const city = cityById.get(offer.cityId)!;
    return { offer, city, budget: computeBudget(offer, scenario.profile, city, ctx) };
  });
}

/** Pay assumed where there is no offer: the middle of the offers in hand. */
export function defaultSalary({ offers }: Scenario): number {
  const pay = offers.map((o) => o.salary).sort((a, b) => a - b);
  const mid = pay.length / 2;
  return pay.length % 2 ? pay[Math.floor(mid)]! : (pay[mid - 1]! + pay[mid]!) / 2;
}

/** Every city, using the best offer there or the assumed salary. */
export function rankAll(scenario: Scenario): Ranked[] {
  const ctx = contextFor(scenario);
  const { profile, preferences, offers } = scenario;
  const salary = preferences.salaryElsewhere ?? defaultSalary(scenario);
  const candidates = dataset.cities.map((city) => {
    const here = offers.filter((o) => o.cityId === city.id).sort((a, b) => b.salary - a.salary)[0];
    return candidateFor(city, here ?? newOffer(city.id, city.id, salary), profile, ctx);
  });
  return rankCities(candidates, profile, preferences.weights, preferences.weather, preferences.limits);
}

/** Names offers by city, adding a number when one city appears twice. */
export function offerNames(items: Evaluated[]): string[] {
  return items.map((item, i) => {
    const same = items.filter((o) => o.city.id === item.city.id);
    if (same.length === 1) return item.city.name;
    return `${item.city.name} ${items.slice(0, i + 1).filter((o) => o.city.id === item.city.id).length}`;
  });
}

export interface Band {
  key: string;
  label: string;
  color: string;
  value: (b: Budget) => number;
  /** Lines that add up to the band, shown in the ledger. */
  parts?: { label: string; value: (b: Budget) => number }[];
}

// Order matters: adjacent colors were checked for color-blind separation as a
// sequence (dataviz validator, light surface). Do not reorder without re-running.
export const BANDS: Band[] = [
  {
    key: "taxes", label: "Taxes", color: "#a9b6bc", value: (b) => b.taxes.total,
    parts: [
      { label: "Federal income tax", value: (b) => b.taxes.federal },
      { label: "Social Security and Medicare", value: (b) => b.taxes.socialSecurity + b.taxes.medicare },
      { label: "State income tax", value: (b) => b.taxes.state },
      { label: "State leave and care insurance", value: (b) => b.taxes.stateInsurance },
      { label: "City or county income tax", value: (b) => b.taxes.local },
    ],
  },
  { key: "retirement", label: "Your 401(k)", color: "#00b894", value: (b) => b.retirement },
  {
    key: "food", label: "Food", color: "#f47230", value: (b) => b.spending.groceries + b.spending.dining,
    parts: [
      { label: "Groceries", value: (b) => b.spending.groceries },
      { label: "Eating out", value: (b) => b.spending.dining },
    ],
  },
  {
    key: "home", label: "Home", color: "#257de0", value: (b) => b.spending.rent + b.spending.utilities,
    parts: [
      { label: "Rent", value: (b) => b.spending.rent },
      { label: "Utilities and phone", value: (b) => b.spending.utilities },
    ],
  },
  { key: "transport", label: "Getting around", color: "#008a17", value: (b) => b.spending.transport },
  {
    key: "health", label: "Health", color: "#6a4ce2", value: (b) => b.healthPremium + b.spending.health,
    parts: [
      { label: "Insurance premium", value: (b) => b.healthPremium },
      { label: "Out of pocket", value: (b) => b.spending.health },
    ],
  },
  {
    key: "life", label: "Fun and everything else", color: "#ee7fac",
    value: (b) => b.spending.entertainment + b.spending.other,
    parts: [
      { label: "Entertainment", value: (b) => b.spending.entertainment },
      { label: "Clothes, household and other", value: (b) => b.spending.other },
    ],
  },
  { key: "left", label: "Left over", color: "#f2a600", value: (b) => b.leftover },
];
