import { describe, expect, it } from "vitest";
import {
  candidateFor, FACTOR_IDS, FACTORS, rankCities, reasons, TAX_RULES, weatherDays,
  type City, type Limits, type Weights,
} from "@/engine";
import { costs, makeCity, makeOffer, profile } from "../fixtures";

const ctx = { rules: TAX_RULES[2026], costs };
const even = Object.fromEntries(FACTOR_IDS.map((id) => [id, 1])) as Weights;
const only = (id: keyof Weights): Weights => ({ ...(Object.fromEntries(FACTOR_IDS.map((f) => [f, 0])) as Weights), [id]: 1 });
const rank = (cities: City[], weights = even, limits: Limits = {}) =>
  rankCities(cities.map((c) => candidateFor(c, makeOffer(100_000, { cityId: c.id }), profile, ctx)), profile, weights, "mild", limits);

const a = makeCity({ id: "a", restaurantsPer10k: 40, barsPer10k: 1, openLandShare: 0.02 });
const b = makeCity({ id: "b", restaurantsPer10k: 25, barsPer10k: 5, openLandShare: 0.2 });
const c = makeCity({ id: "c", restaurantsPer10k: 15, barsPer10k: 2, openLandShare: 0.12 });
const order = (r: { city: City }[]) => r.map((x) => x.city.id).join("");

describe("scoring", () => {
  it("follows the only factor that matters, in the right direction", () => {
    expect(order(rank([a, b, c], only("restaurants")))).toBe("abc");
    expect(order(rank([a, b, c], only("nightlife")))).toBe("bca");
    const near = makeCity({ id: "n", commute: { ...a.commute, meanOneWayMinutes: 15 } });
    expect(order(rank([a, near], only("commute")))).toBe("na");
  });
  it("runs from 0 to 100 when the spread is large", () => {
    const r = rank([a, b, c], only("restaurants"));
    expect(r[0]!.score).toBeCloseTo(100, 9);
    expect(r[2]!.score).toBeCloseTo(0, 9);
  });
  it("keeps trivial differences trivial", () => {
    const almost = makeCity({ id: "z", restaurantsPer10k: 40.3 });
    const r = rank([a, almost], only("restaurants"));
    expect(r[0]!.score - r[1]!.score).toBeCloseTo((0.3 / FACTORS.restaurants.minSpread) * 100, 6);
  });
  it("depends on relative weights, not their size", () => {
    const doubled = Object.fromEntries(FACTOR_IDS.map((id) => [id, 2])) as Weights;
    expect(rank([a, b, c], doubled).map((x) => x.score)).toEqual(rank([a, b, c]).map((x) => x.score));
  });
  it("raising a weight never hurts the city that leads on it", () => {
    let last = -Infinity;
    for (const w of [0, 1, 2, 3, 4, 5]) {
      const score = rank([a, b, c], { ...even, nightlife: w }).find((x) => x.city.id === "b")!.score;
      expect(score).toBeGreaterThanOrEqual(last);
      last = score;
    }
  });
  it("does not depend on input order, and breaks ties by id", () => {
    expect(order(rank([c, a, b]))).toBe(order(rank([a, b, c])));
    const twin = (id: string) => makeCity({ id });
    expect(order(rank([twin("y"), twin("x")]))).toBe("xy");
  });
  it("gives every city zero when nothing matters, instead of dividing by zero", () => {
    const none = Object.fromEntries(FACTOR_IDS.map((id) => [id, 0])) as Weights;
    for (const r of rank([a, b], none)) expect(r.score).toBe(0);
  });
  it("factor contributions add up to the score", () => {
    for (const r of rank([a, b, c]))
      expect(r.factors.reduce((s, f) => s + f.score * f.weight, 0) * 100).toBeCloseTo(r.score, 9);
  });
  it("counts weather in days for every taste", () => {
    expect(weatherDays(a, "mild")).toBe(200);
    expect(weatherDays(a, "no-freeze")).toBe(335);
    expect(weatherDays(a, "dry")).toBe(265);
  });
});

describe("missing data", () => {
  const unknown = makeCity({ id: "u", restaurantsPer10k: null as unknown as number });
  const worst = makeCity({ id: "w", restaurantsPer10k: 15 });
  const best = makeCity({ id: "t", restaurantsPer10k: 40 });
  const r = rank([unknown, worst, best], only("restaurants"));
  const get = (id: string) => r.find((x) => x.city.id === id)!;

  it("is scored as average: neither zero nor a reward", () => {
    expect(get("u").score).toBeCloseTo(50, 9);
    expect(get("u").score).toBeGreaterThan(get("w").score);
    expect(get("u").score).toBeLessThan(get("t").score);
  });
  it("widens the range and lowers coverage", () => {
    expect(get("u").range).toEqual([0, 100]);
    expect(get("t").range[0]).toBeCloseTo(get("t").range[1], 9);
    expect(get("u").coverage).toBe(0);
  });
  it("puts a city with too little data after those with enough", () => {
    expect(r.at(-1)!.city.id).toBe("u");
  });
  it("is never offered as a reason", () => {
    const { for: up, against } = reasons(get("u"));
    expect([...up, ...against]).toEqual([]);
  });
  it("does not move the other cities' scores", () => {
    const without = rank([worst, best], only("restaurants"));
    for (const x of without) expect(get(x.city.id).score).toBeCloseTo(x.score, 9);
  });
});

describe("hard limits", () => {
  it("move a city last without changing any score", () => {
    const free = rank([a, b, c], only("restaurants"));
    const capped = rank([{ ...a, population: 9_000_000 }, b, c], only("restaurants"), { maxPopulation: 1_000_000 });
    expect(order(capped)).toBe("bca");
    expect(capped.at(-1)!.broken).toEqual(["maxPopulation"]);
    for (const x of free) expect(capped.find((y) => y.city.id === x.city.id)!.score).toBeCloseTo(x.score, 9);
  });
  it.each<[Limits, Partial<City>]>([
    [{ maxMonthlyRent: 999 }, {}],
    [{ minLeftoverAnnual: 90_000 }, {}],
    [{ maxCommuteMinutes: 29 }, {}],
    [{ carFree: true }, {}],
    [{ internationalAirport: true }, { airports: { codes: ["X"], annualBoardings: 5e6, internationalPassengers: null } }],
    [{ maxHotDays: 29 }, {}],
    [{ maxFreezingNights: 29 }, {}],
    [{ minPopulation: 500_001 }, {}],
  ])("%o rejects a city that misses it", (limits, over) => {
    expect(rank([makeCity(over)], even, limits)[0]!.broken).toEqual(Object.keys(limits));
  });
  it("accept a city exactly at the limit", () => {
    expect(rank([a], even, { maxMonthlyRent: 1000, maxCommuteMinutes: 30, maxHotDays: 30, minPopulation: 500_000, maxPopulation: 500_000 })[0]!.broken).toEqual([]);
  });
});

it("reasons name the strongest pulls in each direction", () => {
  const r = rank([a, b, c], { ...only("restaurants"), outdoors: 3 }).find((x) => x.city.id === "a")!;
  expect(reasons(r).for.map((f) => f.id)).toEqual(["restaurants"]);
  expect(reasons(r).against.map((f) => f.id)).toEqual(["outdoors"]);
});
