# Methodology

## Order of operations

1. **Gross pay** is the salary.
2. **Health premium** is deducted before every tax (section 125 plan).
3. **401(k)** is a percentage of salary, capped at the legal limit. It is deducted before income taxes but after payroll taxes.
4. **Payroll taxes**: 6.2% Social Security up to the wage base, 1.45% Medicare, and 0.9% extra Medicare above $200,000 ($250,000 married).
5. **Federal income tax** on what remains after the standard deduction, less the child tax credit.
6. **State and city income tax**, below.
7. **Take-home pay** minus modelled spending is **left over**. Left over plus your 401(k) and the employer match is **total savings**.

## State and city rules

- **Arizona**: 2.5% above the federal standard deduction amount. The 2027 deduction is derived from Arizona having matched the federal amount in 2025 and 2026; the state has not published 2027 forms.
- **Illinois**: 4.95%, less one exemption per person. Exemptions vanish above $250,000 of income ($500,000 joint).
- **New York State**: graduated rates plus "recapture". Above $107,650 of adjusted gross income, the benefit of the lower brackets is taken back over the next $50,000. The $140,000 example sits inside that range.
- **California**: graduated rates plus 1% above $1 million, less exemption credits taken off the tax. State Disability Insurance has no wage limit. The 2027 estimate uses the 2026 schedule, as the state instructs. The cut in credits at high incomes is not modeled.
- **Massachusetts**: 5% after exemptions and up to $2,000 of payroll tax, plus 4% above $1,107,750 (2026). Paid leave insurance is charged up to the Social Security wage base.
- **Georgia**: 4.99% above the standard deduction. A 2027 cut to 4.865% depends on revenue tests, and the state had not announced it when checked on December 25, 2026, so 2026 rules are carried forward.
- **Indiana**: 2.95% in 2026 and 2.90% in 2027, plus Marion County's 2.02% on the same taxable income.
- **Washington**: no tax on wages. Paid Leave (up to the wage base) and WA Cares (no limit) are included.
- **Texas**: no income tax.
- **New York City**: resident tax, less the school tax credits. The credit amounts come from the 2025 instructions and are carried forward.

### Child tax credits

Every child is assumed to be 6 to 12 years old, and a dependent who lives with you.

| | Per child | Income limit | Paid out beyond your tax |
| --- | --- | --- | --- |
| Federal | $2,200 (2026), $2,300 (2027) | Less $50 per $1,000 above $200,000 ($400,000 joint), counting any part of $1,000 | Up to $1,700 (2026) or $1,800 (2027) a child, and 15% of earnings above $2,500 |
| New York | $500 | Less $16.50 per full $1,000 above $75,000 ($110,000 joint) | Yes |
| Arizona | $125 | Less 5% per $1,000 above $200,000 ($400,000 joint), counting any part | No |
| Massachusetts | $440 | None | Yes |

Not included: larger credits for younger children (New York, Georgia, California), Illinois's credit, which depends on the earned income credit, and the alternative federal payout for three or more children.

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

## City ranking

Each city gets 11 factors: cash left over, total savings, housing share of take-home pay, transit use, commute, weather, bars, open land, restaurants, walking and biking, and airport size.

```
position = 0.5 + (value - midpoint) / max(high - low, minimum spread)     flipped when lower is better
score    = 100 x sum(weight x position) / sum(weights)
```

`high`, `low` and `midpoint` come from all ten cities. The minimum spread (for example $12,000 a year of cash, or 15 minutes of commute) stops a trivial gap from counting as much as a decisive one. Its values are judgment calls, listed in `src/engine/ranking.ts`.

- **Limits** are pass or fail and never touch the score.
- **Missing data** is scored as the average of the known cities, so it neither punishes nor rewards. The app shows how much of your weighting is backed by data and the range the score could take. Below 60% coverage a city is not ranked. A city's missing value never changes another city's score.
- **International airports**: the source lists only the 40 busiest gateways, and the smallest have under 1 million passengers. An unlisted airport therefore fails the "1 million international passengers" limit, but its count is shown as unknown.
- **Score is relative.** 70 means strong among these ten cities for these weights. It is not a grade.

The factors describe places and prices. None describes who lives there.

### What sways the ranking

With every other slider fixed, a city's score is `(A + s x w) / (W + w)`, where `w` is the slider being moved, `s` the city's position on that factor, and `A` and `W` come from the other factors. The denominator is the same for every city, so the order depends only on `A + s x w`, a straight line. The leader at each setting is the upper edge of those ten lines, found from where they cross. No settings are sampled. A test compares the result with rerunning the full ranking at 26 positions of every slider.

