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
| Census County Business Patterns | Restaurants, bars | Central county | 2023 | Zip file, no key | US government work |
| NOAA climate normals | Weather | One station | 1991 to 2020 | Open data on AWS, no key | US government work |
| FAA, US DOT | Boardings, international passengers | Airport | 2025 | Transcribed from PDF | US government work |
| Overture Maps land use | Parks and protected land | Within 30 miles of city hall | Dec 2026 | Open data on AWS, no key | ODbL, © OpenStreetMap contributors |
| Census cartographic boundaries | State outlines | State | 2024 | Zip file, no key | US government work |
| Census ACS 5-year | Rent by bedrooms | Census tract | 2020 to 2024 | Plain files, no key | US government work |
| Census boundaries, centers of population | Tract shapes and starting points | Census tract | 2024, 2020 | Zip and text files, no key | US government work |
| Overture Maps places, roads, divisions | Amenities, driving times, names | Point, road, neighborhood | Dec 2026 | Open data on AWS, no key | CDLA Permissive 2.0 (places), ODbL (roads, names), © OpenStreetMap contributors |
| Transit timetables (GTFS) through the Mobility Database | Transit times and frequency | Stop | Mostly mid 2026. IndyGo and AC Transit: Feb 2024 | Open file copies, no key | Set by each agency |
| FHWA Urban Congestion Report | Rush-hour traffic | Metro | Jul to Sep 2025 | Transcribed from PDF | US government work |
| Transit agencies in all ten cities | Transit passes | Agency | 2026 | Transcribed | Cited facts |
| IRS, SSA, state tax agencies and statutes | Tax rules | Federal, state, city | 2026, 2027 | Transcribed into `data/tax` | Public record |

## Notes

- **BLS**: www.bls.gov rejects scripts, so the pipeline uses the API. Shared addresses can exhaust the keyless quota. A free key in the `BLS_API_KEY` secret avoids that.
- **HUD**: also offers an API with a free token. That would replace the transcription.
- **Census**: the API requires a free key. The summary files hold the same tables and do not.
- **Census landmarks** were tried for parks and rejected. They omit most national forest land, which made Phoenix and Seattle look far too bare.
- **Overture** keeps only recent releases, so the measured shares are saved in `pipeline/snapshots`.
- **CTA**: news reports in late 2025 gave $85 for a 30-day pass. CTA's own fare page says $75, which is what the app uses.
- **Tax rules** need a yearly check. IRS figures appear in October or November, and state figures in December or January.

## Planned

HUD Small Area rents by ZIP code, newer timetables for Indianapolis and the East Bay, and commuter rail around New York.
