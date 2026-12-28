"use client";
import Link from "next/link";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { budgetInArea, evaluateAreas, suggestedTravelMode, type AreaResult, type RentBasis, type TravelMode } from "@/engine";
import { areaName, groupKey, loadAreas, loadTimes, townOf, type AreaFile } from "@/lib/areas";
import { LAYER, LAYERS, type Layer } from "@/lib/areaLayers";
import { cityById, dataset } from "@/lib/dataset";
import { bedroomLabel, pct, usd } from "@/lib/format";
import { contextFor, defaultSalary } from "@/lib/model";
import { newOffer, useScenario, type Search } from "@/lib/scenario";
import { AreaMap } from "./AreaMap";
import { CheckField, NumberField, SelectField } from "./inputs";

const RENT_NOTE: Record<RentBasis, string> = {
  a: "Estimated from what homes of this size rent for in this census tract.",
  b: "Estimated from all home sizes in this tract. Too few of this size to use on their own.",
  t: "At least this much. The Census Bureau does not publish exact rents above $3,500.",
  l: "Far below market, which usually means public or subsidized housing. A new renter would likely pay more.",
  x: "Too few rentals here for a reliable figure.",
};

const SORTS = { minutes: "Shortest commute", rent: "Lowest rent", restaurants: "Most restaurants", green: "Most open land" } as const;
type Sort = keyof typeof SORTS;
const compare: Record<Sort, (a: AreaResult, b: AreaResult) => number> = {
  minutes: (a, b) => (a.minutes ?? 999) - (b.minutes ?? 999),
  rent: (a, b) => (a.basis === "l" ? 1 : 0) - (b.basis === "l" ? 1 : 0) || (a.rent ?? Infinity) - (b.rent ?? Infinity),
  restaurants: (a, b) => b.area.restaurants - a.area.restaurants,
  green: (a, b) => b.area.green - a.area.green,
};

const rentText = (r: AreaResult) => (r.rent === null ? "No data" : `${r.basis === "t" ? "Over " : ""}${usd(Math.round(r.rent / 10) * 10)}`);
const minutesText = (r: AreaResult) => (r.minutes === null ? "No route" : `${r.minutes} min`);
const place = (r: AreaResult) => [r.area.near && townOf(r.area), `Tract ${Number(r.area.id.slice(5)) / 100}`].filter(Boolean).join(", ");

/** Loads a value, keeping the last one on screen while the next arrives. */
function useLoaded<T>(key: string, load: () => Promise<T>) {
  const [state, setState] = useState<{ key: string; value: T | null; failed: boolean }>({ key: "", value: null, failed: false });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    load().then((value) => live && setState({ key, value, failed: false }), () => live && setState({ key, value: null, failed: true }));
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `key` names everything `load` depends on
  }, [key, attempt]);
  const fresh = state.key === key;
  return { value: fresh ? state.value : null, failed: fresh && state.failed, retry: () => { setState({ key: "", value: null, failed: false }); setAttempt((n) => n + 1); } };
}

function WorkplaceField({ file, workplace, onPick }: { file: AreaFile; workplace: number; onPick: (id: string | null) => void }) {
  const id = useId();
  const names = useMemo(() => {
    // The middle tract stands in for a named neighborhood.
    const groups = new Map<string, number[]>();
    file.tracts.forEach((t, i) => { if (t.near) groups.set(groupKey(t), [...(groups.get(groupKey(t)) ?? []), i]); });
    const repeats = new Map<string, number>();
    for (const [first] of groups.values()) repeats.set(file.tracts[first!]!.near!, (repeats.get(file.tracts[first!]!.near!) ?? 0) + 1);
    return [...groups.values()].map((all) => {
      const sample = file.tracts[all[0]!]!;
      const name = repeats.get(sample.near!)! > 1 && townOf(sample) ? `${sample.near}, ${townOf(sample)}` : sample.near!;
      const mean = [0, 1].map((k) => all.reduce((s, i) => s + file.tracts[i]!.center[k]!, 0) / all.length) as [number, number];
      const far = (i: number) => Math.hypot(file.tracts[i]!.center[0] - mean[0], file.tracts[i]!.center[1] - mean[1]);
      return { name, tract: file.tracts[all.reduce((a, b) => (far(b) < far(a) ? b : a))]!.id };
    }).sort((a, b) => a.name.localeCompare(b.name));
  }, [file]);
  const current = file.tracts[workplace]!;
  const isDowntown = current.id === file.downtown;
  const listed = names.find((n) => n.tract === current.id);
  return (
    <div>
      <label htmlFor={id} className="mb-1 block text-sm font-medium">You work near</label>
      <select id={id} className="field" value={isDowntown ? "downtown" : current.id} onChange={(e) => onPick(e.target.value === "downtown" ? null : e.target.value)}>
        <option value="downtown">City Hall (downtown)</option>
        {!isDowntown && !listed && <option value={current.id}>{areaName(current)} (picked on map)</option>}
        {names.filter((n) => n.tract !== file.downtown).map((n) => <option key={n.tract} value={n.tract}>{n.name}</option>)}
      </select>
      <p className="mt-1 text-xs text-soft">Or pick a spot on the map. Only the area is saved, on this device.</p>
    </div>
  );
}

