"use client";
import { usd } from "@/lib/format";
import { evaluate, offerNames, type Evaluated } from "@/lib/model";
import { useScenario } from "@/lib/scenario";
import { AboutYou } from "./AboutYou";
import { CityGuide } from "./CityGuide";
import { Equivalency } from "./Equivalency";
import { Offers } from "./Offers";
import { Outlook } from "./Outlook";
import { Strands } from "./Strands";

function Verdict({ items, names }: { items: Evaluated[]; names: string[] }) {
  const ranked = items.map((item, i) => ({ item, name: names[i]! })).sort((a, b) => b.item.budget.leftover - a.item.budget.leftover);
  const best = ranked[0]!;
  const next = ranked[1];
  const topPay = [...ranked].sort((a, b) => b.item.offer.salary - a.item.offer.salary)[0]!;
  const lead = next ? best.item.budget.leftover - next.item.budget.leftover : 0;
  const left = best.item.budget.leftover;
  return (
    <div aria-live="polite">
      <h1 className="wide max-w-[24ch] text-3xl leading-[1.08] md:text-5xl" data-testid="verdict">
        {left < 0
          ? "None of these offers covers the life you described."
          : next && lead < 600
            ? `${best.name} and ${next.name} leave you about the same.`
            : `${best.name} leaves you the most: ${usd(left / 12)} a month.`}
      </h1>
      <p className="mt-3 max-w-[64ch] text-lg text-[#c9d6db]">
        {left < 0
          ? `${best.name} comes closest, ${usd(-left / 12)} a month short. Try roommates, a smaller home or leaner spending.`
          : next
            ? `That is ${usd(lead)} a year more than ${next.name}, after taxes, rent and everyday costs.${topPay.name !== best.name ? ` The biggest salary, ${topPay.name}, leaves ${topPay.item.budget.leftover < 0 ? `you ${usd(-topPay.item.budget.leftover / 12)} a month short` : `${usd(topPay.item.budget.leftover / 12)} a month`}.` : ""}`
            : "Add another offer to compare."}
      </p>
    </div>
  );
}

export function Planner() {
  const { scenario, update, reset, isExample } = useScenario();
  const items = evaluate(scenario);
  const names = offerNames(items);
  const about = <AboutYou profile={scenario.profile} onChange={(p) => update((s) => ({ ...s, profile: { ...s.profile, ...p } }))} />;

  return (
    <main>
      <div className="bg-ink text-white">
        <div className="mx-auto max-w-[1400px] px-4 pb-8 pt-6 md:px-6 md:pb-10 md:pt-8">
          <Verdict items={items} names={names} />
        </div>
      </div>
      <div className="mx-auto grid max-w-[1400px] gap-6 px-4 py-6 md:px-6 lg:grid-cols-[270px_minmax(0,1fr)]">
        <aside aria-label="About you" className="lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:self-start lg:overflow-y-auto lg:pr-3">
          <details className="rounded bg-sheet p-4 lg:hidden">
            <summary className="cursor-pointer text-lg font-bold">About you</summary>
            <div className="mt-4">{about}</div>
          </details>
          <div className="hidden lg:block">
            <h2 className="mb-3 text-lg font-bold">About you</h2>
            {about}
          </div>
        </aside>
        <div className="min-w-0 rounded bg-sheet">
          <section aria-label="Your offers" className="p-4 md:p-6">
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="wide text-2xl">Your offers</h2>
              {isExample
                ? <p className="text-soft">These are examples. Type your own over them.</p>
                : <button type="button" className="min-h-8 text-sm text-soft underline hover:text-ink" onClick={reset}>Clear and start over</button>}
            </div>
            <Offers scenario={scenario} names={names} onChange={(offers) => update((s) => ({ ...s, offers }))} />
          </section>
          <section aria-label="Budget comparison" className="border-t-8 border-ground p-4 md:p-6"><Strands items={items} names={names} /></section>
          <section aria-label="Salary equivalency" className="border-t-8 border-ground p-4 md:p-6"><Equivalency scenario={scenario} items={items} names={names} /></section>
          <section aria-label="City guide" className="border-t-8 border-ground p-4 md:p-6"><CityGuide scenario={scenario} items={items} names={names} /></section>
          <section aria-label="Savings outlook" className="border-t-8 border-ground p-4 md:p-6">
            <Outlook scenario={scenario} items={items} names={names} onChange={(g) => update((s) => ({ ...s, growth: { ...s.growth, ...g } }))} />
          </section>
        </div>
      </div>
    </main>
  );
}
