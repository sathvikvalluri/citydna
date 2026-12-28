"use client";
import { oneTimeNet, project } from "@/engine";
import { pct, usd, usdShort } from "@/lib/format";
import { contextFor, type Evaluated } from "@/lib/model";
import type { Scenario } from "@/lib/scenario";
import { Slider } from "./inputs";

type Growth = Scenario["growth"];

export function Outlook({ scenario, items, names, onChange }: { scenario: Scenario; items: Evaluated[]; names: string[]; onChange: (g: Partial<Growth>) => void }) {
  const ctx = contextFor(scenario);
  const { growth, profile } = scenario;
  const runs = items.map(({ offer, city }) => project(offer, profile, city, ctx, growth, 10));
  const all = runs.flatMap((r) => r.map((y) => y.cumulativeReal));
  const top = Math.max(...all, 1);
  const bottom = Math.min(...all, 0);
  const plot = 180;
  const px = (v: number) => (Math.abs(v) / (top - bottom)) * plot;
  const zero = px(bottom);
  const oneTime = items.map(({ offer, city }) => oneTimeNet(offer, profile, city, ctx));
  const row = (label: string, key: "salaryGrowth" | "rentGrowth" | "inflation" | "investmentReturn", max: number) => (
    <Slider label={label} min={0} max={max} step={0.005} value={growth[key]} display={pct(growth[key], 1)} onChange={(v) => onChange({ [key]: v })} />
  );
  return (
    <div>
      <h2 className="wide text-2xl">Savings over ten years</h2>
      <p className="mt-1 max-w-[70ch] text-soft">Everything you would have put away, 401(k) and match included, in today&rsquo;s dollars. All panels share one scale.</p>
      <div className="mt-4 grid gap-x-8 gap-y-2 sm:grid-cols-2 xl:grid-cols-4">
        {row("Raises a year", "salaryGrowth", 0.1)}
        {row("Rent growth", "rentGrowth", 0.1)}
        {row("Inflation", "inflation", 0.08)}
        {row("Investment return", "investmentReturn", 0.1)}
      </div>
      <div className="mt-6 grid gap-x-8 gap-y-8 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(200px,1fr))]">
        {runs.map((run, i) => (
          <figure key={items[i]!.offer.id} className="min-w-0">
            <figcaption className="font-semibold">{names[i]}</figcaption>
            <div className="relative mt-3 flex gap-1" style={{ height: plot }}>
              {run.map((y) => {
                const label = y.year === 1 || y.year === 5 || y.year === 10;
                const h = px(y.cumulativeReal);
                const negative = y.cumulativeReal < 0;
                return (
                  <div key={y.year} className="group relative flex-1" title={`Year ${y.year}: ${usd(y.cumulativeReal)}`}>
                    <div
                      className="morph absolute inset-x-0"
                      style={{ height: Math.max(1, h), bottom: negative ? zero - h : zero, background: negative ? "#b3261e" : "#f2a600", opacity: label ? 1 : 0.5, borderRadius: negative ? "0 0 3px 3px" : "3px 3px 0 0" }}
                    />
                  </div>
                );
              })}
              <div aria-hidden className="absolute inset-x-0 border-t border-ink" style={{ bottom: zero }} />
            </div>
            <div aria-hidden className="num mt-2 grid grid-cols-3">
              {[0, 4, 9].map((n, k) => (
                <p key={n} className={["text-left", "text-center", "text-right"][k]}>
                  <span className="block text-xs text-soft">Year {n + 1}</span>
                  <span className="font-semibold">{usdShort(run[n]!.cumulativeReal)}</span>
                </p>
              ))}
            </div>
            <div className="sr-only"><table>
              <caption>{names[i]}, cumulative savings in today&rsquo;s dollars</caption>
              <tbody>{run.map((y) => <tr key={y.year}><th scope="row">Year {y.year}</th><td>{usd(y.cumulativeReal)}</td></tr>)}</tbody>
            </table></div>
            {Math.abs(oneTime[i]!) >= 1 && (
              <p className="mt-2 text-sm text-soft">Year 1 includes {usd(oneTime[i]!)} from your bonus and move, after tax.</p>
            )}
          </figure>
        ))}
      </div>
    </div>
  );
}