function Detail({ r, mode, onWork, isWork, fromList }: { r: AreaResult; mode: TravelMode; onWork: () => void; isWork: boolean; fromList: boolean }) {
  const { scenario, update } = useScenario();
  const { profile, offers, search } = scenario;
  const [added, setAdded] = useState<string | null>(null);
  const city = cityById.get(search.cityId)!;
  const mine = offers.find((o) => o.cityId === city.id);
  const offer = mine ?? newOffer("x", city.id, scenario.preferences.salaryElsewhere ?? defaultSalary(scenario));
  const budget = budgetInArea(r, mode, offer, profile, city, contextFor(scenario));
  const weekly = r.minutes === null ? null : (r.minutes * 2 * offer.officeDaysPerWeek) / 60;
  const usable = r.rent !== null && r.basis !== "l";
  const full = !mine && offers.length >= 4;
  const apply = () => {
    const set = { monthlyRent: Math.round(r.rent! / 10) * 10, oneWayCommuteMinutes: r.minutes ?? undefined, travelMode: mode };
    update((s) => {
      const target = s.offers.find((o) => o.cityId === city.id);
      if (target) return { ...s, offers: s.offers.map((o) => (o === target ? { ...o, ...set } : o)) };
      const id = "abcdefgh".split("").find((x) => !s.offers.some((o) => o.id === x))!;
      return { ...s, offers: [...s.offers, { ...offer, id, ...set }] };
    });
    setAdded(r.area.id);
  };
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    // The list sits below this panel, so a pick there would otherwise seem to do nothing.
    if (fromList) heading.current!.focus();
  }, [fromList]);
  const facts: [string, string][] = [
    [`Rent, ${bedroomLabel(profile.bedrooms).toLowerCase()}${profile.roommates ? ", your share" : ""}`, rentText(r)],
    [`Commute by ${mode === "car" ? "car" : "transit"}`, r.minutes === null ? "No route under two hours" : `${r.minutes} min each way`],
    ["Weekly commute time", weekly === null ? "Unknown" : `${weekly.toFixed(1)} hours`],
    ["Food stores", `${r.area.groceries} within half a mile`],
    ["Restaurants", `About ${r.area.restaurants} within half a mile`],
    ["Cafes and bars", `${r.area.cafes} and ${r.area.bars} within half a mile`],
    ["Transit at rush hour", `${r.area.departures} departures an hour`],
    ["Parks and open land", `${pct(r.area.green)} of the land around`],
  ];
  return (
    <section aria-label="Selected area" className="border-t-8 border-ground p-4 md:p-6" data-testid="area-detail">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 ref={heading} tabIndex={-1} className="wide scroll-mt-6 text-2xl outline-none">{areaName(r.area)}</h2>
          <p className="text-soft">{place(r)}{r.matches ? "" : ". Outside your filters."}</p>
        </div>
        <button type="button" className="btn" disabled={isWork} onClick={onWork}>{isWork ? "You work here" : "I work here"}</button>
      </div>
      <div className="mt-4 grid gap-x-8 gap-y-5 md:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)]">
        <div>
          <dl className="num grid text-sm">
            {facts.map(([k, v]) => <div key={k} className="flex justify-between gap-4 border-b border-line py-1.5"><dt className="font-semibold">{k}</dt><dd className="text-right">{v}</dd></div>)}
          </dl>
          <p className="mt-2 text-sm text-soft">{RENT_NOTE[r.basis]}</p>
        </div>
        <div>
          <p className="text-soft">Living here on {usd(offer.salary)}, you would have</p>
          <p className={`wide num text-4xl ${budget.leftover < 0 ? "text-short" : ""}`}>{usd(budget.leftover / 12)}</p>
          <p className="text-soft">left a month{r.rent === null ? ", using the metro area's rent" : ""}, after everything in your budget.</p>
          <div className="mt-4">
            {added === r.area.id
              ? <p role="status" className="font-semibold">Saved. <Link href="/" className="underline">See it in your offers</Link></p>
              : <button type="button" className="btn" disabled={!usable || full} onClick={apply}>{mine ? `Use in my ${city.name} offer` : `Add ${city.name} as an offer`}</button>}
            {full && <p className="mt-1 text-sm text-soft">You already have four offers.</p>}
          </div>
        </div>
      </div>
    </section>
  );
}

