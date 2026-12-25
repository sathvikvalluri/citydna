# Architecture

```
public sources ──> pipeline/ (Python) ──> data/generated/dataset.json ─┐
state and federal tax rules ───────────> data/tax/<year>.json ─────────┤
                                                                       v
                                         src/engine (pure TypeScript) ──> src/components (React)
                                                                       │
                                                       static files, no server
```

| Part | Job |
| --- | --- |
| `pipeline/` | Downloads, parses, validates and writes one versioned JSON file. Runs on a schedule, never during a page view. |
| `data/tax/` | Tax law as data: one file per year. Adding a year does not touch code. |
| `src/engine/` | Taxes, budget, salary solver, projections, city ranking, what-if changes. No React, no I/O, no clock, no randomness. |
| `src/lib/` | Loads the dataset, saves the scenario in local storage, formats money. |
| `src/components/` | The interface. Holds no financial logic. |

## Decisions

**Calculations run in the browser, with no API server.** A full budget takes about 0.5 microseconds and a salary match about 16 (measured under Node 22 on the development machine). A server would add latency to every slider movement and would mean sending salaries over the network. Without one, "we do not collect your salary" is a property of the design. The cost: the model is public, and it exists only in TypeScript.

**No FastAPI or PostGIS yet.** Ten cities of reference data fit in 20 KB of JSON. A database earns its place in Phase 3, when "tracts within 30 minutes of this address and under $1,800" becomes a real spatial query. The pipeline is already Python, so FastAPI can join it then.

**Static export.** The build is a folder of files, so it runs on any free static host or in the nginx image.

**Python for the pipeline, TypeScript for the engine.** They meet only in `data/generated`. Tables are small, delimited files read with the standard library, so Polars or Pandas would add weight without helping. Shapes need real geometry code, so Shapely does that part, and PyArrow reads only the needed slices of the 19 GB Overture land-use files.

**Two geographic codes per city.** Census place codes describe the city proper, metropolitan codes describe the region, and HUD draws its own rent areas. The pipeline stores all three so that a metro figure is never labelled as a city figure.

**One shape for every state's taxes.** A flat tax is a schedule with one bracket, so nine states and two local taxes share one function. Optional fields cover the exceptions: credits (California), a payroll-tax deduction (Massachusetts), recapture (New York) and employee insurance programs.

**The national map is plain SVG.** The pipeline projects state outlines with the Albers equal-area formula and writes paths. Ten dots on a fixed map need no tiles, map library or outside requests.

**Limits and preferences are separate.** Scores are normalized over all cities before limits apply. Tightening a limit removes cities and never reorders the ones that remain.

**The build fails instead of guessing.** A missing input raises an error, out-of-range values stop the build, and CI rejects a dataset marked synthetic.

## Privacy

The scenario is stored under one local-storage key and is validated when read. There are no analytics, cookies or outside requests. Fonts are bundled. A browser test asserts that editing a salary causes no request containing it. The nginx image keeps no access log.
