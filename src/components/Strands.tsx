"use client";
import { useState } from "react";
import { usd } from "@/lib/format";
import { BANDS, type Evaluated } from "@/lib/model";

const BAR = 44;
const GAP = 46;
const HEAD = 30;

/**
 * Each offer is a strip as long as its gross pay, on one shared dollar scale, cut
 * into where the money goes. Ribbons join the same band in neighboring offers.
 */
export function Strands({ items, names, title = "Where the money goes", children }: {
  items: Evaluated[]; names: string[]; title?: string; children?: React.ReactNode;
}) {
  const [active, setActive] = useState<string>("left");
  const [monthly, setMonthly] = useState(true);
  const per = monthly ? 12 : 1;
  const money = (n: number) => usd(n / per);

  const scaleMax = Math.max(1, ...items.map(({ budget: b }) => Math.max(b.gross, b.gross - b.leftover)));
  const strips = items.map(({ budget }) => {
    let x = 0;
    return BANDS.map((band) => {
      const value = band.value(budget);
      const width = (Math.max(0, value) / scaleMax) * 100;
      const segment = { band, value, x, width };
      x += width;
      return segment;
    });
  });
  const rowTop = (i: number) => HEAD + i * (BAR + GAP);
  const height = rowTop(items.length - 1) + BAR;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="wide text-2xl">{title}</h2>
          <p className="mt-1 max-w-[62ch] text-soft">{children ?? "Strips share one scale, so a longer strip is a bigger salary. Pick a row or a band to trace it across offers."}</p>
        </div>
        <div role="group" aria-label="Show amounts" className="flex">
          {[true, false].map((m) => (
            <button
              key={String(m)} type="button" aria-pressed={monthly === m} onClick={() => setMonthly(m)}
              className={`min-h-10 border border-ink px-3 text-sm font-semibold first:rounded-l last:rounded-r ${monthly === m ? "bg-ink text-white" : "bg-white"}`}
            >
              {m ? "Monthly" : "Yearly"}
            </button>
          ))}
        </div>
      </div>

      <div className="relative" style={{ height }} data-testid="strands">
        <svg aria-hidden className="absolute inset-0 h-full w-full" viewBox={`0 0 100 ${height}`} preserveAspectRatio="none">
          {strips.slice(0, -1).map((strip, i) =>
            strip.map((s, j) => {
              const t = strips[i + 1]![j]!;
              const y1 = rowTop(i) + BAR;
              const y2 = rowTop(i + 1);
              if (s.width + t.width === 0) return null;
              return (
                <path
                  key={`${i}-${s.band.key}`} fill={s.band.color} opacity={active === s.band.key ? 0.5 : 0.1}
                  d={`M${s.x},${y1} L${s.x + s.width},${y1} C${s.x + s.width},${y1 + GAP / 2} ${t.x + t.width},${y2 - GAP / 2} ${t.x + t.width},${y2} L${t.x},${y2} C${t.x},${y2 - GAP / 2} ${s.x},${y1 + GAP / 2} ${s.x},${y1} Z`}
                />
              );
            }),
          )}
        </svg>
        {items.map(({ budget }, i) => (
          <div key={i}>
            <p className="absolute left-0 flex w-full items-baseline gap-2 whitespace-nowrap" style={{ top: rowTop(i) - 27 }}>
              <span className="bg-white pr-1 font-semibold">{names[i]}</span>
              <span className="num bg-white px-1 text-sm text-soft">{money(budget.gross)} gross{monthly ? " a month" : ""}</span>
            </p>
            {strips[i]!.map((s) => s.width > 0 && (
              <button
                key={s.band.key} type="button" tabIndex={-1} title={`${s.band.label}: ${money(s.value)}`}
                aria-label={`${names[i]}, ${s.band.label}: ${money(s.value)}`}
                onClick={() => setActive(s.band.key)} onMouseEnter={() => setActive(s.band.key)}
                className="morph absolute"
                style={{ top: rowTop(i), height: BAR, left: `${s.x}%`, width: `${s.width}%`, background: s.band.color, borderRight: "2px solid #fff", opacity: active === s.band.key ? 1 : 0.62 }}
              />
            ))}
            {budget.leftover < 0 && (
              <div
                aria-hidden className="absolute border-l-2 border-short"
                style={{
                  top: rowTop(i) - 4, height: BAR + 8, left: `${(budget.gross / scaleMax) * 100}%`, width: `${(-budget.leftover / scaleMax) * 100}%`,
                  background: "repeating-linear-gradient(135deg, #b3261ecc 0 3px, transparent 3px 8px)",
                }}
              />
            )}
          </div>
        ))}
      </div>

      <div className="mt-6 overflow-x-auto">
        <table className="num w-full border-collapse text-left text-sm sm:text-base">
          <caption className="sr-only">Budget by category, {monthly ? "monthly" : "yearly"}</caption>
          <thead>
            <tr className="border-b-2 border-ink text-sm">
              <th scope="col" className="py-2 pr-2 font-semibold">Per {monthly ? "month" : "year"}</th>
              {names.map((n, i) => <th key={i} scope="col" className="py-2 pl-1 pr-1 text-right align-bottom font-semibold sm:px-2">{n}</th>)}
            </tr>
          </thead>
          <tbody>
            {BANDS.map((band) => {
              const on = active === band.key;
              const values = items.map(({ budget }) => band.value(budget));
              if (values.every((v) => v === 0)) return null;
              return [
                <tr key={band.key} className={`border-b border-line ${on ? "bg-ground" : ""} ${band.key === "left" ? "font-bold sm:text-lg" : "font-normal"}`} onMouseEnter={() => setActive(band.key)}>
                  <th scope="row" className="p-0" style={{ fontWeight: "inherit" }}>
                    <button type="button" aria-expanded={band.parts ? on : undefined} onClick={() => setActive(band.key)} className="flex min-h-10 w-full items-center gap-2 px-1 text-left leading-tight">
                      <span aria-hidden className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4 rounded-[2px]" style={{ background: band.color }} />
                      {band.label}
                    </button>
                  </th>
                  {values.map((v, i) => (
                    <td key={i} className={`px-1 text-right sm:px-2 ${v < 0 ? "text-short" : ""}`}>
                      {v < 0 ? `${money(-v)} short` : money(v)}
                    </td>
                  ))}
                </tr>,
                ...(on ? band.parts ?? [] : []).map((part) => {
                  const partValues = items.map(({ budget }) => part.value(budget));
                  if (partValues.every((v) => v === 0)) return null;
                  return (
                    <tr key={`${band.key}-${part.label}`} className="bg-ground text-sm text-soft">
                      <th scope="row" className="py-1.5 pl-6 font-normal sm:pl-7">{part.label}</th>
                      {partValues.map((v, i) => <td key={i} className="px-1 text-right sm:px-2">{money(v)}</td>)}
                    </tr>
                  );
                }),
              ];
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
