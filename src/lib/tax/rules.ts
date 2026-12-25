// Amounts and rates set by law, each with the dates it is valid for and the official page it was read on.
// The full list with explanations: docs/tax-rules.md. Only what was read on an official page goes in here.
//
// `to` is the last day the value is known to be right. A value that changes every year ends on
// December 31, even when next year's is not published yet: a calculation must stop, not use an old number.

export type TaxRuleKey =
  | "vat_rate"
  | "vat_bimonthly_ceiling"
  | "invoice_required_above"
  | "allocation_number_above"
  | "vat_late_fine"
  | "ni_reduced_rate"
  | "ni_full_rate"
  | "ni_reduced_ceiling"
  | "ni_income_ceiling";

/** Money in whole agorot, rates in hundredths of a percent (18% = 1800), so nothing here is a fraction. */
export type TaxRuleUnit = "agorot" | "bp";

export type TaxRule = {
  key: TaxRuleKey;
  value: number;
  unit: TaxRuleUnit;
  from: string; // YYYY-MM-DD, first day
  to: string | null; // last day; null = set with no end date
  source: string;
  checkedOn: string;
};

const VAT_AMOUNTS = "https://www.gov.il/he/pages/vat-rate-amount-new";
const VAT_HISTORY = "https://www.gov.il/he/pages/vat-history";
const ALLOCATION = "https://www.gov.il/he/pages/pa240525-1";
const NI_RATES = "https://www.btl.gov.il/Insurance/National%20Insurance/type_list/Self_Employed/Pages/rates.aspx";
const CHECKED = "2026-12-25";
const shekels = (n: number) => n * 100;

export const TAX_RULES: readonly TaxRule[] = [
  { key: "vat_rate", value: 1700, unit: "bp", from: "2015-10-01", to: "2024-12-31", source: VAT_HISTORY, checkedOn: CHECKED },
  { key: "vat_rate", value: 1800, unit: "bp", from: "2025-01-01", to: null, source: VAT_HISTORY, checkedOn: CHECKED },
  { key: "vat_bimonthly_ceiling", value: shekels(1_775_000), unit: "agorot", from: "2026-01-01", to: "2026-12-31", source: VAT_AMOUNTS, checkedOn: CHECKED },
  { key: "invoice_required_above", value: shekels(362), unit: "agorot", from: "2026-07-01", to: "2026-12-31", source: VAT_AMOUNTS, checkedOn: CHECKED },
  { key: "vat_late_fine", value: shekels(252), unit: "agorot", from: "2026-07-01", to: "2026-12-31", source: VAT_AMOUNTS, checkedOn: CHECKED },
  // Amount before VAT.
  { key: "allocation_number_above", value: shekels(10_000), unit: "agorot", from: "2026-01-01", to: "2026-05-31", source: ALLOCATION, checkedOn: CHECKED },
  { key: "allocation_number_above", value: shekels(5_000), unit: "agorot", from: "2026-06-01", to: null, source: ALLOCATION, checkedOn: CHECKED },
  // National Insurance and health together, self-employed from 18 to retirement age. Monthly income.
  { key: "ni_reduced_rate", value: 770, unit: "bp", from: "2026-01-01", to: "2026-12-31", source: NI_RATES, checkedOn: CHECKED },
  { key: "ni_full_rate", value: 1800, unit: "bp", from: "2026-01-01", to: "2026-12-31", source: NI_RATES, checkedOn: CHECKED },
  { key: "ni_reduced_ceiling", value: shekels(7_703), unit: "agorot", from: "2026-01-01", to: "2026-12-31", source: NI_RATES, checkedOn: CHECKED },
  { key: "ni_income_ceiling", value: shekels(51_910), unit: "agorot", from: "2026-01-01", to: "2026-12-31", source: NI_RATES, checkedOn: CHECKED },
];

/** The rule in force on a day, or null when we have no verified value for it. For screens. */
export function findRule(key: TaxRuleKey, date: string): TaxRule | null {
  return TAX_RULES.find((r) => r.key === key && r.from <= date && (r.to === null || date <= r.to)) ?? null;
}

export class MissingTaxRule extends Error {
  constructor(readonly key: TaxRuleKey, readonly date: string) {
    super(`no verified ${key} for ${date}`);
  }
}

/** The value for a calculation. Throws when there is none, so a report is never made with a guessed number. */
export function ruleValue(key: TaxRuleKey, date: string): number {
  const rule = findRule(key, date);
  if (!rule) throw new MissingTaxRule(key, date);
  return rule.value;
}
