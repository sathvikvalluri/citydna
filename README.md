# CityDNA

CityDNA answers one question: where would my salary give me the best life? Type in job offers from different cities and it shows what you would keep after taxes, rent and everyday costs, what salary would match an offer somewhere else, and what living there would look like.

Phase 1 covers Phoenix, Chicago and New York City for tax years 2026 and 2027. All calculations run in the browser. Salaries are never sent to a server.

## Run it

```bash
npm ci
npm run dev            # http://localhost:3000
```

Or with Docker, without installing Node:

```bash
docker compose up web                 # production build, http://localhost:8080
docker compose --profile dev up dev   # hot reload,       http://localhost:3000
```

## Check it

```bash
npm run typecheck && npm run lint && npm test
npm run build && npx playwright install chromium && npm run test:e2e
```

## Rebuild the data

```bash
cd pipeline
uv run citydna-data build --refresh   # download, transform, validate, write data/generated
uv run citydna-data fetch-bls         # refresh the saved BLS series (25 keyless requests a day)
uv run citydna-data check             # validate what is committed
```

The [refresh workflow](.github/workflows/refresh-data.yml) does the same each month and pushes changes to a `data-refresh` branch for review.

## Read more

- [ARCHITECTURE.md](ARCHITECTURE.md): how the pieces fit and why
- [METHODOLOGY.md](METHODOLOGY.md): every formula, assumption and known gap
- [DATA_SOURCES.md](DATA_SOURCES.md): where each number comes from
- [ROADMAP.md](ROADMAP.md): what comes next

Estimates are for planning. They are not tax or financial advice.
