"use client";
import { useState } from "react";
import { isCarFree, monthlyHousing, TAX_RULES, whatIf, type ChangeId, type Changes } from "@/engine";
import { cityById, dataset } from "@/lib/dataset";
import { pct, usd } from "@/lib/format";
import { contextFor, evaluate, offerNames } from "@/lib/model";
import { useScenario } from "@/lib/scenario";
import { CheckField, NumberField, SelectField, Slider } from "./inputs";
import { Strands } from "./Strands";

const LABEL: Record<ChangeId, string> = {
  cityId: "Move", addRoommates: "Add roommates", rentBudget: "New rent", moveCloser: "Live closer to work",
  remote: "Work remotely", sellCar: "Sell the car", raise: "Get a raise", retirementRate: "Change 401(k)",
};
const signed = (n: number) => `${n < 0 ? "-" : "+"}${usd(Math.abs(n))}`;

/** One change per row, bars growing left or right from zero. */
function AloneChart({ rows }: { rows: { label: string; value: number }[] }) {
  const max = Math.max(1, ...rows.map((r) => Math.abs(r.value)));
  return (
    <ul className="grid gap-2">
      {rows.map(({ label, value }) => (
        <li key={label} className="grid grid-cols-[minmax(0,9rem)_minmax(0,1fr)_4.5rem] items-center gap-3 text-sm">
          <span className="font-medium">{label}</span>
          <span aria-hidden className="relative h-6">
            <span className="absolute inset-y-0 left-1/2 w-px bg-soft" />
            <span
              className="morph absolute inset-y-1 rounded-[2px]"
              style={{ width: `${(Math.abs(value) / max) * 50}%`, left: value < 0 ? `${50 - (Math.abs(value) / max) * 50}%` : "50%", background: value < 0 ? "#b3261e" : "#257de0" }}
            />
          </span>
          <span className="num text-right font-semibold">{Math.abs(value) < 0.5 ? "No change" : signed(value)}</span>
        </li>
      ))}
    </ul>
  );
}

