"use client";
import { useState } from "react";
import { breakEvenSalary, computeBudget, equivalentSalary, type EquivalencyMetric } from "@/engine";
import { usd, usdShort } from "@/lib/format";
import { BANDS, contextFor, type Evaluated } from "@/lib/model";
import type { Scenario } from "@/lib/scenario";
import { SelectField, Slider } from "./inputs";

const W = 640;
const H = 300;
const PAD = { left: 58, right: 28, top: 24, bottom: 40 };

export function Equivalency({ scenario, items, names }: { scenario: Scenario; items: Evaluated[]; names: string[] }) {
  const [fromId, setFromId] = useState(items[0]!.offer.id);
  const [toId, setToId] = useState(items.at(-1)!.offer.id);
  const [metric, setMetric] = useState<EquivalencyMetric>("leftover");
  const [override, setOverride] = useState<{ id: string; salary: number } | null>(null);

  const fi = Math.max(0, items.findIndex((i) => i.offer.id === fromId));
  let ti = items.findIndex((i) => i.offer.id === toId);
  if (ti < 0 || ti === fi) ti = items.findIndex((_, i) => i !== fi);
  if (ti < 0) return <p className="text-soft">Add a second offer to compare salaries between cities.</p>;

  const from = items[fi]!;
  const to = items[ti]!;
  const ctx = contextFor(scenario);
  const { profile } = scenario;
  const fromSalary = override?.id === from.offer.id ? override.salary : from.offer.salary;
  const fromBudget = computeBudget({ ...from.offer, salary: fromSalary }, profile, from.city, ctx);
  const result = equivalentSalary(fromBudget, metric, to.offer, profile, to.city, ctx);
  const breakEven = breakEvenSalary(to.offer, profile, to.city, ctx);
  const options = items.map((i, n) => [i.offer.id, names[n]!] as const);
  const target = fromBudget[metric];
  const gap = result.status === "solved" ? to.offer.salary - result.salary : 0;
  const metricWord = metric === "leftover" ? "left over" : "saved, with 401(k)";

  const maxX = Math.ceil((Math.max(to.offer.salary, result.status === "solved" ? result.salary : 0, fromSalary) * 1.25) / 50_000) * 50_000;
  const minX = 20_000;
  const xs = Array.from({ length: 61 }, (_, i) => minX + ((maxX - minX) * i) / 60);
  const valueAt = (salary: number) => computeBudget({ ...to.offer, salary }, profile, to.city, ctx)[metric];
  const ys = xs.map(valueAt);
  const yMin = Math.min(...ys, target, 0);
  const yMax = Math.max(...ys, target);
  const x = (v: number) => PAD.left + ((v - minX) / (maxX - minX)) * (W - PAD.left - PAD.right);
  const y = (v: number) => H - PAD.bottom - ((v - yMin) / (yMax - yMin || 1)) * (H - PAD.top - PAD.bottom);
  const yStep = [10_000, 20_000, 25_000, 50_000, 100_000, 250_000, 500_000, 1_000_000].find((s) => (yMax - yMin) / s <= 5) ?? 1_000_000;
  const yTicks = Array.from({ length: 12 }, (_, i) => (Math.ceil(yMin / yStep) + i) * yStep).filter((v) => v <= yMax);
  const xStep = maxX > 400_000 ? Math.ceil(maxX / 5 / 50_000) * 50_000 : maxX > 200_000 ? 100_000 : 50_000;
  const xTicks = Array.from({ length: 10 }, (_, i) => (i + 1) * xStep).filter((v) => v <= maxX);

  const differences = result.status === "solved"
    ? BANDS.filter((b) => b.key !== "left").map((b) => ({ band: b, delta: b.value(result.budget) - b.value(fromBudget) })).filter((d) => Math.abs(d.delta) >= 1)
    : [];

  return (
    <div className="grid gap-8 xl:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <div>
        <h2 className="wide text-2xl">What would match it?</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <SelectField label="Live the way I would in" value={from.offer.id} onChange={(v) => { setFromId(v); if (v === to.offer.id) setToId(from.offer.id); }} options={options} />
          <SelectField label="but move to" value={to.offer.id} onChange={(v) => { setToId(v); if (v === from.offer.id) setFromId(to.offer.id); }} options={options} />
        </div>
        <div className="mt-4">
          <Slider
            label={`Salary in ${names[fi]}`} min={30_000} max={Math.max(300_000, from.offer.salary)} step={1_000} value={Math.max(30_000, fromSalary)}
            display={usd(fromSalary)} onChange={(salary) => setOverride({ id: from.offer.id, salary })}
          />
        </div>
        <div className="mt-2">
          <SelectField
            label="Keep the same" value={metric} onChange={setMetric}
            options={[["leftover", "Cash left over after living costs"], ["totalSavings", "Total savings, including 401(k) and match"]] as const}
          />
        </div>
        <div aria-live="polite" className="mt-6 border-l-8 border-mark pl-4">
          {result.status === "solved" ? (
            <>
              <p className="wide num text-4xl" data-testid="equivalent-salary">{usd(result.salary)}</p>
              <p className="mt-1">
                in {names[ti]} leaves the same {usd(target)} a year as {usd(fromSalary)} in {names[fi]}.{" "}
                {Math.abs(gap) < 500
                  ? "Your offer is about even."
                  : <>Your {names[ti]} offer is <strong>{usd(Math.abs(gap))} {gap > 0 ? "above" : "below"}</strong> that.</>}
              </p>
            </>
          ) : (
            <p>No salary under {usd(result.limit)} in {names[ti]} matches this.</p>
          )}
        </div>
        {breakEven.status === "solved" && (
          <p className="mt-4 text-soft">
            To cover your living costs and save {usd(profile.monthlySavingsGoal)} a month in {names[ti]}, you need at least {usd(breakEven.salary)}.
          </p>
        )}
      </div>

      <div>
        <figure>
          <figcaption className="text-sm font-semibold">Yearly amount {metricWord} in {names[ti]}, by salary</figcaption>
          <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 w-full" role="img" aria-label={result.status === "solved" ? `The curve for ${names[ti]} reaches ${usd(target)} at a salary of ${usd(result.salary)}.` : "No matching salary."}>
            {yTicks.map((t) => (
              <g key={t}>
                <line x1={PAD.left} x2={W - PAD.right} y1={y(t)} y2={y(t)} stroke={t === 0 ? "#4d626b" : "#cbd5d9"} />
                <text x={PAD.left - 8} y={y(t) + 5} textAnchor="end" fontSize="14" fill="#4d626b">{usdShort(t)}</text>
              </g>
            ))}
            {xTicks.map((t) => <text key={t} x={x(t)} y={H - 14} textAnchor="middle" fontSize="14" fill="#4d626b">{usdShort(t)}</text>)}
            <line x1={PAD.left} x2={W - PAD.right} y1={y(target)} y2={y(target)} stroke="#4d626b" strokeWidth="1.5" strokeDasharray="6 4" />
            <text x={PAD.left + 6} y={y(target) - 8} fontSize="14" fontWeight="600" fill="#14262d">{names[fi]}: {usd(target)}</text>
            <path d={ys.map((v, i) => `${i ? "L" : "M"}${x(xs[i]!)},${y(v)}`).join("")} fill="none" stroke="#257de0" strokeWidth="2.5" strokeLinejoin="round" />
            <circle cx={x(Math.max(minX, to.offer.salary))} cy={y(valueAt(Math.max(minX, to.offer.salary)))} r="6" fill="#fff" stroke="#14262d" strokeWidth="2" />
            {result.status === "solved" && result.salary >= minX && (
              <>
                <line x1={x(result.salary)} x2={x(result.salary)} y1={y(target)} y2={H - PAD.bottom} stroke="#14262d" />
                <circle cx={x(result.salary)} cy={y(target)} r="7" fill="#f2a600" stroke="#14262d" strokeWidth="2" />
              </>
            )}
          </svg>
          <p className="flex flex-wrap gap-x-5 text-sm text-soft">
            <span><span aria-hidden className="mr-1.5 inline-block h-3 w-3 rounded-full border-2 border-ink bg-mark align-[-1px]" />Matching salary</span>
            <span><span aria-hidden className="mr-1.5 inline-block h-3 w-3 rounded-full border-2 border-ink bg-white align-[-1px]" />Your {names[ti]} offer</span>
          </p>
        </figure>
        {result.status === "solved" && differences.length > 0 && (
          <div className="mt-6">
            <h3 className="font-semibold">Where the {usd(Math.abs(result.salary - fromSalary))} difference comes from</h3>
            <ul className="num mt-2">
              {differences.map(({ band, delta }) => (
                <li key={band.key} className="flex justify-between gap-4 border-b border-line py-1.5">
                  <span className="flex items-center gap-2"><span aria-hidden className="h-3.5 w-3.5 rounded-[2px]" style={{ background: band.color }} />{band.label}</span>
                  <span>{delta > 0 ? "+" : "-"}{usd(Math.abs(delta))}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
