import type { Metadata } from "next";
import { TAX_RULES } from "@/engine";
import { dataset, sources } from "@/lib/dataset";

export const metadata: Metadata = { title: "Method and sources | CityDNA" };

const LEVEL = { national: "US average", state: "Statewide", metro: "Metro area", county: "Central county", city: "City proper", station: "One weather station" } as const;

function SourceLink({ id }: { id: string }) {
  const s = sources[id]!;
  return <a className="underline decoration-1 underline-offset-2" href={s.url}>{s.publisher}: {s.title}</a>;
}

export default function Method() {
  const taxIds = [...new Set(Object.values(TAX_RULES).flatMap((r) => [
    ...r.federal.sourceIds, ...r.payroll.sourceIds, ...r.retirement.sourceIds,
    ...Object.values(r.states).flatMap((s) => [...s.sourceIds, ...s.insurance.flatMap((plan) => plan.sourceIds)]),
    ...Object.values(r.localities).flatMap((l) => l.sourceIds),
  ]))];
  const notes = [...new Set(Object.values(TAX_RULES).flatMap((r) => Object.values(r.states)).flatMap((s) => (s.note ? [`${s.name}: ${s.note}`] : [])))];
  return (
    <main className="mx-auto max-w-[900px] px-4 py-8 md:px-6">
      <div className="rounded bg-sheet p-5 md:p-8 [&_h2]:mb-2 [&_h2]:mt-10 [&_h2]:text-xl [&_h2]:font-bold [&_li]:mb-1.5 [&_p]:max-w-[68ch] [&_ul]:max-w-[68ch] [&_ul]:list-disc [&_ul]:pl-5">
        <h1 className="wide text-3xl">Method and sources</h1>
        <p className="mt-3">Every result comes from a fixed calculation that runs in your browser. The same inputs always give the same answer, and none of your numbers are sent anywhere.</p>

        <h2>How a budget is built</h2>
        <ul>
          <li>Your health premium comes out before all taxes. Your 401(k) comes out before income tax, but after Social Security and Medicare.</li>
          <li>Income tax is charged bracket by bracket. State leave and disability insurance is included, as are New York City&rsquo;s and Marion County&rsquo;s own income taxes.</li>
          <li>Rent is HUD&rsquo;s Fair Market Rent for the home size you pick. That figure is the 40th percentile for the metro area and already includes basic utilities.</li>
          <li>Groceries follow a USDA food plan. Eating out, entertainment, health costs and other spending start from what an average US household of your size spends.</li>
          <li>Those US averages are scaled to local prices with the government&rsquo;s regional price index.</li>
        </ul>

        <h2>How matching salaries are found</h2>
        <p>The app runs the full budget at different salaries and halves the search range until it finds the dollar amount where your money left over matches the other city. It accounts for every tax bracket along the way.</p>

        <h2>How cities are scored</h2>
        <ul>
          <li>Each factor is placed between the best and worst of the ten cities, then averaged using the importance you set. A score compares these cities with each other. It is not a grade.</li>
          <li>Small gaps stay small. A few hundred dollars never counts as much as a few thousand.</li>
          <li>Must-haves are pass or fail. They set cities aside and never change a score.</li>
          <li>Missing figures count as average, and the city shows how sure its score is. With too little data, a city is not ranked.</li>
          <li>Nothing about who lives in a city is used.</li>
        </ul>

        <h2>What this leaves out</h2>
        <ul>
          <li>Child tax credits, itemized deductions, a second income, stock pay and student loans are not modeled. Families will often owe less tax than shown.</li>
          <li>Average commute time describes the whole city, not your route.</li>
          <li>Car costs start from a national average for all vehicles. Insurance and parking can differ a lot by city.</li>
          <li>In the ten-year view, tax brackets rise with inflation.</li>
        </ul>

        <h2>City and cost data</h2>
        <p className="mb-3 text-sm text-soft">Dataset {dataset.version}, built {dataset.generatedAt}.</p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[36rem] text-left text-sm">
            <thead><tr className="border-b-2 border-ink"><th className="py-2 pr-3">Figure</th><th className="pr-3">Covers</th><th className="pr-3">Period</th><th>Source</th></tr></thead>
            <tbody>
              {Object.entries(dataset.provenance).map(([key, p]) => (
                <tr key={key} className="border-b border-line align-top">
                  <th scope="row" className="py-2 pr-3 font-semibold">{p.label}{p.note && <span className="block font-normal text-soft">{p.note}</span>}</th>
                  <td className="py-2 pr-3">{LEVEL[p.level]}</td>
                  <td className="py-2 pr-3">{p.period}</td>
                  <td className="py-2"><SourceLink id={p.sourceId} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h2>Tax rules</h2>
        <ul className="text-sm">{taxIds.map((id) => <li key={id}><SourceLink id={id} /> ({sources[id]!.period})</li>)}</ul>
        {notes.map((note) => <p key={note} className="mt-3 text-sm text-soft">{note}</p>)}
      </div>
    </main>
  );
}
