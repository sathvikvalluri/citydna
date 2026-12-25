# Data sources

The app lists every figure with its source, area and period at `/method`. The machine-readable list is [data/sources.json](data/sources.json), and [data/generated/manifest.json](data/generated/manifest.json) records the URL, checksum and download date of each file.

| Source | Used for | Level | Period | Access | Terms |
| --- | --- | --- | --- | --- | --- |
| HUD Fair Market Rents | Rent by bedrooms | HUD metro area | FY 2027 | Transcribed: the site blocks automated downloads | US government work |
| Census ACS 1-year | Commute, transit use, car ownership, median rent | City | 2025 | Plain files on www2.census.gov, no key | US government work |
| BEA regional price parities | Local price levels | Metro | 2025 | Zip file, no key | US government work |
| BLS Consumer Expenditure Surveys | Everyday spending | National, by household size | 2025 | Public API, 25 keyless requests a day | US government work |
| USDA food plans | Groceries | National | Nov 2026 | Transcribed from PDF | US government work |
| KFF Employer Health Benefits Survey | Premiums | National | 2026 | Transcribed | Cited facts, not redistributed data |
| MTA, CTA, Valley Metro | Transit passes | Agency | 2026 | Transcribed | Cited facts |
| IRS, SSA, state tax agencies and statutes | Tax rules | Federal, state, city | 2026, 2027 | Transcribed into `data/tax` | Public record |

## Notes

- **BLS**: www.bls.gov rejects scripts, so the pipeline uses the API. Shared addresses can exhaust the keyless quota. A free key in the `BLS_API_KEY` secret avoids that.
- **HUD**: also offers an API with a free token. That would replace the transcription in Phase 2.
- **Census**: the API requires a free key. The summary files hold the same tables and do not.
- **CTA**: news reports in late 2025 gave $85 for a 30-day pass. CTA's own fare page says $75, which is what the app uses.
- **Tax rules** need a yearly check. IRS figures appear in October or November, and state figures in December or January.

## Planned

OpenStreetMap (attribution and share-alike terms apply), GTFS feeds, NOAA climate normals, HUD Small Area rents by ZIP code, and Census tracts.
