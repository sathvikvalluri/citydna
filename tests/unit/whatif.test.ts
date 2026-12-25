import { describe, expect, it } from "vitest";
import { applyChanges, computeBudget, TAX_RULES, whatIf, type Changes, type Situation } from "@/engine";
import { costs, makeCity, makeOffer, newYorkLike, phoenixLike, profile } from "../fixtures";

const ctx = { rules: TAX_RULES[2026], costs };
const cities = new Map([phoenixLike, newYorkLike].map((c) => [c.id, c]));
const now: Situation = { offer: makeOffer(100_000, { cityId: "az" }), profile, city: phoenixLike };
const run = (changes: Changes, from = now) => whatIf(from, changes, cities, ctx);
const delta = (changes: Changes, from = now) => {
  const r = run(changes, from);
  return r.after.budget.leftover - r.before.budget.leftover;
};

describe("what-if changes", () => {
  it("nothing changed means nothing changes", () => expect(delta({})).toBe(0));
  it("one roommate halves a $1,000 rent", () => expect(delta({ addRoommates: 1 })).toBeCloseTo(6_000, 6));
  it("a roommate also splits a rent the user typed in", () => {
    expect(delta({ addRoommates: 1 }, { ...now, offer: { ...now.offer, monthlyRent: 1_500 } })).toBeCloseTo(9_000, 6);
  });
  it("moving closer trades rent for time", () => {
    const r = run({ moveCloser: { minutes: 10, rentIncrease: 0.2 } });
    expect(r.after.budget.leftover - r.before.budget.leftover).toBeCloseTo(-2_400, 6);
    expect(r.after.budget.commuteHoursPerYear).toBeCloseTo(r.before.budget.commuteHoursPerYear / 3, 6);
  });
  it("remote work removes the commute and no costs", () => {
    const r = run({ remote: true });
    expect(r.after.budget.commuteHoursPerYear).toBe(0);
    expect(r.after.budget.leftover).toBeCloseTo(r.before.budget.leftover, 6);
  });
  it("selling the car swaps its cost for a transit pass", () => expect(delta({ sellCar: true })).toBeCloseTo(6_000 - 1_200, 6));
  it("a raise is worth less than its headline", () => {
    expect(delta({ raise: 0.1 })).toBeGreaterThan(5_000);
    expect(delta({ raise: 0.1 })).toBeLessThan(10_000);
  });
  it("more 401(k) lowers cash but raises total savings", () => {
    const [change] = run({ retirementRate: 0.12 }).alone;
    expect(change!.leftover).toBeLessThan(0);
    expect(change!.savings).toBeGreaterThan(0);
  });
  it("a rent budget replaces the estimate", () => expect(delta({ rentBudget: 800 })).toBeCloseTo(2_400, 6));
  it("moving uses the new city's taxes and prices and drops old local edits", () => {
    const from = { ...now, offer: { ...now.offer, monthlyRent: 500, oneWayCommuteMinutes: 5, travelMode: "car" as const } };
    const { after } = run({ cityId: "ny" }, from);
    expect(after.budget).toEqual(computeBudget(makeOffer(100_000, { cityId: "ny" }), profile, newYorkLike, ctx));
  });
  it("an unknown city is ignored", () => expect(applyChanges(now, { cityId: "atlantis" }, cities).city).toBe(phoenixLike));
  it("never edits its input", () => {
    const copy = structuredClone(now);
    run({ addRoommates: 1, raise: 0.2, cityId: "ny", retirementRate: 0.2 });
    expect(now).toEqual(copy);
  });
  it("combined result equals the parts plus the interaction", () => {
    const r = run({ raise: 0.3, retirementRate: 0.15, addRoommates: 1, moveCloser: { minutes: 10, rentIncrease: 0.2 } });
    const parts = r.alone.reduce((s, x) => s + x.leftover, 0) + r.interaction;
    expect(parts).toBeCloseTo(r.after.budget.leftover - r.before.budget.leftover, 6);
    expect(Math.abs(r.interaction)).toBeGreaterThan(1);
  });
  it("the order of switches does not matter", () => {
    const x = run({ addRoommates: 1, cityId: "ny" }).after.budget.leftover;
    expect(run({ cityId: "ny", addRoommates: 1 }).after.budget.leftover).toBe(x);
  });
  it("works for a city built from scratch", () => expect(run({ sellCar: true }, { ...now, city: makeCity() }).alone).toHaveLength(1));
});