export function Neighborhoods() {
  const { scenario, update } = useScenario();
  const { profile, search } = scenario;
  const [layer, setLayer] = useState<Layer>("minutes");
  const [sort, setSort] = useState<Sort>("rent");
  const [picked, setPicked] = useState<{ city: string; index: number; fromList: boolean } | null>(null);
  const [shown, setShown] = useState(10);
  const city = cityById.get(search.cityId)!;
  const setSearch = (p: Partial<Search>) => update((s) => ({ ...s, search: { ...s.search, ...p } }));
  const setLimit = (p: Partial<Search["limits"]>) => setSearch({ limits: { ...search.limits, ...p } });

  const areas = useLoaded(city.id, () => loadAreas(city.id));
  const file = areas.value;
  const index = (id: string | undefined) => (file && id ? file.tracts.findIndex((t) => t.id === id) : -1);
  const saved = index(search.workplaces[city.id]);
  const workplace = saved >= 0 ? saved : index(file?.downtown);
  const times = useLoaded(`${file?.cityId}:${workplace}:${search.mode}`, () => (file ? loadTimes(file, workplace, search.mode) : Promise.resolve(null)));

  const results = useMemo(
    () => (file ? evaluateAreas(file.tracts, times.value, profile, search.limits) : []),
    [file, times.value, profile, search.limits],
  );
  // One row per neighborhood name: its best area under the current sort.
  const groups = useMemo(() => {
    const byName = new Map<string, { index: number; r: AreaResult; count: number }>();
    results.map((r, i) => ({ r, index: i })).filter(({ r }) => r.matches).sort((a, b) => compare[sort](a.r, b.r)).forEach(({ r, index: i }) => {
      const name = groupKey(r.area);
      const group = byName.get(name);
      if (group) group.count += 1; else byName.set(name, { index: i, r, count: 1 });
    });
    return [...byName.values()];
  }, [results, sort]);

  const matching = results.filter((r) => r.matches).length;
  const selected = picked?.city === city.id ? picked.index : null;
  const setWork = (id: string | null) => {
    const workplaces = { ...search.workplaces };
    if (id && id !== file?.downtown) workplaces[city.id] = id; else delete workplaces[city.id];
    setSearch({ workplaces });
  };
  const workName = file && (file.tracts[workplace]!.id === file.downtown ? "City Hall" : areaName(file.tracts[workplace]!));
  const failed = areas.failed || times.failed;
  const loading = !failed && (!file || !times.value);
  const { limits } = search;
  const usual = suggestedTravelMode(city);

  const filters = (
    <div className="grid gap-4">
      <SelectField label="City" value={city.id} onChange={(cityId) => { setSearch({ cityId }); setShown(10); }} options={dataset.cities.map((c) => [c.id, c.name] as const)} />
      {file && <WorkplaceField file={file} workplace={workplace} onPick={setWork} />}
      <SelectField label="You get there by" value={search.mode} onChange={(mode) => setSearch({ mode })} options={[["car", `Car${usual === "car" ? " (usual here)" : ""}`], ["transit", `Transit and walking${usual === "transit" ? " (usual here)" : ""}`]] as const} />
      <div className="grid grid-cols-2 gap-3">
        <NumberField label="Commute up to" suffix="min" optional max={240} value={limits.maxMinutes} placeholder="Any" onChange={(maxMinutes) => setLimit({ maxMinutes })} />
        <NumberField label="Rent up to" prefix="$" optional max={50_000} value={limits.maxRent} placeholder="Any" onChange={(maxRent) => setLimit({ maxRent })} />
      </div>
      <SelectField label="Home size" value={profile.bedrooms} onChange={(bedrooms) => update((s) => ({ ...s, profile: { ...s.profile, bedrooms } }))} options={[0, 1, 2, 3, 4].map((n) => [n, bedroomLabel(n)] as const)} />
      <SelectField label="Food stores nearby" value={limits.minGroceries ?? 0} onChange={(v) => setLimit({ minGroceries: v || undefined })} options={[[0, "Any"], [1, "At least 1"], [3, "At least 3"], [8, "At least 8"]] as const} />
      <SelectField label="Restaurants nearby" value={limits.minRestaurants ?? 0} onChange={(v) => setLimit({ minRestaurants: v || undefined })} options={[[0, "Any"], [10, "At least 10"], [40, "At least 40"], [100, "At least 100"]] as const} />
      <SelectField label="Transit nearby" value={limits.minDepartures ?? 0} onChange={(v) => setLimit({ minDepartures: v || undefined })} options={[[0, "Any"], [6, "Some: 6 an hour"], [30, "Good: 30 an hour"], [80, "Great: 80 an hour"]] as const} />
      <SelectField label="Parks and open land" value={limits.minGreen ?? 0} onChange={(v) => setLimit({ minGreen: v || undefined })} options={[[0, "Any"], [0.05, "At least 5% of land"], [0.1, "At least 10% of land"], [0.2, "At least 20% of land"]] as const} />
      <CheckField label={`Inside ${city.name} city limits`} checked={limits.cityOnly === true} onChange={(v) => setLimit({ cityOnly: v || undefined })} />
      <button type="button" className="justify-self-start min-h-8 text-sm text-soft underline hover:text-ink" onClick={() => setSearch({ limits: {} })}>Clear filters</button>
      <p className="border-t border-line pt-3 text-xs text-soft">Nearby means within half a mile, about a ten minute walk.</p>
    </div>
  );

  return (
    <main>
      <div className="bg-ink text-white">
        <div className="mx-auto max-w-[1400px] px-4 pb-8 pt-6 md:px-6 md:pb-10 md:pt-8" aria-live="polite">
          <h1 className="wide max-w-[24ch] text-3xl leading-[1.08] md:text-5xl" data-testid="area-verdict">
            {failed ? "The map data did not load."
              : loading ? `Finding places to live in ${city.name}.`
              : matching === 0 ? `Nothing around ${city.name} meets every filter.`
              : `${groups.length} ${groups.length === 1 ? "neighborhood fits" : "neighborhoods fit"} around ${city.name}.`}
          </h1>
          <p className="mt-3 max-w-[64ch] text-lg text-[#c9d6db]">
            {failed ? "Check your connection and try again."
              : loading ? "Loading rents, streets and timetables."
              : matching === 0 ? "Try a longer commute or a higher rent."
              : `${matching.toLocaleString("en-US")} of ${results.length.toLocaleString("en-US")} census areas in and around ${city.name} meet your filters${limits.maxMinutes ? `, each within ${limits.maxMinutes} minutes of ${workName}` : ""}.`}
          </p>
          {failed && <button type="button" className="btn mt-4 text-ink" onClick={() => { areas.retry(); times.retry(); }}>Try again</button>}
        </div>
      </div>
      <div className="mx-auto grid max-w-[1400px] gap-6 px-4 py-6 md:px-6 lg:grid-cols-[270px_minmax(0,1fr)]">
        <aside aria-label="Filters" className="lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:self-start lg:overflow-y-auto lg:pr-3">
          <details className="rounded bg-sheet p-4 lg:hidden">
            <summary className="cursor-pointer text-lg font-bold">City, workplace and filters</summary>
            <div className="mt-4">{filters}</div>
          </details>
          <div className="hidden lg:block">{filters}</div>
        </aside>

        <div className="min-w-0 rounded bg-sheet">
          <section aria-label="Map" className="p-4 md:p-6">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="wide text-2xl">Where to look</h2>
                <p className="mt-1 text-soft">Darker is better for you. Pick an area for its details.</p>
              </div>
              <div className="w-56"><SelectField label="Color shows" value={layer} onChange={setLayer} options={LAYERS.map((l) => [l, LAYER[l].label] as const)} /></div>
            </div>
            {file
              ? <AreaMap key={file.cityId} file={file} results={results} layer={layer} workplace={workplace} selected={selected} onSelect={(i) => setPicked({ city: city.id, index: i, fromList: false })} />
              : <div className="flex h-[420px] items-center justify-center rounded bg-ground text-soft md:h-[600px]">{failed ? "No map to show" : "Loading map"}</div>}
          </section>

          {selected !== null && results[selected] && times.value && (
            <Detail
              key={results[selected]!.area.id} r={results[selected]!} mode={search.mode} fromList={picked!.fromList} isWork={selected === workplace}
              onWork={() => setWork(results[selected]!.area.id)}
            />
          )}

          <section aria-label="Matching neighborhoods" className="border-t-8 border-ground p-4 md:p-6">
            <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
              <div>
                <h2 className="wide text-2xl">Neighborhoods that fit</h2>
                <p className="mt-1 max-w-[60ch] text-soft">Figures are for the best matching area in each, not the whole neighborhood.</p>
              </div>
              <div className="w-48"><SelectField label="Order by" value={sort} onChange={setSort} options={(Object.keys(SORTS) as Sort[]).map((s) => [s, SORTS[s]] as const)} /></div>
            </div>
            {groups.length === 0
              ? <p className="border-t border-line py-6 text-soft">{loading ? "Loading." : "No matches. Loosen a filter to see some."}</p>
              : (
                <ul data-testid="area-list">
                  {groups.slice(0, shown).map(({ r, index: i, count }) => (
                    <li key={r.area.id} className="border-t border-line">
                      <button
                        type="button" aria-pressed={selected === i} onClick={() => setPicked({ city: city.id, index: i, fromList: true })}
                        className="num grid w-full grid-cols-[minmax(0,1fr)_auto_auto] items-baseline gap-x-4 py-2.5 text-left hover:bg-ground aria-pressed:bg-ground md:grid-cols-[minmax(0,1fr)_7rem_6rem_9rem_8rem]"
                      >
                        <span><span className="font-semibold">{areaName(r.area)}</span><span className="block text-sm text-soft">{townOf(r.area) ?? "Outside a town"}{count > 1 ? `, ${count} matching areas` : ""}</span></span>
                        <span className="text-right font-semibold">{rentText(r)}{r.basis === "l" && <span className="block text-xs font-normal text-soft">likely subsidized</span>}</span>
                        <span className="text-right">{minutesText(r)}</span>
                        <span className="hidden text-right text-sm text-soft md:block">{r.area.restaurants} restaurants</span>
                        <span className="hidden text-right text-sm text-soft md:block">{pct(r.area.green)} open land</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            {groups.length > shown && <button type="button" className="btn mt-4" onClick={() => setShown((n) => n + 20)}>Show more</button>}
            <div className="mt-6 max-w-[70ch] border-t border-line pt-4 text-sm text-soft">
              <p>These are estimates for comparing areas, not listings. Commutes assume a weekday morning rush. Neighborhood names mark the closest named place, not an official boundary.</p>
              {file && <p className="mt-2">Timetables from {file.timetables.join(", ")}. Map and places from Overture Maps {file.overture} and <a className="underline" href="https://www.openstreetmap.org/copyright">© OpenStreetMap contributors</a>. <Link className="underline" href="/method/#neighborhoods">How this works</Link></p>}
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
