import type { AreaResult } from "@/engine";
import { pct, usd } from "./format";

export const LAYERS = ["minutes", "rent", "groceries", "restaurants", "departures", "green"] as const;
export type Layer = (typeof LAYERS)[number];

// The city map's single blue scale: a darker area is always better for you.
export const STEPS = ["#cfe2f7", "#9cc5f0", "#64a3e6", "#257de0", "#1559a6", "#0c3767"] as const;
export const NO_DATA = "#dcd6cc";
export const FILTERED = "#e9eef0";

interface LayerInfo {
  label: string;
  /** Edges between the six steps, from the worst step to the best. */
  edges: number[];
  lowIsGood: boolean;
  value: (r: AreaResult) => number | null;
  format: (v: number) => string;
}

export const LAYER: Record<Layer, LayerInfo> = {
  minutes: { label: "Commute", edges: [60, 45, 35, 25, 15], lowIsGood: true, value: (r) => r.minutes, format: (v) => `${Math.round(v)} min` },
  rent: { label: "Rent", edges: [], lowIsGood: true, value: (r) => r.rent, format: usd },
  groceries: { label: "Food stores", edges: [1, 2, 4, 8, 16], lowIsGood: false, value: (r) => r.area.groceries, format: String },
  restaurants: { label: "Restaurants", edges: [5, 15, 40, 100, 200], lowIsGood: false, value: (r) => r.area.restaurants, format: String },
  departures: { label: "Rush-hour transit", edges: [1, 10, 30, 80, 200], lowIsGood: false, value: (r) => r.area.departures, format: (v) => `${v} an hour` },
  green: { label: "Parks and open land", edges: [0.02, 0.05, 0.1, 0.2, 0.35], lowIsGood: false, value: (r) => r.area.green, format: (v) => pct(v) },
};

/** Rent varies too much between cities for fixed edges, so it uses sixths of this city's areas. */
export function edgesFor(layer: Layer, results: AreaResult[]): number[] {
  if (layer !== "rent") return LAYER[layer].edges;
  const rents = results.flatMap((r) => (r.rent === null ? [] : [r.rent])).sort((a, b) => b - a);
  if (rents.length === 0) return [];
  return [1, 2, 3, 4, 5].map((i) => Math.round(rents[Math.floor((i / 6) * rents.length)]! / 50) * 50);
}

export function stepOf(value: number, edges: number[], lowIsGood: boolean): number {
  return edges.filter((e) => (lowIsGood ? value <= e : value >= e)).length;
}

/** What each step covers, in words, worst first. */
export function stepLabels(layer: Layer, edges: number[]): string[] {
  const { lowIsGood, format } = LAYER[layer];
  const short = (v: number) => format(v).replace(" an hour", "").replace(" min", "");
  if (edges.length === 0) return [];
  return [
    `${lowIsGood ? "Over" : "Under"} ${short(edges[0]!)}`,
    ...edges.map((e, i) => (i === edges.length - 1 ? `${short(e)} ${lowIsGood ? "or less" : "or more"}` : lowIsGood ? `to ${short(e)}` : `${short(e)}+`)),
  ];
}
