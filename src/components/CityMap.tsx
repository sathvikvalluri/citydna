"use client";
import type { Ranked } from "@/engine";
import { usMap } from "@/lib/dataset";

// Light to dark in one hue: a darker dot always means a better fit.
const STEPS = ["#cfe2f7", "#9cc5f0", "#64a3e6", "#257de0", "#1559a6", "#0c3767"];
export const stepColor = (score: number) => STEPS[Math.min(STEPS.length - 1, Math.max(0, Math.floor(score * STEPS.length)))]!;

// Label side, chosen so nearby cities do not overlap.
const LABEL: Record<string, "left" | "right" | "below"> = {
  boston: "left", chicago: "left", "new-york": "below", austin: "left", seattle: "right", "san-francisco": "right",
};

export interface MapPoint {
  ranked: Ranked;
  rank: number | null;
  /** 0 to 1, drives the color. */
  score: number;
  text: string;
}

interface Props {
  points: MapPoint[];
  selected: string;
  onSelect: (id: string) => void;
  /** Names what the color shows, for the legend. */
  layer: string;
}

export function CityMap({ points, selected, onSelect, layer }: Props) {
  return (
    <figure>
      <svg viewBox={`0 0 ${usMap.width} ${usMap.height}`} className="w-full" role="group" aria-label={`Map of cities colored by ${layer.toLowerCase()}`}>
        <g aria-hidden fill="#e1e8eb" stroke="#fff" strokeWidth="1.5" strokeLinejoin="round">
          {usMap.states.map((s) => <path key={s.id} d={s.path} />)}
        </g>
        {points.map(({ ranked, rank, score, text }) => {
          const { id, name } = ranked.city;
          const [x, y] = usMap.cities[id]!;
          const out = rank === null;
          const side = LABEL[id] ?? "right";
          const dx = side === "left" ? -20 : side === "right" ? 20 : 0;
          const dy = side === "below" ? 34 : -1;
          const anchor = side === "left" ? "end" : side === "right" ? "start" : "middle";
          const dark = score >= 0.5;
          return (
            <g
              key={id} role="button" tabIndex={0} aria-pressed={selected === id} className="city-dot cursor-pointer"
              // Starts with the visible text, so voice control can find it.
              aria-label={`${rank ?? "–"} ${name} ${text}${out ? ", outside your limits" : ""}`}
              onClick={() => onSelect(id)}
              onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSelect(id); } }}
            >
              <g className="dot" style={{ transformOrigin: `${x}px ${y}px` }}>
                <circle cx={x} cy={y} r="26" fill="transparent" />
                {selected === id && <circle cx={x} cy={y} r="18" fill="none" stroke="#f2a600" strokeWidth="4" />}
                <circle cx={x} cy={y} r="14" fill={out ? "#fff" : stepColor(score)} stroke="#14262d" strokeWidth="1.5" strokeDasharray={out ? "3 3" : undefined} />
                <text x={x} y={y + 5} textAnchor="middle" fontSize="14" fontWeight="700" fill={!out && dark ? "#fff" : "#14262d"}>{out ? "–" : rank}{" "}</text>
              </g>
              <g className="hidden sm:block" textAnchor={anchor} stroke="#f4f7f8" strokeWidth="4" strokeLinejoin="round" style={{ paintOrder: "stroke" }}>
                <text x={x + dx} y={y + dy} fontSize="15" fontWeight="700" fill="#14262d">{name}{" "}</text>
                <text x={x + dx} y={y + dy + 16} fontSize="13" fill="#4d626b" className="num">{text}</text>
              </g>
            </g>
          );
        })}
      </svg>
      <figcaption className="mt-1 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm text-soft">
        <span className="flex items-center gap-2">
          {layer}: worse
          <span aria-hidden className="flex">{STEPS.map((c) => <span key={c} className="h-3 w-5" style={{ background: c }} />)}</span>
          better
        </span>
        <span><span aria-hidden className="mr-1.5 inline-block h-3 w-3 rounded-full border-[1.5px] border-dashed border-ink align-[-1px]" />Outside your limits</span>
      </figcaption>
    </figure>
  );
}