export function WhatIfLab() {
  const { scenario } = useScenario();
  const items = evaluate(scenario);
  const names = offerNames(items);
  const [offerId, setOfferId] = useState<string | null>(null);
  const [changes, setChanges] = useState<Changes>({ addRoommates: 1 });

  const index = Math.max(0, items.findIndex((i) => i.offer.id === offerId));
  const base = items[index]!;
  const now = { offer: base.offer, profile: scenario.profile, city: base.city };
  const set = (p: Changes) => setChanges((c) => ({ ...c, ...p }));

  const newCity = changes.cityId !== undefined && changes.cityId !== base.city.id ? cityById.get(changes.cityId)! : base.city;
  const carFree = isCarFree({ ...now, city: newCity, offer: newCity === base.city ? base.offer : { ...base.offer, travelMode: undefined } });
  const applied: Changes = {
    ...changes,
    cityId: newCity === base.city ? undefined : newCity.id,
    sellCar: carFree ? undefined : changes.sellCar,
  };
  const result = whatIf(now, applied, cityById, contextFor(scenario));
  const { before, after } = result;
  const monthly = (after.budget.leftover - before.budget.leftover) / 12;
  const savings = after.budget.totalSavings - before.budget.totalSavings;
  const hours = (after.budget.commuteHoursPerYear - before.budget.commuteHoursPerYear) / scenario.profile.weeksPerYear;
  const rows = result.alone.map((a) => ({ label: LABEL[a.id], value: a.leftover / 12 }));
  if (rows.length > 1 && Math.abs(result.interaction / 12) >= 1) rows.push({ label: "Combined effect", value: result.interaction / 12 });
  const rentNow = monthlyHousing(before.situation.offer, scenario.profile, base.city);
  const cityMinutes = Math.round(before.budget.oneWayCommuteMinutes);

  return (
    <main>
      <div className="bg-ink text-white">
        <div className="mx-auto max-w-[1400px] px-4 pb-8 pt-6 md:px-6 md:pb-10 md:pt-8" aria-live="polite">
          <h1 className="wide max-w-[24ch] text-3xl leading-[1.08] md:text-5xl" data-testid="whatif">
            {rows.length === 0 ? "What would you change?" : Math.abs(monthly) < 1 ? "Your cash stays the same." : `You would have ${usd(Math.abs(monthly))} ${monthly > 0 ? "more" : "less"} a month.`}
          </h1>
          <p className="mt-3 max-w-[64ch] text-lg text-[#c9d6db]">
            {rows.length === 0
              ? "Switch on a change to see it against your offer."
              : `${after.budget.leftover < 0 ? `That leaves you ${usd(-after.budget.leftover / 12)} a month short` : `That leaves ${usd(after.budget.leftover / 12)} a month`}. With your 401(k) and match, you would save ${usd(Math.abs(savings))} ${savings < 0 ? "less" : "more"} a year${Math.abs(hours) >= 0.1 ? ` and commute ${Math.abs(hours).toFixed(1)} hours ${hours < 0 ? "less" : "more"} a week` : ""}.`}
          </p>
        </div>
      </div>
      <div className="mx-auto grid max-w-[1400px] gap-6 px-4 py-6 md:px-6 lg:grid-cols-[320px_minmax(0,1fr)]">
        <section aria-label="Changes" className="rounded bg-sheet p-4 md:p-5 lg:self-start">
          <SelectField label="Start from" value={base.offer.id} onChange={(id) => { setOfferId(id); setChanges({ ...changes, cityId: undefined, moveCloser: undefined, rentBudget: undefined }); }} options={items.map((i, n) => [i.offer.id, `${names[n]}, ${usd(i.offer.salary)}`] as const)} />
          <div className="mt-5 grid gap-4 [&>*]:border-t [&>*]:border-line [&>*]:pt-4">
            <SelectField label="Roommates to add" value={changes.addRoommates ?? 0} onChange={(v) => set({ addRoommates: v || undefined })} options={[[0, "None"], [1, "1"], [2, "2"], [3, "3"]] as const} />
            <Slider label="Raise" min={0} max={0.5} step={0.01} value={changes.raise ?? 0} display={changes.raise ? `${pct(changes.raise)}, to ${usd(base.offer.salary * (1 + changes.raise))}` : "None"} onChange={(v) => set({ raise: v || undefined })} />
            <Slider
              label="401(k) contribution" min={0} max={0.3} step={0.01} value={changes.retirementRate ?? scenario.profile.retirementRate}
              display={pct(changes.retirementRate ?? scenario.profile.retirementRate)}
              onChange={(v) => set({ retirementRate: Math.abs(v - scenario.profile.retirementRate) < 0.001 ? undefined : v })}
            />
            <NumberField label="Your rent" prefix="$" optional max={50_000} value={changes.rentBudget} placeholder={Math.round(rentNow).toLocaleString("en-US")} onChange={(rentBudget) => set({ rentBudget })} hint="Your share a month" />
            <div className="grid gap-3">
              <CheckField label="Live closer to work" checked={changes.moveCloser !== undefined} onChange={(on) => set({ moveCloser: on ? { minutes: Math.max(5, Math.round(cityMinutes / 2)), rentIncrease: 0.15 } : undefined })} />
              {changes.moveCloser && (
                <>
                  <Slider label="New commute" min={0} max={Math.max(60, cityMinutes)} step={1} value={changes.moveCloser.minutes} display={`${changes.moveCloser.minutes} min each way`} onChange={(minutes) => set({ moveCloser: { ...changes.moveCloser!, minutes } })} />
                  <Slider label="Extra rent" min={0} max={0.6} step={0.05} value={changes.moveCloser.rentIncrease} display={pct(changes.moveCloser.rentIncrease)} onChange={(rentIncrease) => set({ moveCloser: { ...changes.moveCloser!, rentIncrease } })} />
                  <p className="text-xs text-soft">The 15% starting point is our placeholder, not data. Set it from listings you have seen.</p>
                </>
              )}
            </div>
            <CheckField label="Work fully remote" checked={changes.remote === true} onChange={(remote) => set({ remote: remote || undefined })} hint="Removes the commute. Car and transit costs stay." />
            {carFree
              ? <p className="text-sm text-soft">This budget already has no car.</p>
              : <CheckField label="Sell the car" checked={changes.sellCar === true} onChange={(sellCar) => set({ sellCar: sellCar || undefined })} hint="Replaces it with a transit pass" />}
            <SelectField label="Move to" value={newCity.id} onChange={(cityId) => set({ cityId })} options={dataset.cities.map((c) => [c.id, c.id === base.city.id ? `Stay in ${c.name}` : `${c.name}, ${c.state}`] as const)} />
            <button type="button" className="justify-self-start min-h-8 text-sm text-soft underline hover:text-ink" onClick={() => setChanges({})}>Undo all changes</button>
          </div>
        </section>
        <div className="min-w-0 rounded bg-sheet">
          <section aria-label="Effect of each change" className="p-4 md:p-6">
            <h2 className="wide text-2xl">What each change does</h2>
            <p className="mb-4 mt-1 max-w-[62ch] text-soft">Cash left over each month if you made only that change.</p>
            {rows.length ? <AloneChart rows={rows} /> : <p className="text-soft">Nothing switched on yet.</p>}
            {rows.some((r) => r.label === "Combined effect") && <p className="mt-3 text-sm text-soft">Combined effect is the part that only appears when the changes happen together.</p>}
          </section>
          <section aria-label="Before and after" className="border-t-8 border-ground p-4 md:p-6">
            <Strands
              title="Before and after" names={[`${names[index]} now`, "With changes"]}
              items={[before, after].map((o) => ({ offer: { ...o.situation.offer }, city: o.situation.city, budget: o.budget }))}
            >
              Both strips share one scale. Pick a row or a band to trace it.
            </Strands>
            {after.budget.retirement >= TAX_RULES[scenario.profile.taxYear].retirement.employeeDeferralLimit && (
              <p className="mt-4 text-sm text-soft">Your 401(k) is capped at the {scenario.profile.taxYear} limit of {usd(TAX_RULES[scenario.profile.taxYear].retirement.employeeDeferralLimit)}.</p>
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