## Neighborhoods

The unit is the census tract: every tract with at least 100 residents whose population center is inside the city or within 12 miles of City Hall. Distances start from that population center. Names come from the nearest mapped neighborhood within a mile.

**Rent**

```
rent = tract median / metro median x HUD rent for the metro area
```

Both medians come from the 2020 to 2024 Census survey, for the same number of bedrooms. Their ratio says how the tract compares, and HUD sets today's level.

| Code | Meaning |
| --- | --- |
| a | The tract's own median for that size |
| b | Its median for all sizes, because that size had too few surveys |
| t | The Census figure is "over $3,500", so this is a minimum |
| l | Below 60% of the metro rent, which usually means subsidized homes. Never counts as meeting a rent limit |
| x | The margin of error is over 40% of the estimate, or there is no figure |

**Driving.** Shortest path over OpenStreetMap roads (through Overture). Speed is the posted limit times 1.0 on motorways, 0.85 on trunk roads and 0.6 elsewhere, to allow for signals. The total is multiplied by the metro's federal travel time index (1.15 in Phoenix to 1.39 in Chicago) and 4 minutes are added for parking. The speed shares and parking time are judgment calls.

**Transit.** Shortest path over published timetables on the busiest Wednesday in each feed, for trips leaving stops between 7 and 9 am. Walking is 3 mph with a 25% detour, up to 0.75 miles to a stop. Each boarding waits half the gap between departures, at most 10 minutes. This gives a typical trip, not a planned one.

**Nearby.** Food stores, restaurants, cafes and bars within half a mile in a straight line, the share of that circle that is park or protected land, and rush-hour departures an hour with each line and direction counted once.

Areas can be filtered but are not scored. A filter never counts a missing figure as a pass.

## What-if changes

Changes apply in a fixed order: city, roommates, rent, moving closer, then remote work, car, raise and 401(k). Each is also run alone. When several are on, "combined effect" is the difference between the joint result and the sum of the parts, mostly from tax brackets. The 15% extra rent for living closer is an editable placeholder, not data.

## Hourly pay

Take-home pay divided by work hours plus commuting hours. Commuting hours are minutes x 2 x office days x weeks worked.

## Ten-year view

Each year's salary is deflated to today's dollars, taxed under today's rules and inflated back, which assumes brackets rise with inflation. Rent grows at its own rate. Bonuses and relocation money are taxed as wages. Results are shown in today's dollars.

## Verification

- Every bracket boundary for three filing statuses and two years, for federal, New York State and New York City.
- New York schedules, recapture and tax-table rows against published figures.
- California schedules against the published base amounts, and Washington's Paid Leave against its published yearly maximum.
- The seven Phase 2 cities at $120,000 against the same kind of separate calculation, within $3.
- The three-offer scenario against a separate Python calculation from the printed tax tables, within $3 on every column.
- Every dollar of gross pay is accounted for.
- More pay leaves more money, except at the known cliffs above.

## Known gaps

- Neighborhood rents describe sitting tenants over five years. A new lease in a fast-rising area will cost more.
- Traffic uses one factor for the whole metro. Bridges, tunnels and downtown streets are often slower than shown, and tolls and parking fees are not included.
- Timetables differ in age. IndyGo and AC Transit date from February 2024. Some agencies are not loaded, including SamTrans, Bee-Line, Metro-North and the Long Island Rail Road.
- Overture place counts include some duplicates and closed businesses.

- No earned income or child care credits, itemized deductions, second income, equity, or student loans. Families on lower pay may owe less than shown. Child care is not in the budget.
- HUD rent is a 40th percentile for a large area. New York's includes three suburban counties. It is not a neighborhood figure or a listing.
- Average spending includes homeowners and all ages, not only recent graduates.
- Local differences in car insurance and parking are not captured. This probably understates the cost of a car in Chicago and New York.
- Restaurant and bar counts cover the central county, which is much larger than the city for Phoenix, Chicago, Dallas and Seattle.
- Park shapes come from OpenStreetMap contributors, so coverage varies by region.
- Walking and biking shows how people commute, not sidewalk quality.
- The San Francisco pass covers Muni, not BART.
- Average commute is by where people live, not by workplace.
- The New York weekly transit cap is used as a monthly pass. Someone riding only to work may pay less.
