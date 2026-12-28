"use client";
import { useSyncExternalStore } from "react";
import { dataset } from "@/lib/dataset";

const STALE_DAYS = 400; // yearly tax and rent figures should have been replaced by then
const built = new Date(`${dataset.generatedAt.slice(0, 10)}T12:00:00Z`);
const never = () => () => {};
const isStale = () => (Date.now() - built.getTime()) / 86_400_000 > STALE_DAYS;

/** When the city data was built, with a warning once it is over a year old. */
export function DataAge() {
  // The page is built ahead of time, so its age can only be known in the browser.
  const stale = useSyncExternalStore(never, isStale, () => false);
  const date = built.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  return <span className={stale ? "font-semibold text-short" : undefined}>City data from {date}{stale ? ", so prices and taxes may have changed" : ""}.</span>;
}
