import { describe, expect, it } from "vitest";
import { FACTOR_IDS, sensitivity, type Weights } from "@/engine";
import { rankAll } from "@/lib/model";
import { EXAMPLE, type Scenario } from "@/lib/scenario";

const withWeights = (weights: Weights): Scenario => ({ ...EXAMPLE, preferences: { ...EXAMPLE.preferences, weights } });
const { weights } = EXAMPLE.preferences;
const results = sensitivity(rankAll(EXAMPLE), weights);

describe("ranking sensitivity", () => {
  it("covers every factor from 0 to 5 without gaps", () => {
    expect(results.map((r) => r.id).sort()).toEqual([...FACTOR_IDS].sort());
    for (const { spans } of results) {
      expect(spans[0]!.from).toBe(0);
      expect(spans.at(-1)!.to).toBe(5);
      spans.slice(1).forEach((s, i) => expect(s.from).toBe(spans[i]!.to));
    }
  });
  it("agrees with rerunning the full ranking at 26 positions of every slider", () => {
    for (const { id, spans } of results)
      for (let w = 0; w <= 5; w += 0.2) {
        if (spans.some((s) => Math.abs(s.from - w) < 1e-6 && s.from > 0)) continue; // exactly tied
        const leader = rankAll(withWeights({ ...weights, [id]: w }))[0]!.city.id;
        expect(spans.find((s) => w >= s.from && w <= s.to)!.cityId, `${id} at ${w}`).toBe(leader);
      }
  });
  it("lists the most delicate factor first and measures the distance correctly", () => {
    const distances = results.map((r) => r.distanceToFlip ?? Infinity);
    expect(distances).toEqual([...distances].sort((a, b) => a - b));
    const first = results[0]!;
    const edge = first.spans.slice(1).map((s) => s.from).find((x) => Math.abs(Math.abs(x - first.current) - first.distanceToFlip!) < 1e-9)!;
    const near = (w: number) => rankAll(withWeights({ ...weights, [first.id]: w }))[0]!.city.id;
    expect(near(edge - 0.01)).not.toBe(near(edge + 0.01));
  });
  it("handles no cities", () => expect(sensitivity([], weights)).toEqual([]));
});
