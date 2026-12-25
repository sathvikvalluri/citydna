import type { City, FilingStatus } from "../types";
import { progressiveTax } from "./brackets";
import type { FlatStateRules, GraduatedStateRules, LocalityRules, TaxRules } from "./rules";

export interface TaxInput {
  wages: number;
  /** Employee 401(k) deferral: exempt from income tax, but not from payroll tax. */
  retirement: number;
  /** Premiums paid through an employer cafeteria plan: exempt from both. */
  healthPremium: number;
  filingStatus: FilingStatus;
  children: number;
}

export interface TaxResult {
  federal: number;
  socialSecurity: number;
  medicare: number;
  state: number;
  stateInsurance: number;
  local: number;
  total: number;
}

function flatStateTax(agi: number, input: TaxInput, r: FlatStateRules): number {
  const s = input.filingStatus;
  const adults = s === "married" ? 2 : 1;
  const allowed = !r.exemptionIncomeLimit || agi <= r.exemptionIncomeLimit[s];
  const exemptions = allowed ? adults * r.exemptionPerPerson + input.children * r.exemptionPerDependent : 0;
  return Math.max(0, agi - r.standardDeduction[s] - exemptions) * r.rate;
}

/**
 * New York "recaptures" the benefit of its lower brackets once adjusted gross
 * income passes $107,650, phasing toward the top applicable rate on ALL taxable
 * income (Tax Law section 601(d-5), (d-6)). Skipping this understates tax on a
 * $140,000 salary by several hundred dollars.
 *
 * The statute tabulates a "recapture base" and an "incremental benefit" for each
 * bracket. Both follow from the rate table, so they are derived here and the
 * published figures are used as test cases instead of as inputs.
 */
export function newYorkStateTax(agi: number, taxable: number, status: FilingStatus, r: GraduatedStateRules): number {
  const brackets = r.brackets[status];
  const scheduleTax = progressiveTax(taxable, brackets);
  const { incomeThreshold, phaseInRange, firstBracketStart } = r.recapture;
  const topStart = brackets[brackets.length - 1]![0];
  if (agi > topStart) return taxable * brackets[brackets.length - 1]![1];
  if (agi <= incomeThreshold) return scheduleTax;

  const start = firstBracketStart[status];
  const firstIndex = brackets.findIndex(([lower]) => lower === start);
  const phaseIn = (from: number) => Math.min(1, Math.max(0, agi - from) / phaseInRange);

  if (taxable <= start) {
    const flat = taxable * brackets[firstIndex]![1];
    return scheduleTax + (flat - scheduleTax) * phaseIn(incomeThreshold);
  }
  let index = firstIndex;
  while (brackets[index + 1] && taxable > brackets[index + 1]![0]) index++;
  const [lower, rate] = brackets[index]!;
  const taxAtLower = progressiveTax(lower, brackets);
  const priorRate = index === firstIndex ? null : brackets[index - 1]![1];
  const base = priorRate === null ? 0 : priorRate * lower - taxAtLower;
  const increment = rate * lower - taxAtLower - base;
  return scheduleTax + base + increment * phaseIn(Math.max(incomeThreshold, priorRate === null ? 0 : lower));
}

function localTax(agi: number, taxable: number, status: FilingStatus, r: LocalityRules): number {
  const c = r.schoolTaxCredit;
  let credit = agi <= c.fixedIncomeLimit ? c.fixed[status] : 0;
  if (taxable <= c.rateReductionIncomeLimit) credit += progressiveTax(taxable, c.rateReduction[status]);
  return Math.max(0, progressiveTax(taxable, r.brackets[status]) - credit);
}

export function computeTaxes(input: TaxInput, city: Pick<City, "state" | "locality">, rules: TaxRules): TaxResult {
  const { filingStatus: s, wages } = input;
  const payrollWages = Math.max(0, wages - input.healthPremium);
  const agi = Math.max(0, payrollWages - input.retirement);

  const p = rules.payroll;
  const socialSecurity = Math.min(payrollWages, p.socialSecurityWageBase) * p.socialSecurityRate;
  const medicare =
    payrollWages * p.medicareRate +
    Math.max(0, payrollWages - p.additionalMedicareThreshold[s]) * p.additionalMedicareRate;
  const federal = progressiveTax(Math.max(0, agi - rules.federal.standardDeduction[s]), rules.federal.brackets[s]);

  const sr = rules.states[city.state];
  let state = 0;
  let stateInsurance = 0;
  let local = 0;
  if (sr.kind === "flat") {
    state = flatStateTax(agi, input, sr);
  } else {
    const taxable = Math.max(0, agi - sr.standardDeduction[s] - input.children * sr.exemptionPerDependent);
    state = newYorkStateTax(agi, taxable, s, sr);
    stateInsurance = Math.min(wages * sr.employeeInsurance.rate, sr.employeeInsurance.annualCap);
    if (city.locality) local = localTax(agi, taxable, s, rules.localities[city.locality]);
  }
  const total = federal + socialSecurity + medicare + state + stateInsurance + local;
  return { federal, socialSecurity, medicare, state, stateInsurance, local, total };
}
