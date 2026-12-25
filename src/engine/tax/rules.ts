import type { Bracket, ByStatus } from "../types";
import raw2026 from "@data/tax/2026.json";
import raw2027 from "@data/tax/2027.json";

export interface FlatStateRules {
  kind: "flat";
  name: string;
  sourceIds: string[];
  note?: string;
  rate: number;
  standardDeduction: ByStatus<number>;
  exemptionPerPerson: number;
  exemptionPerDependent: number;
  /** Above this adjusted gross income, exemptions are lost entirely (a cliff). */
  exemptionIncomeLimit?: ByStatus<number>;
}

export interface GraduatedStateRules {
  kind: "graduated";
  name: string;
  sourceIds: string[];
  note?: string;
  standardDeduction: ByStatus<number>;
  exemptionPerDependent: number;
  brackets: ByStatus<Bracket[]>;
  recapture: {
    incomeThreshold: number;
    phaseInRange: number;
    firstBracketStart: ByStatus<number>;
  };
  employeeInsurance: { name: string; sourceIds: string[]; rate: number; annualCap: number };
}

export interface LocalityRules {
  name: string;
  state: string;
  sourceIds: string[];
  brackets: ByStatus<Bracket[]>;
  schoolTaxCredit: {
    fixed: ByStatus<number>;
    fixedIncomeLimit: number;
    rateReduction: ByStatus<Bracket[]>;
    rateReductionIncomeLimit: number;
  };
}

export interface TaxRules {
  year: number;
  federal: { sourceIds: string[]; standardDeduction: ByStatus<number>; brackets: ByStatus<Bracket[]> };
  payroll: {
    sourceIds: string[];
    socialSecurityRate: number;
    socialSecurityWageBase: number;
    medicareRate: number;
    additionalMedicareRate: number;
    additionalMedicareThreshold: ByStatus<number>;
  };
  retirement: { sourceIds: string[]; employeeDeferralLimit: number };
  states: { AZ: FlatStateRules; IL: FlatStateRules; NY: GraduatedStateRules };
  localities: { nyc: LocalityRules };
}

// JSON imports widen tuples to number[][]; tests/unit/data.test.ts checks the shape.
export const TAX_RULES: Record<2026 | 2027, TaxRules> = {
  2026: raw2026 as unknown as TaxRules,
  2027: raw2027 as unknown as TaxRules,
};
