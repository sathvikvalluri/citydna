import { sensitivity, type FactorSensitivity, type LeadSpan, type Ranked, type Weights } from "@/engine";
import { cityById } from "@/lib/dataset";
import { FACTOR_TEXT, IMPORTANCE } from "@/lib/factors";

const nameOf = (id: string) => cityById.get(id)!.name;
const at = (spans: LeadSpan[], w: number) => spans.find((s) => w >= s.from && w <= s.to)!;

/** The closest whole slider step with a different leader, if there is one. */
export function nearestChange(s: FactorSensitivity): { step: number; cityId: string } | null {
  const now = at(s.spans, s.current).cityId;
  return [0, 1, 2, 3, 4, 5]
    .map((step) => ({ step, cityId: at(s.spans, step).cityId }))
    .filter((x) => x.cityId !== now)
    .sort((a, b) => Math.abs(a.step - s.current) - Math.abs(b.step - s.current))[0] ?? null;
}

/** Which sliders decide who comes first, and who takes over if one moves. */
export function Sway({ ranked, weights }: { ranked: Ranked[]; weights: Weights }) {
  const rows = sensitivity(ranked, weights).map((s) => ({ s, change: nearestChange(s) }));
  const sway = rows.filter((r) => r.change).sort((a, b) => Math.abs(a.change!.step - a.s.current) - Math.abs(b.change!.step - b.s.current));
  const firm = rows.filter((r) => !r.change);
  const leader = ranked[0]!.city;
  return (
    <>
      <h2 className="wide text-2xl">What sways your ranking</h2>
      <p className="mt-1 max-w-[64ch] text-soft">
        {sway.length === 0
          ? `${leader.name} stays first wherever you move any single slider.`
          : `Each bar shows who comes first as one slider moves and the others stay put. The most sensitive are at the top.`}
      </p>
      {sway.length > 0 && (
        <>
          <ul className="mt-4" data-testid="sway">
            {sway.map(({ s, change }) => (
              <li key={s.id} className="grid gap-x-6 gap-y-2 border-t border-line py-3 md:grid-cols-[15rem_minmax(0,1fr)]">
                <p className="text-sm">
                  <span className="block font-semibold">{FACTOR_TEXT[s.id].label}</span>
                  {`Now “${IMPORTANCE[Math.round(s.current)]}”. At “${IMPORTANCE[change!.step]}”, ${nameOf(change!.cityId)} leads.`}
                </p>
                <div aria-hidden className="relative mx-1.5 h-8 self-center">
                  <div className="flex h-full gap-0.5">
                    {s.spans.map((span) => (
                      <span
                        key={span.from} title={nameOf(span.cityId)} style={{ width: `${((span.to - span.from) / 5) * 100}%` }}
                        className={`tight flex items-center overflow-hidden whitespace-nowrap text-xs font-semibold ${span.cityId === leader.id ? "bg-ink text-white" : "bg-[#9cc5f0]"}`}
                      >
                        {span.to - span.from > 0.9 && <span className="px-2">{nameOf(span.cityId)}</span>}
                      </span>
                    ))}
                  </div>
                  <span className="absolute -top-1.5 bottom-[-6px] w-1 -translate-x-1/2 rounded bg-mark ring-2 ring-white" style={{ left: `${(s.current / 5) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
          <p className="flex justify-between text-xs text-soft md:pl-[16.5rem]"><span>{IMPORTANCE[0]}</span><span>Yellow marks your setting</span><span>{IMPORTANCE[5]}</span></p>
          {firm.length > 0 && <p className="mt-4 text-sm text-soft">No setting of these changes who is first: {firm.map((r) => FACTOR_TEXT[r.s.id].label.toLowerCase()).join(", ")}.</p>}
        </>
      )}
    </>
  );
}
