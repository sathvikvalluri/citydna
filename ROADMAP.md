# Roadmap

## Phase 1: done
- Financial engine for 2026 and 2027 taxes, three filing statuses
- Real data for Phoenix, Chicago and New York City
- Offer comparison, budget strands, salary matching, homes in reach, ten-year savings
- Data pipeline with validation, versioning and a monthly refresh
- Unit, browser and pipeline tests, CI, Docker

## Phase 2
- Seven more cities. New tax rules are needed for Massachusetts, California, Georgia and Indiana (with Marion County tax). Texas and Washington have no wage income tax, but Washington has payroll programs to add.
- HUD API access in place of transcribed rents
- City ranking with adjustable weights, hard limits and explicit handling of missing data
- National map and explore mode
- Saved what-if scenarios shown side by side

## Phase 3
- Rent by ZIP code and census tract, commute areas from a workplace, amenities
- PostGIS and FastAPI, with query benchmarks
- Sensitivity analysis for rankings

## Phase 4
- Child tax credits and second incomes
- Performance and accessibility audits
- Hosting and public launch
