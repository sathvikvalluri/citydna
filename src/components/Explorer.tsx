"use client";
import Link from "next/link";
import { useState } from "react";
import { FACTOR_IDS, MIN_COVERAGE, reasons, type FactorId, type LimitId, type Ranked, type WeatherTaste } from "@/engine";
import { usd } from "@/lib/format";
import { FACTOR_TEXT, factorSentence, IMPORTANCE, LIMIT_TEXT, WEATHER_TEXT } from "@/lib/factors";
import { defaultSalary, rankAll } from "@/lib/model";
import { DEFAULT_PREFERENCES, newOffer, useScenario, type Preferences } from "@/lib/scenario";
import { AboutYou } from "./AboutYou";
import { CityMap } from "./CityMap";
import { Sway } from "./Sway";
import { CheckField, NumberField, SelectField, Slider } from "./inputs";

const inPlay = (r: Ranked) => r.broken.length === 0 && r.coverage >= MIN_COVERAGE;
const list = (words: string[]) => (words.length < 2 ? words.join("") : `${words.slice(0, -1).join(", ")} and ${words.at(-1)}`);

function Verdict({ ranked, weighted }: { ranked: Ranked[]; weighted: boolean }) {
  const [best, next] = ranked.filter(inPlay);
  let title: string;
  let detail: string;
  if (!weighted) {
    title = "Tell us what matters to you.";
    detail = "Every slider is at Ignore, so there is nothing to rank yet.";
  } else if (!best) {
    title = "No city meets every limit.";
    const counts = new Map<LimitId, number>();
    for (const r of ranked) for (const id of r.broken) counts.set(id, (counts.get(id) ?? 0) + 1);
    const [top] = [...counts].sort((a, b) => b[1] - a[1]);
    detail = top ? `Most cities drop out because: ${LIMIT_TEXT[top[0]]}. Try loosening that one.` : "Too little data to rank these cities.";
  } else {
    title = next && best.score - next.score < 2 ? `${best.city.name} and ${next.city.name} fit you about equally.` : `${best.city.name} fits you best.`;
    const why = reasons(best).for.map((f) => FACTOR_TEXT[f.id].label.toLowerCase());
    detail = `It scores ${Math.round(best.score)} out of 100${why.length ? `, mostly on ${list(why)}` : ""}.${next ? ` ${next.city.name} is next at ${Math.round(next.score)}.` : ""}`;
  }
  return (
    <div aria-live="polite">
      <h1 className="wide max-w-[24ch] text-3xl leading-[1.08] md:text-5xl" data-testid="best-city">{title}</h1>
      <p className="mt-3 max-w-[64ch] text-lg text-[#c9d6db]">{detail}</p>
    </div>
  );
}

