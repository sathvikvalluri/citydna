# Deploy

The build is a folder of static files. There is no server, database or secret to set up.

## Vercel

1. Go to [vercel.com/new](https://vercel.com/new) and sign in with GitHub.
2. Import the `citydna` repository. Vercel detects Next.js. Leave every setting as it is.
3. Press **Deploy**.

After that, each push to `main` updates the site, and other branches get preview links.

Vercel's free [Hobby plan](https://vercel.com/docs/plans/hobby) includes 100 GB of transfer a month. Going over can pause the site, but does not bill you. It is meant for personal, non-commercial use, so check [the terms](https://vercel.com/terms) before charging for the app or running ads.

The Vercel Toolbar does not load on preview links, because the security policy blocks outside scripts. That is expected.

**Changing the address:** add the new one under Settings, Domains. Then change it in `src/lib/site.ts` and push to `main`. That file is used only for link previews and the sitemap. If you deploy your own copy, set the environment variable `SITE_URL` instead.

**Check after the first deploy**

- Change a salary on the first page, reload, and see that it stayed.
- Open Neighborhoods, switch city, and pick an area on the map.
- Leave Vercel's Web Analytics and Speed Insights off. The security policy would allow them, but the site tells visitors that nothing is tracked.

## Docker

```bash
docker compose up web    # http://localhost:8080
```

## Keeping the data current

| What | How | When |
| --- | --- | --- |
| Prices, spending, weather, city figures | `Refresh data` workflow pushes to `data-refresh` | Monthly |
| Neighborhood rents, travel times, amenities | `Refresh neighborhoods` workflow pushes to `area-refresh` | Every three months |
| Tax rules in `data/tax` | By hand, from the sources in `data/sources.json` | Each December and January |
| HUD rents, transit passes, food plans, premiums, airports, traffic in `pipeline/manual` | By hand | Yearly |

Nothing goes live until you review and merge the branch. Workflows on a schedule run only from `main`, and GitHub pauses them after 60 days without activity in a public repository. The site shows a warning once its city data is over 400 days old.
