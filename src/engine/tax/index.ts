import type { City, FilingStatus } from "../types";
import { progressiveTax } from "./brackets";
import type { ChildCredit, LocalityRules, StateRules, TaxRules } from "./rules";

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

/**
 * State income tax on a given taxable income. Everywhere but New York this is
 * just the rate schedule.
 *
 * New York "recaptures" the benefit of its lower brackets once adjusted gross
 * income passes $107,650, phasing toward the top applicable rate on ALL taxable
 * income (Tax Law section 601(d-5), (d-6)). Skipping this understates tax on a
 * $140,000 salary by several hundred dollars.
 *
 * The statute tabulates a "recapture base" and an "incremental benefit" for each
 * bracket. Both follow from the rate table, so they are derived here and the
 * published figures are used as test cases instead of as inputs.
 */
export function stateIncomeTax(agi: number, taxable: number, status: FilingStatus, r: StateRules): number {
  const brackets = r.brackets[status];
  const scheduleTax = progressiveTax(taxable, brackets);
  if (!r.recapture) return scheduleTax;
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
  const tax = progressiveTax(taxable, r.brackets[status]);
  const c = r.schoolTaxCredit;
  if (!c) return tax;
  let credit = agi <= c.fixedIncomeLimit ? c.fixed[status] : 0;
  if (taxable <= c.rateReductionIncomeLimit) credit += progressiveTax(taxable, c.rateReduction[status]);
  return Math.max(0, tax - credit);
}

/** A child credit after its income limit, before comparing it with the tax. */
export function childCredit(children: number, agi: number, status: FilingStatus, r: ChildCredit): number {
  const full = children * r.perChild;
  if (!r.phaseOut) return full;
  const { threshold, rounding, dollarsPerThousand = 0, sharePerThousand = 0 } = r.phaseOut;
  const over = Math.max(0, agi - threshold[status]) / 1000;
  const steps = rounding === "up" ? Math.ceil(over) : Math.floor(over);
  return Math.max(0, full - steps * (dollarsPerThousand + sharePerThousand * full));
}

/** Income tax after the child credit. Negative when a family gets money back. */
function federalTax(agi: number, status: FilingStatus, children: number, r: TaxRules["federal"]): number {
  const tax = progressiveTax(Math.max(0, agi - r.standardDeduction[status]), r.brackets[status]);
  const credit = childCredit(children, agi, status, r.childCredit);
  if (credit <= tax) return tax - credit;
  const { maxPerChild, earningsFloor, rate } = r.childCredit.refund;
  return -Math.min(credit - tax, children * maxPerChild, Math.max(0, agi - earningsFloor) * rate);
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
  const federal = federalTax(agi, s, input.children, rules.federal);

  const sr = rules.states[city.state];
  const { exemption } = sr;
  const exempt = !exemption.incomeLimit || agi <= exemption.incomeLimit[s];
  const taxable = Math.max(
    0,
    agi -
      sr.standardDeduction[s] -
      (exempt ? exemption.filer[s] + input.children * exemption.perDependent : 0) -
      Math.min(socialSecurity + medicare, sr.payrollTaxDeductionCap ?? 0),
  );
  const credit = sr.credit ? sr.credit.filer[s] + input.children * sr.credit.perDependent : 0;
  const beforeChildren = Math.max(0, stateIncomeTax(agi, taxable, s, sr) - credit);
  const forChildren = sr.childCredit ? childCredit(input.children, agi, s, sr.childCredit) : 0;
  const state = sr.childCredit?.refundable ? beforeChildren - forChildren : Math.max(0, beforeChildren - forChildren);
  const stateInsurance = sr.insurance.reduce((sum, plan) => {
    const base = plan.wageCap ? Math.min(wages, p.socialSecurityWageBase) : wages;
    return sum + Math.min(base * plan.rate, plan.annualCap ?? Infinity);
  }, 0);
  const local = city.locality ? localTax(agi, taxable, s, rules.localities[city.locality]) : 0;
  const total = federal + socialSecurity + medicare + state + stateInsurance + local;
  return { federal, socialSecurity, medicare, state, stateInsurance, local, total };
}