function Why({ r }: { r: Ranked }) {
  return (
    <div className="pb-5 pt-2">
      <table className="num w-full text-sm">
        <thead className="sr-only"><tr><th>Factor</th><th>Figure</th><th>Position among the ten cities</th></tr></thead>
        <tbody>
          {[...r.factors].sort((a, b) => b.weight - a.weight).map((f) => (
            <tr key={f.id} className={`border-b border-line align-top ${f.weight === 0 ? "text-soft" : ""}`}>
              <th scope="row" className="w-[34%] py-1.5 pr-2 text-left font-semibold">
                {FACTOR_TEXT[f.id].label}
                {f.weight === 0 && <span className="font-normal"> (ignored)</span>}
              </th>
              <td className="py-1.5 pr-3">{f.value === null ? "No data, counted as average" : factorSentence(f.id, f.value)}</td>
              <td className="w-[22%] min-w-20 py-1.5">
                <span className="relative mt-2 block h-[3px] rounded bg-line">
                  <span className="sr-only">{Math.round(f.score * 100)} of 100</span>
                  <span aria-hidden className="absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white" style={{ left: `${f.score * 100}%`, background: f.weight === 0 || f.value === null ? "#8a9ba2" : "#257de0" }} />
                </span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-sm text-soft">
        Dots further right are better for you.
        {r.coverage < 1 && ` Data covers ${Math.round(r.coverage * 100)}% of what you weighted, so the score could be ${Math.round(r.range[0])} to ${Math.round(r.range[1])}.`}
      </p>
    </div>
  );
}

export function Explorer() {
  const { scenario, update } = useScenario();
  const { preferences: prefs, profile, offers } = scenario;
  const [layer, setLayer] = useState<FactorId | "match">("match");
  const [picked, setPicked] = useState<string | null>(null);

  const ranked = rankAll(scenario);
  const weighted = Object.values(prefs.weights).some((w) => w > 0);
  const selected = picked ?? ranked[0]!.city.id;
  const fallback = defaultSalary(scenario);
  const setPrefs = (p: Partial<Preferences>) => update((s) => ({ ...s, preferences: { ...s.preferences, ...p } }));
  const setLimit = <K extends LimitId>(id: K, v: Preferences["limits"][K]) =>
    setPrefs({ limits: { ...prefs.limits, [id]: v === false ? undefined : v } });
  const active = Object.values(prefs.limits).filter((v) => v !== undefined).length;

  const place = new Map(ranked.filter(inPlay).map((r, i) => [r.city.id, i + 1]));
  const points = ranked.map((r) => {
    const factor = layer === "match" ? null : r.factors.find((f) => f.id === layer)!;
    return {
      ranked: r, rank: place.get(r.city.id) ?? null,
      score: factor ? factor.score : r.score / 100,
      text: !factor ? `${Math.round(r.score)} of 100` : factor.value === null ? "No data" : FACTOR_TEXT[factor.id].format(factor.value),
    };
  });

  const addOffer = (cityId: string) => update((s) => {
    const id = "abcdefgh".split("").find((x) => !s.offers.some((o) => o.id === x))!;
    return { ...s, offers: [...s.offers, newOffer(id, cityId, prefs.salaryElsewhere ?? fallback)] };
  });

  const sliders = (
    <div className="grid gap-3">
      {FACTOR_IDS.map((id) => (
        <div key={id}>
          <Slider
            label={FACTOR_TEXT[id].label} min={0} max={5} step={1} value={prefs.weights[id]} display={IMPORTANCE[Math.round(prefs.weights[id])]!}
            onChange={(v) => setPrefs({ weights: { ...prefs.weights, [id]: v } })}
          />
          {id === "weather" && prefs.weights.weather > 0 && (
            <SelectField
              label="Good weather means" value={prefs.weather} onChange={(weather) => setPrefs({ weather })}
              options={(Object.keys(WEATHER_TEXT) as WeatherTaste[]).map((t) => [t, WEATHER_TEXT[t]] as const)}
            />
          )}
        </div>
      ))}
      <button type="button" className="justify-self-start min-h-8 text-sm text-soft underline hover:text-ink" onClick={() => setPrefs({ weights: DEFAULT_PREFERENCES.weights, weather: DEFAULT_PREFERENCES.weather })}>
        Reset sliders
      </button>
      <details className="border-t border-line pt-3">
        <summary className="cursor-pointer text-sm font-semibold">Your budget details</summary>
        <div className="mt-3"><AboutYou profile={profile} onChange={(p) => update((s) => ({ ...s, profile: { ...s.profile, ...p } }))} /></div>
      </details>
    </div>
  );

  return (
    <main>
      <div className="bg-ink text-white">
        <div className="mx-auto max-w-[1400px] px-4 pb-8 pt-6 md:px-6 md:pb-10 md:pt-8"><Verdict ranked={ranked} weighted={weighted} /></div>
      </div>
      <div className="mx-auto grid max-w-[1400px] gap-6 px-4 py-6 md:px-6 lg:grid-cols-[270px_minmax(0,1fr)]">
        <aside aria-label="What matters to you" className="lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:self-start lg:overflow-y-auto lg:pr-3">
          <details className="rounded bg-sheet p-4 lg:hidden">
            <summary className="cursor-pointer text-lg font-bold">What matters to you</summary>
            <div className="mt-4">{sliders}</div>
          </details>
          <div className="hidden lg:block">
            <h2 className="mb-3 text-lg font-bold">What matters to you</h2>
            {sliders}
          </div>
        </aside>

        <div className="min-w-0 rounded bg-sheet">
          <section aria-label="Limits" className="p-4 md:p-6">
            <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="wide text-2xl">Must-haves</h2>
              {active > 0
                ? <button type="button" className="min-h-8 text-sm text-soft underline hover:text-ink" onClick={() => setPrefs({ limits: {} })}>Clear {active === 1 ? "1 limit" : `${active} limits`}</button>
                : <p className="text-sm text-soft">Optional. A city that misses one is set aside, whatever its score.</p>}
            </div>
            <div className="grid grid-cols-2 items-end gap-x-4 gap-y-3 md:grid-cols-4">
              <NumberField label="Rent up to" prefix="$" optional max={50_000} value={prefs.limits.maxMonthlyRent} placeholder="Any" onChange={(v) => setLimit("maxMonthlyRent", v)} />
              <NumberField label="Yearly cash left, at least" prefix="$" optional value={prefs.limits.minLeftoverAnnual} placeholder="Any" onChange={(v) => setLimit("minLeftoverAnnual", v)} />
              <NumberField label="Commute up to" suffix="min" optional max={240} value={prefs.limits.maxCommuteMinutes} placeholder="Any" onChange={(v) => setLimit("maxCommuteMinutes", v)} />
              <SelectField
                label="City size" value={`${prefs.limits.minPopulation ?? 0}-${prefs.limits.maxPopulation ?? 0}`}
                onChange={(v) => {
                  const [min, max] = v.split("-").map(Number);
                  setPrefs({ limits: { ...prefs.limits, minPopulation: min || undefined, maxPopulation: max || undefined } });
                }}
                options={[["0-0", "Any"], ["0-1000000", "Under 1 million"], ["1000000-3000000", "1 to 3 million"], ["3000000-0", "Over 3 million"]] as const}
              />
              <SelectField
                label="Days over 90°F" value={prefs.limits.maxHotDays ?? -1} onChange={(v) => setLimit("maxHotDays", v < 0 ? undefined : v)}
                options={[[-1, "Any"], [20, "20 a year at most"], [50, "50 a year at most"], [125, "125 a year at most"]] as const}
              />
              <SelectField
                label="Freezing nights" value={prefs.limits.maxFreezingNights ?? -1} onChange={(v) => setLimit("maxFreezingNights", v < 0 ? undefined : v)}
                options={[[-1, "Any"], [15, "15 a year at most"], [40, "40 a year at most"], [100, "100 a year at most"]] as const}
              />
              <CheckField label="Easy without a car" checked={prefs.limits.carFree === true} onChange={(v) => setLimit("carFree", v)} />
              <CheckField label="Major international airport" checked={prefs.limits.internationalAirport === true} onChange={(v) => setLimit("internationalAirport", v)} />
            </div>
          </section>

          <section aria-label="Map" className="border-t-8 border-ground p-4 md:p-6">
            <div className="mb-2 flex flex-wrap items-end justify-between gap-3">
              <h2 className="wide text-2xl">On the map</h2>
              <div className="w-56">
                <SelectField label="Color shows" value={layer} onChange={setLayer} options={[["match", "Overall fit"], ...FACTOR_IDS.map((id) => [id, FACTOR_TEXT[id].label] as const)] as const} />
              </div>
            </div>
            <CityMap points={points} selected={selected} onSelect={setPicked} layer={layer === "match" ? "Overall fit" : FACTOR_TEXT[layer].label} />
          </section>

          <section aria-label="Ranking" className="border-t-8 border-ground p-4 md:p-6">
            <div className="mb-4 flex flex-wrap items-end justify-between gap-4">
              <div>
                <h2 className="wide text-2xl">Your ranking</h2>
                <p className="mt-1 max-w-[60ch] text-soft">Cities with an offer use that salary. The rest use the pay you set here.</p>
              </div>
              <div className="w-44">
                <NumberField label="Pay in other cities" prefix="$" optional value={prefs.salaryElsewhere} placeholder={fallback.toLocaleString("en-US")} onChange={(salaryElsewhere) => setPrefs({ salaryElsewhere })} />
              </div>
            </div>
            <ol data-testid="ranking">
              {ranked.map((r) => {
                const { city } = r;
                const rank = place.get(city.id);
                const open = selected === city.id;
                const why = reasons(r);
                const hasOffer = offers.some((o) => o.cityId === city.id);
                return (
                  <li key={city.id} className="border-t border-line">
                    <button type="button" aria-expanded={open} onClick={() => setPicked(city.id)} className={`grid w-full grid-cols-[2rem_minmax(0,1fr)_3rem] items-center gap-x-3 py-3 text-left ${rank ? "" : "text-soft"}`}>
                      <span className="wide num text-xl">{rank ?? "–"}</span>
                      <span className="min-w-0">
                        <span className="flex flex-wrap items-baseline gap-x-2">
                          <span className="text-lg font-bold">{city.name}</span>
                          <span className="text-sm text-soft">{usd(r.offer.salary)}{hasOffer ? " offer" : " assumed"}</span>
                        </span>
                        <span aria-hidden className="mt-1 block h-2 rounded bg-ground"><span className="morph block h-2 rounded" style={{ width: `${r.score}%`, background: rank ? "#257de0" : "#a9b6bc" }} /></span>
                        <span className="mt-1 block text-sm text-soft">
                          {r.broken.length > 0
                            ? `Set aside: ${r.broken.map((id) => LIMIT_TEXT[id]).join(", ")}.`
                            : r.coverage < MIN_COVERAGE && weighted
                              ? "Not ranked: too little data on what you picked."
                              : [
                                  why.for.length ? `Good for ${list(why.for.map((f) => FACTOR_TEXT[f.id].label.toLowerCase()))}.` : "",
                                  why.against.length ? `Weaker on ${list(why.against.map((f) => FACTOR_TEXT[f.id].label.toLowerCase()))}.` : "",
                                ].join(" ") || "Close to the middle on everything you picked."}
                        </span>
                      </span>
                      <span className="wide num text-right text-xl">{Math.round(r.score)}</span>
                    </button>
                    {open && (
                      <div className="pl-0 sm:pl-11">
                        <Why r={r} />
                        {!hasOffer && offers.length < 4 && (
                          <p className="pb-5"><Link href="/" className="btn inline-flex items-center" onClick={() => addOffer(city.id)}>Compare {city.name} in detail</Link></p>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ol>
            <p className="mt-4 max-w-[70ch] text-sm text-soft">
              Each factor is placed between the best and worst of these ten cities, then averaged using your sliders. Figures cover whole cities or metro areas, not neighborhoods. <Link href="/method" className="underline">How scores work</Link>
            </p>
          </section>

          {weighted && ranked.some(inPlay) && (
            <section aria-label="What sways your ranking" className="border-t-8 border-ground p-4 md:p-6">
              <Sway ranked={ranked.filter(inPlay)} weights={prefs.weights} />
            </section>
          )}
        </div>
      </div>
    </main>
  );
}
