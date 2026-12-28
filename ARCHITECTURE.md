# Architecture

```
public sources ──> pipeline/ (Python) ──> data/generated/dataset.json ─┐
                                      └──────────────> public/areas/<city>/ (loaded on demand)
state and federal tax rules ───────────> data/tax/<year>.json ─────────┤
                                                                       v
                                         src/engine (pure TypeScript) ──> src/components (React)
                                                                       │
                                                       static files, no server
```

| Part | Job |
| --- | --- |
| `pipeline/` | Downloads, parses, validates and writes one versioned JSON file, plus rents, travel times and amenities per census tract. Runs on a schedule, never during a page view. |
| `data/tax/` | Tax law as data: one file per year. Adding a year does not touch code. |
| `src/engine/` | Taxes, budget, salary solver, projections, city ranking and its sensitivity, area filters, what-if changes. No React, no I/O, no clock, no randomness. |
| `src/lib/` | Loads the dataset, saves the scenario in local storage, formats money. |
| `src/components/` | The interface. Holds no financial logic. |

## Decisions

**Calculations run in the browser, with no API server.** A full budget takes about 0.5 microseconds and a salary match about 16 (measured under Node 22 on the development machine). A server would add latency to every slider movement and would mean sending salaries over the network. Without one, "we do not collect your salary" is a property of the design. The cost: the model is public, and it exists only in TypeScript.

**No FastAPI or PostGIS yet.** Ten cities of reference data fit in 20 KB of JSON. The neighborhood map looked like the point where a database would be needed: "areas within 30 minutes of work and under $1,800" is a spatial query. But the set of answers is small enough to work out ahead. See the next decision.

**Travel times are precomputed.** For each city the pipeline runs a shortest-path search from every tract, by road and by transit, and stores one byte per pair of tracts. The browser downloads a block of 64 workplaces (17 KB for Phoenix, 166 KB for New York, before compression) and reads one row. Filtering is then a loop over an array. This removes the server, keeps hosting free, and means no service learns where someone works beyond which block was fetched. The cost: workplaces snap to a tract, departure time is fixed, and the files total about 22 MB in the repository. Exact addresses, or many more cities, would change the answer to a routing service with PostGIS.

**The neighborhood map is a small canvas renderer.** It draws at most 2,648 shapes, all already loaded, with pan, zoom, hit testing and labels in under 300 lines. MapLibre GL would add over 400 KB of compressed script, mainly for map tiles this app does not use. The list under the map carries the same information for keyboard and screen-reader users.

**Static export.** The build is a folder of files, so it runs on any free static host or in the nginx image.

**Python for the pipeline, TypeScript for the engine.** They meet only in `data/generated`. Tables are small, delimited files read with the standard library, so Polars or Pandas would add weight without helping. Shapes need real geometry code, so Shapely does that part, and PyArrow reads only the needed slices of the 19 GB Overture land-use files.

**Two geographic codes per city.** Census place codes describe the city proper, metropolitan codes describe the region, and HUD draws its own rent areas. The pipeline stores all three so that a metro figure is never labelled as a city figure.

**One shape for every state's taxes.** A flat tax is a schedule with one bracket, so nine states and two local taxes share one function. Optional fields cover the exceptions: credits (California), a payroll-tax deduction (Massachusetts), recapture (New York) and employee insurance programs.

**The national map is plain SVG.** The pipeline projects state outlines with the Albers equal-area formula and writes paths. Ten dots on a fixed map need no tiles, map library or outside requests.

**Speed.** Lighthouse on the production build in a simulated mid-range phone (sandbox, December 2026): 98 to 100 for performance on all five pages, largest paint by 1.1 seconds, 460 to 664 KB per page. Calculation times were measured with `npm run bench` (Node 22, development machine): 0.6 microseconds for a budget, 23 to rank ten cities, 17 for the sensitivity analysis, and 24 to filter all 2,648 New York areas. Issuing the drawing commands for that map takes under 2 milliseconds a frame in Chrome. Building all ten cities' area files takes about 10 minutes of work, 3.5 of it for New York.

**Limits and preferences are separate.** Scores are normalized over all cities before limits apply. Tightening a limit removes cities and never reorders the ones that remain.

**The build fails instead of guessing.** A missing input raises an error, out-of-range values stop the build, and CI rejects a dataset marked synthetic.

**Security headers live in one file.** `vercel.json` sets the policy: scripts, data and connections only from this site, and no embedding in other pages. `scripts/serve.mjs` reads the same file, so the browser tests run under the real policy and one of them checks that a request to another site is blocked. Inline scripts are allowed because Next.js writes them into static pages. A nonce would need a server.

**Neighborhood data refreshes separately.** It takes far longer to build and changes about 22 MB of files, so it runs every three months instead of monthly. Both refreshes push to a branch for review and never to `main`.

## Privacy

The workplace is stored as a census tract, never an address. The scenario is stored under one local-storage key and is validated when read. There are no analytics, cookies or outside requests. Fonts are bundled. A browser test asserts that editing a salary causes no request containing it. The nginx image keeps no access log.
