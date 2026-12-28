"use client";
import { householdSize, TAX_RULES } from "@/engine";
import { dataset } from "@/lib/dataset";
import { bedroomLabel, pct, usd } from "@/lib/format";
import type { Scenario } from "@/lib/scenario";
import { NumberField, SelectField, Slider } from "./inputs";

type Profile = Scenario["profile"];

export function AboutYou({ profile, onChange }: { profile: Profile; onChange: (p: Partial<Profile>) => void }) {
  const premium = dataset.costs.healthPremiumAnnual[householdSize(profile) > 1 ? "family" : "single"];
  const spendingWord = profile.lifestyle < 0.9 ? "leaner than average" : profile.lifestyle > 1.1 ? "richer than average" : "US average";
  return (
    <div className="grid gap-4">
      <SelectField
        label="Tax year" value={profile.taxYear} onChange={(taxYear) => onChange({ taxYear })}
        options={[[2027, "2027"], [2026, "2026"]] as const}
      />
      <SelectField
        label="Filing status" value={profile.filingStatus}
        onChange={(filingStatus) => onChange({ filingStatus, children: filingStatus === "head" ? Math.max(1, profile.children) : profile.children })}
        options={[["single", "Single"], ["married", "Married, filing jointly"], ["head", "Head of household"]] as const}
      />
      <SelectField
        label="Children" hint={profile.children > 0 ? "Tax credits assume ages 6 to 12. Child care is not included." : undefined} value={profile.children} onChange={(children) => onChange({ children })}
        options={(profile.filingStatus === "head" ? [1, 2, 3, 4, 5, 6] : [0, 1, 2, 3, 4, 5, 6]).map((n) => [n, String(n)] as const)}
      />
      <div className="grid grid-cols-2 gap-3">
        <SelectField
          label="Home size" value={profile.bedrooms} onChange={(bedrooms) => onChange({ bedrooms })}
          options={[0, 1, 2, 3, 4].map((n) => [n, bedroomLabel(n)] as const)}
        />
        <SelectField
          label="Roommates" value={profile.roommates} onChange={(roommates) => onChange({ roommates })}
          options={[0, 1, 2, 3].map((n) => [n, n === 0 ? "None" : String(n)] as const)}
        />
      </div>
      <NumberField
        label="Monthly savings goal" prefix="$" max={100_000} value={profile.monthlySavingsGoal}
        onChange={(v) => onChange({ monthlySavingsGoal: v ?? 0 })} hint="On top of your 401(k)"
      />
      <Slider
        label="401(k) contribution" min={0} max={0.3} step={0.01} value={profile.retirementRate}
        display={pct(profile.retirementRate)} onChange={(retirementRate) => onChange({ retirementRate })}
      />
      <Slider
        label="Day-to-day spending" min={0.4} max={2} step={0.05} value={profile.lifestyle}
        display={`${pct(profile.lifestyle)}, ${spendingWord}`} onChange={(lifestyle) => onChange({ lifestyle })}
      />
      <details className="border-t border-line pt-3">
        <summary className="cursor-pointer text-sm font-semibold">Edit cost assumptions</summary>
        <div className="mt-3 grid gap-4">
          <SelectField
            label="Groceries" value={profile.groceryPlan} onChange={(groceryPlan) => onChange({ groceryPlan })}
            options={[["low", "USDA low-cost plan"], ["moderate", "USDA moderate plan"], ["liberal", "USDA liberal plan"]] as const}
          />
          <NumberField
            label="Yearly cost of a car" prefix="$" max={100_000} optional value={profile.carAnnualCost}
            placeholder={usd(dataset.costs.carAnnualCost).slice(1)} onChange={(carAnnualCost) => onChange({ carAnnualCost })}
            hint="Purchase, fuel, insurance and upkeep"
          />
          <NumberField
            label="Yearly health premium" prefix="$" max={100_000} optional value={profile.healthPremiumAnnual}
            placeholder={usd(premium).slice(1)} onChange={(healthPremiumAnnual) => onChange({ healthPremiumAnnual })}
            hint="Your share, taken from your paycheck"
          />
          <div className="grid grid-cols-2 gap-3">
            <NumberField label="Hours a week" max={100} value={profile.hoursPerWeek} onChange={(v) => onChange({ hoursPerWeek: Math.max(1, v ?? 40) })} />
            <NumberField label="Weeks a year" max={52} value={profile.weeksPerYear} onChange={(v) => onChange({ weeksPerYear: Math.max(1, v ?? 48) })} />
          </div>
          <p className="text-xs text-soft">
            The 401(k) limit for {profile.taxYear} is {usd(TAX_RULES[profile.taxYear].retirement.employeeDeferralLimit)}.
          </p>
        </div>
      </details>
    </div>
  );
}
