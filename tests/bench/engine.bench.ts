import { readFileSync } from "node:fs";
import { test } from "vitest";
import { computeBudget, evaluateAreas, sensitivity } from "@/engine";
import type { AreaFile } from "@/lib/areas";
import { dataset } from "@/lib/dataset";
import { contextFor, rankAll } from "@/lib/model";
import { EXAMPLE } from "@/lib/scenario";

// Run with `npm run bench`. New York is the largest area file.
const folder = "public/areas/new-york";
const text = readFileSync(`${folder}/areas.json`, "utf8");
const file = JSON.parse(text) as AreaFile;
const times = new Uint8Array(readFileSync(`${folder}/transit-0.bin`)).slice(0, file.tracts.length);
const ranked = rankAll(EXAMPLE);
const ctx = contextFor(EXAMPLE);

test("engine", async ({ bench }) => {
  await bench("one budget", () => { computeBudget(EXAMPLE.offers[2]!, EXAMPLE.profile, dataset.cities[0]!, ctx); }).run();
  await bench("rank ten cities", () => { rankAll(EXAMPLE); }).run();
  await bench("ranking sensitivity", () => { sensitivity(ranked, EXAMPLE.preferences.weights); }).run();
});
test(`New York, ${file.tracts.length} areas`, async ({ bench }) => {
  await bench("filter every area", () => { evaluateAreas(file.tracts, times, EXAMPLE.profile, { maxMinutes: 35, maxRent: 3000, minRestaurants: 10 }); }).run();
  await bench("parse the area file", () => { JSON.parse(text); }).run();
});
