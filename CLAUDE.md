# CityDNA

Compares job offers across US cities by what is left after taxes and living costs. Read METHODOLOGY.md before changing a formula.

## Commands
- `npm run typecheck`, `npm run lint`, `npm test`
- `npm run build && npm run test:e2e` (set `CHROME_PATH` to use an installed Chrome)
- `cd pipeline && uv run ruff check . && uv run pytest && uv run citydna-data build`

## Rules
- `src/engine` stays pure: no React, I/O, dates or randomness.
- Every number shown to users needs an entry in `data/sources.json`. Never invent one. Synthetic data belongs only in `tests/fixtures`.
- Label the area a figure describes (national, state, metro, city). Never present a metro or city average as a neighborhood figure.
- Tax law goes in `data/tax/<year>.json`. Test new rules against figures published by the tax agency.
- `data/generated` is written by the pipeline. Do not edit it by hand.
- User inputs never leave the browser: no analytics, logging or requests containing them.
- Money is in annual dollars unless a name says otherwise. Round only when displaying.
- Band colors in `src/lib/model.ts` were checked for color blindness in that order.
- Interface text is plain and short.

## Decisions
- Security headers live in `vercel.json`. `scripts/serve.mjs` applies them locally, so browser tests run under them. Keep `docker/nginx.conf` in step.
- Children are assumed to be 6 to 12 for tax credits.
- Static site with no server. Travel times between tracts are precomputed into `public/areas` (written by `build-areas`, never by hand).
- Neighborhoods are filtered, never scored. Subsidized-looking rents (code `l`) never meet a rent limit.
- The neighborhood map is a small canvas renderer, not a map library.
- Salary matching uses bisection because taxes have cliffs.
- New York recapture is derived from the rate table and tested against the statute.
- Ranking scores are normalized over all cities before limits apply. Missing data counts as average, never zero.
- The national map is SVG paths projected by the pipeline. No map library.
- HUD rent includes utilities, so utilities are never added on top.
- Do not add Claude as a commit co-author.
