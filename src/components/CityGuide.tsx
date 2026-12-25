"use client";
import { housingOptions, type HousingVerdict } from "@/engine";
import { bedroomLabel, pct, usd, usdCents } from "@/lib/format";
import { contextFor, type Evaluated } from "@/lib/model";
import type { Scenario } from "@/lib/scenario";

const VERDICT: Record<HousingVerdict, { text: string; fill: string }> = {
  comfortable: { text: "Comfortable", fill: "#14262d" },
  stretch: { text: "Stretch", fill: "linear-gradient(90deg, #14262d 50%, transparent 50%)" },
  "out-of-reach": { text: "Misses goal", fill: "transparent" },
};

function Fit({ verdict }: { verdict: HousingVerdict }) {
  return (
    <span className="whitespace-nowrap">
      <span aria-hidden className="mr-1.5 inline-block h-3 w-3 rounded-full border-[1.5px] border-ink align-[-1px]" style={{ background: VERDICT[verdict].fill }} />
      {VERDICT[verdict].text}
    </span>
  );
}

export function CityGuide({ scenario, items, names }: { scenario: Scenario; items: Evaluated[]; names: string[] }) {
  const ctx = contextFor(scenario);
  const { profile } = scenario;
  return (
    <div>
      <h2 className="wide text-2xl">What living there looks like</h2>
      <p className="mt-1 max-w-[70ch] text-soft">
        Rent is HUD&rsquo;s metro-area estimate{profile.roommates > 0 ? `, split ${profile.roommates + 1} ways` : ""}. It is not a listing, and neighborhoods vary widely.
      </p>
      <div className="mt-6 grid gap-x-8 gap-y-10 md:grid-cols-[repeat(auto-fit,minmax(250px,1fr))]">
        {items.map(({ offer, city, budget }, i) => {
          const options = housingOptions(offer, profile, city, ctx);
          const weekly = budget.commuteHoursPerYear / profile.weeksPerYear;
          return (
            <article key={offer.id} className="min-w-0">
              <h3 className="wide border-b-2 border-ink pb-1 text-xl">{names[i]}</h3>
              <dl className="mt-3 grid gap-4">
                <div>
                  <dt className="text-sm text-soft">Take-home pay</dt>
                  <dd className="num text-2xl font-bold">{usd(budget.takeHome / 12)} <span className="text-base font-normal">a month</span></dd>
                  <dd className="text-sm text-soft">Buys what {usd(budget.purchasingPower / 12)} would at average US prices</dd>
                </div>
                <div>
                  <dt className="text-sm text-soft">Homes in reach</dt>
                  <dd>
                    <table className="num tight mt-1 w-full text-sm">
                      <thead className="sr-only"><tr><th>Size</th><th>Monthly rent</th><th>Fit</th></tr></thead>
                      <tbody>
                        {options.map((o) => (
                          <tr key={o.bedrooms} className={`border-b border-line ${o.bedrooms === profile.bedrooms && offer.monthlyRent === undefined ? "font-bold" : ""}`}>
                            <th scope="row" className="py-1 text-left" style={{ fontWeight: "inherit" }}>{bedroomLabel(o.bedrooms)}</th>
                            <td className="text-right">{usd(o.monthly)}</td>
                            <td className="w-[8.2rem] pl-3"><Fit verdict={o.verdict} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <p className="mt-2 text-sm text-soft">
                      The median renter in the city itself pays {usd(city.cityMedianGrossRent)}, which includes people on older or regulated leases.
                    </p>
                  </dd>
                </div>
                <div>
                  <dt className="text-sm text-soft">Do you need a car?</dt>
                  <dd>
                    <strong>{budget.travelMode === "transit" ? "Budgeted without one" : "Budgeted with one"}</strong>, {usd(budget.spending.transport / 12)} a month.{" "}
                    {pct(city.commute.noVehicleHouseholdShare)} of households here have no car, and {pct(city.commute.transitShare)} of workers commute by transit.
                  </dd>
                </div>
                <div>
                  <dt className="text-sm text-soft">Commute</dt>
                  <dd>
                    <strong className="num">{weekly.toFixed(1)} hours a week</strong>
                    {offer.oneWayCommuteMinutes === undefined
                      ? `, from the city average of ${Math.round(city.commute.meanOneWayMinutes)} minutes each way.`
                      : `, at ${Math.round(offer.oneWayCommuteMinutes)} minutes each way.`}{" "}
                    Counting that time, you take home {usdCents(budget.takeHomeHourlyWithCommute)} an hour.
                  </dd>
                </div>
                <div>
                  <dt className="text-sm text-soft">Going out and fun</dt>
                  <dd><strong className="num">{usd((budget.spending.dining + budget.spending.entertainment) / 12)}</strong> a month is in the budget for restaurants and entertainment.</dd>
                </div>
              </dl>
            </article>
          );
        })}
      </div>
      <p className="mt-6 text-sm text-soft">
        <Fit verdict="comfortable" />: rent is at most 30% of gross pay and you meet your savings goal. <Fit verdict="stretch" />: you meet the goal, but rent passes 30%. <Fit verdict="out-of-reach" />: you would save less than {usd(profile.monthlySavingsGoal)} a month.
      </p>
    </div>
  );
}
