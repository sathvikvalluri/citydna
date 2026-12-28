"use client";
import { monthlyHousing, suggestedTravelMode } from "@/engine";
import { cityById, dataset } from "@/lib/dataset";
import { newOffer, type Scenario } from "@/lib/scenario";
import { NumberField, SelectField } from "./inputs";

type Offer = Scenario["offers"][number];

interface Props {
  scenario: Scenario;
  names: string[];
  onChange: (offers: Offer[]) => void;
}

export function Offers({ scenario, names, onChange }: Props) {
  const { offers, profile } = scenario;
  const patch = (id: string, p: Partial<Offer>) => onChange(offers.map((o) => (o.id === id ? { ...o, ...p } : o)));
  const add = () => {
    const unused = dataset.cities.find((c) => !offers.some((o) => o.cityId === c.id)) ?? dataset.cities[0]!;
    const id = "abcdefgh".split("").find((x) => !offers.some((o) => o.id === x))!;
    onChange([...offers, newOffer(id, unused.id, 100_000)]);
  };
  return (
    <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(190px,1fr))]">
      {offers.map((offer, i) => {
        const city = cityById.get(offer.cityId)!;
        const suggested = suggestedTravelMode(city);
        return (
          <fieldset key={offer.id} className="min-w-0 border-t-4 border-ink pt-3">
            <legend className="sr-only">Offer {i + 1}: {names[i]}</legend>
            <div className="grid gap-3">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-1">
                <SelectField
                  label={`Offer ${i + 1}`} value={offer.cityId}
                  options={dataset.cities.map((c) => [c.id, `${c.name}, ${c.state}`] as const)}
                  // City-specific edits describe the old city, so they are cleared.
                  onChange={(cityId) => patch(offer.id, { cityId, monthlyRent: undefined, oneWayCommuteMinutes: undefined, travelMode: undefined })}
                />
                <NumberField label="Salary" prefix="$" value={offer.salary} onChange={(v) => patch(offer.id, { salary: v ?? 0 })} />
              </div>
              <details>
                <summary className="cursor-pointer text-sm font-semibold">Rent, commute and bonus</summary>
                <div className="mt-3 grid gap-3">
                  <NumberField
                    label="Your monthly rent" prefix="$" optional max={50_000} value={offer.monthlyRent}
                    placeholder={Math.round(monthlyHousing({ ...offer, monthlyRent: undefined }, profile, city)).toLocaleString("en-US")}
                    onChange={(monthlyRent) => patch(offer.id, { monthlyRent })} hint="Your share, with basic utilities"
                  />
                  <SelectField
                    label="Getting around" value={offer.travelMode ?? "auto"}
                    onChange={(v) => patch(offer.id, { travelMode: v === "auto" ? undefined : v })}
                    options={[["auto", `Suggested: ${suggested === "car" ? "own a car" : "transit pass"}`], ["car", "Own a car"], ["transit", "Transit pass, no car"]] as const}
                  />
                  <NumberField
                    label="One-way commute" suffix="min" optional max={240} value={offer.oneWayCommuteMinutes}
                    placeholder={String(Math.round(city.commute.meanOneWayMinutes))}
                    onChange={(oneWayCommuteMinutes) => patch(offer.id, { oneWayCommuteMinutes })} hint="Default is the city average"
                  />
                  <SelectField
                    label="Days in the office" value={offer.officeDaysPerWeek} onChange={(officeDaysPerWeek) => patch(offer.id, { officeDaysPerWeek })}
                    options={[[5, "5 a week"], [4, "4 a week"], [3, "3 a week"], [2, "2 a week"], [1, "1 a week"], [0, "Fully remote"]] as const}
                  />
                  <NumberField label="401(k) match" suffix="% pay" max={25} value={Math.round(offer.employerMatchRate * 10_000) / 100} onChange={(v) => patch(offer.id, { employerMatchRate: (v ?? 0) / 100 })} />
                  <NumberField label="Signing bonus" prefix="$" value={offer.signingBonus} onChange={(v) => patch(offer.id, { signingBonus: v ?? 0 })} />
                  <NumberField label="Moving costs" prefix="$" value={offer.movingCost} onChange={(v) => patch(offer.id, { movingCost: v ?? 0 })} />
                  <NumberField label="Relocation money" prefix="$" value={offer.relocationAid} onChange={(v) => patch(offer.id, { relocationAid: v ?? 0 })} hint="Taxed as wages" />
                </div>
              </details>
              {offers.length > 1 && (
                <button type="button" className="justify-self-start min-h-8 text-sm text-soft underline hover:text-ink" onClick={() => onChange(offers.filter((o) => o.id !== offer.id))}>
                  Remove {names[i]}
                </button>
              )}
            </div>
          </fieldset>
        );
      })}
      {offers.length < 4 && (
        <div className="self-end pb-1 lg:self-start lg:pt-9">
          <button type="button" className="btn" onClick={add}>Add an offer</button>
        </div>
      )}
    </div>
  );
}
