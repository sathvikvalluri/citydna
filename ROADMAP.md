# Roadmap

## Phase 1: done
- Financial engine for 2026 and 2027 taxes, three filing statuses
- Real data for Phoenix, Chicago and New York City
- Offer comparison, budget strands, salary matching, homes in reach, ten-year savings
- Data pipeline with validation, versioning and a monthly refresh
- Unit, browser and pipeline tests, CI, Docker

## Phase 2: done
- Seven more cities, with tax rules for six more states and Marion County, Indiana
- Climate, parks, restaurants, bars, walking and airport data from public sources
- City ranking with adjustable weights, hard limits and explicit handling of missing data
- National map and explore mode
- What-if changes, alone and combined, shown before and after

## Phase 3: done
- Rent, food stores, restaurants, parks and transit service for census tracts in all ten cities
- Rush-hour travel times between every pair of tracts, by road and by transit
- Neighborhood map with a workplace, filters and a list, feeding rent and commute back into an offer
- Exact sensitivity analysis for the city ranking
- PostGIS and FastAPI were planned and dropped: precomputed files answer the same questions with no server

## Phase 4: done
- Federal child tax credit, and those of New York, Arizona and Massachusetts
- Security headers, accessibility tests on every page, layouts down to 320 pixels wide
- Scheduled refresh for neighborhood data, and a warning when city data is over a year old
- Vercel configuration, share preview, sitemap and [deployment guide](DEPLOY.md)

## Later
- Newer timetables for Indianapolis and the East Bay, and commuter rail around New York
- HUD API access in place of transcribed rents (needs a free token)
- Second incomes, child care costs and the earned income credit
- More cities
