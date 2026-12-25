# Methodology

## Order of operations

1. **Gross pay** is the salary.
2. **Health premium** is deducted before every tax (section 125 plan).
3. **401(k)** is a percentage of salary, capped at the legal limit. It is deducted before income taxes but after payroll taxes.
4. **Payroll taxes**: 6.2% Social Security up to the wage base, 1.45% Medicare, and 0.9% extra Medicare above $200,000 ($250,000 married).
5. **Federal income tax** on what remains after the standard deduction.
6. **State and city income tax**, below.
7. **Take-home pay** minus modelled spending is **left over**. Left over plus your 401(k) and the employer match is **total savings**.

## State and city rules

- **Arizona**: 2.5% above the federal standard deduction amount. The 2027 deduction is derived from Arizona having matched the federal amount in 2025 and 2026; the state has not published 2027 forms.
- **Illinois**: 4.95%, less one exemption per person. Exemptions vanish above $250,000 of income ($500,000 joint).
- **New York State**: graduated rates plus "recapture". Above $107,650 of adjusted gross income, the benefit of the lower brackets is taken back over the next $50,000. The $140,000 example sits inside that range.
- **New York City**: resident tax, less the school tax credits. The credit amounts come from the 2025 instructions and are carried forward.

### New York recapture

For a taxable-income bracket starting at `L` with rate `r`, previous rate `p`, and schedule tax `T(L)`:

```
base      = p x L - T(L)                       (0 in the first recapture bracket)
increment = r x L - T(L) - base
tax       = T(income) + base + increment x min(1, (AGI - threshold) / 50,000)
```

The statute prints `base` and `increment` as dollar tables. The code derives them, and the tests compare them with the printed values.

## Living costs

| Line | Calculation |
| --- | --- |
| Rent and utilities | HUD Fair Market Rent for the chosen size, divided by the number of people sharing. HUD's figure already includes basic utilities. |
| Phone, eating out, entertainment, health | US average for the household size, times the metro price level for services. |
| Other goods | US average for clothing, personal care, household supplies, furnishings and miscellaneous, times the price level for goods. |
| Groceries | USDA plan per person, with USDA's household-size adjustment, times the price level for goods. |
| Car | US household vehicle spending divided by vehicles per household, times the price level for goods. One car per household. |
| Transit | The local monthly pass or fare cap for each adult. |

The app suggests going without a car where at least 20% of workers commute by transit or at least 25% of households have no car. It is a default you can change.

## Matching salary

Find the salary `s` in city B where `leftover_B(s) = leftover_A`. The solver doubles an upper bound until it passes the target, then bisects to a whole dollar.

Bisection is used instead of Newton's method because the function has a kink at every bracket and small drops where a benefit ends abruptly: Illinois exemptions, New York recapture brackets and New York City credits. Bisection only needs one point below the target and one at or above it, and it preserves that at each step. Near a drop there can be more than one valid answer, and the solver returns one of them.

The break-even salary uses the same solver with the savings goal as its target.

## Hourly pay

Take-home pay divided by work hours plus commuting hours. Commuting hours are minutes x 2 x office days x weeks worked.

## Ten-year view

Each year's salary is deflated to today's dollars, taxed under today's rules and inflated back, which assumes brackets rise with inflation. Rent grows at its own rate. Bonuses and relocation money are taxed as wages. Results are shown in today's dollars.

## Verification

- Every bracket boundary for three filing statuses, two years and three jurisdictions.
- New York schedules, recapture and tax-table rows against published figures.
- The three-offer scenario against a separate Python calculation from the printed tax tables, within $3 on every column.
- Every dollar of gross pay is accounted for.
- More pay leaves more money, except at the known cliffs above.

## Known gaps

- No child or earned-income tax credits, itemized deductions, second income, equity, student loans or state disability insurance. Families often owe less than shown.
- HUD rent is a 40th percentile for a large area. New York's includes three suburban counties. It is not a neighborhood figure or a listing.
- Average spending includes homeowners and all ages, not only recent graduates.
- Local differences in car insurance and parking are not captured. This probably understates the cost of a car in Chicago and New York.
- Average commute is by where people live, not by workplace.
- The New York weekly transit cap is used as a monthly pass. Someone riding only to work may pay less.
