import type { Bracket, ByStatus, LocalityId, StateCode } from "../types";
import raw2026 from "@data/tax/2026.json";
import raw2027 from "@data/tax/2027.json";

export interface InsuranceRules {
  name: string;
  sourceIds: string[];
  /** Employee share of wages. */
  rate: number;
  /** Most an employee pays in a year, where the state publishes one. */
  annualCap?: number;
  /** Set where the premium stops at the Social Security wage base. */
  wageCap?: "socialSecurity";
}

/** Income limits for a child credit. The cut applies to each $1,000 over the threshold. */
interface CreditPhaseOut {
  threshold: ByStatus<number>;
  /** How a part of $1,000 counts. */
  rounding: "up" | "down";
  /** The cut is either a fixed amount or a share of the whole credit. */
  dollarsPerThousand?: number;
  sharePerThousand?: number;
}

export interface ChildCredit {
  sourceIds: string[];
  /** For a child of 6 to 12, the age assumed throughout. */
  perChild: number;
  phaseOut?: CreditPhaseOut;
}

/** One shape for every state: a flat tax is a schedule with a single bracket. */
export interface StateRules {
  name: string;
  sourceIds: string[];
  note?: string;
  brackets: ByStatus<Bracket[]>;
  standardDeduction: ByStatus<number>;
  exemption: {
    filer: ByStatus<number>;
    perDependent: number;
    /** Above this adjusted gross income, exemptions are lost entirely (a cliff). */
    incomeLimit?: ByStatus<number>;
  };
  /** Families get back any part above their state tax when it is refundable. */
  childCredit?: ChildCredit & { refundable: boolean };
  /** Subtracted from the tax itself, never below zero (California). */
  credit?: { filer: ByStatus<number>; perDependent: number };
  /** Social Security and Medicare tax deductible from income, up to this much (Massachusetts). */
  payrollTaxDeductionCap?: number;
  /** New York only; see stateIncomeTax. */
  recapture?: {
    incomeThreshold: number;
    phaseInRange: number;
    firstBracketStart: ByStatus<number>;
  };
  insurance: InsuranceRules[];
}

export interface LocalityRules {
  name: string;
  state: StateCode;
  sourceIds: string[];
  /** Applied to the state's taxable income. */
  brackets: ByStatus<Bracket[]>;
  schoolTaxCredit?: {
    fixed: ByStatus<number>;
    fixedIncomeLimit: number;
    rateReduction: ByStatus<Bracket[]>;
    rateReductionIncomeLimit: number;
  };
}

export interface TaxRules {
  year: number;
  federal: {
    sourceIds: string[];
    standardDeduction: ByStatus<number>;
    brackets: ByStatus<Bracket[]>;
    /** Any credit above the tax is paid out up to a cap and a share of earnings. */
    childCredit: ChildCredit & { refund: { maxPerChild: number; earningsFloor: number; rate: number } };
  };
  payroll: {
    sourceIds: string[];
    socialSecurityRate: number;
    socialSecurityWageBase: number;
    medicareRate: number;
    additionalMedicareRate: number;
    additionalMedicareThreshold: ByStatus<number>;
  };
  retirement: { sourceIds: string[]; employeeDeferralLimit: number };
  states: Record<StateCode, StateRules>;
  localities: Record<LocalityId, LocalityRules>;
}

// JSON imports widen tuples to number[][]; tests/unit/data.test.ts checks the shape.
export const TAX_RULES: Record<2026 | 2027, TaxRules> = {
  2026: raw2026 as unknown as TaxRules,
  2027: raw2027 as unknown as TaxRules,
};
