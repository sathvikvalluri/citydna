# CityDNA

CityDNA answers one question: where would my salary give me the best life? It has four tools:

- **Offers** compares job offers by what you keep after taxes, rent and everyday costs, and finds the salary that would match elsewhere.
- **Best cities** ranks ten cities by what matters to you, on a map, with limits you set and the reasons behind each score.
- **Neighborhoods** maps rent, commute from your workplace and nearby amenities, area by area.
- **What if** shows how roommates, a raise, remote work or a move would change your budget.

It covers Atlanta, Austin, Boston, Chicago, Dallas, Indianapolis, New York, Phoenix, San Francisco and Seattle, for tax years 2026 and 2027. All calculations run in the browser. Salaries are never sent to a server.

## Run it

```bash
npm ci
npm run dev            # http://localhost:3000
npm run build && npm start   # the production build, with production headers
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
npm run bench
```

## Rebuild the data

```bash
cd pipeline
uv run citydna-data build --refresh   # download, transform, validate, write data/generated
uv run citydna-data fetch-bls         # refresh the saved BLS series (25 keyless requests a day)
uv run citydna-data fetch-outdoors    # measure parks near each city from Overture Maps
uv run citydna-data build-areas       # rents, travel times and amenities by tract (add city names for some)
uv run citydna-data check             # validate what is committed
```

The [refresh workflow](.github/workflows/refresh-data.yml) does the same each month and pushes changes to a `data-refresh` branch for review.

## Read more

- [ARCHITECTURE.md](ARCHITECTURE.md): how the pieces fit and why
- [METHODOLOGY.md](METHODOLOGY.md): every formula, assumption and known gap
- [DATA_SOURCES.md](DATA_SOURCES.md): where each number comes from
- [DEPLOY.md](DEPLOY.md): how to put it online and keep it current
- [ROADMAP.md](ROADMAP.md): what comes next

Estimates are for planning. They are not tax or financial advice.
