# SupplyCast — Clinical Trial Supply Demand Forecasting

Novartis India NEST 3.0 · PS-04 · Team **SoloCircuit** (Sathvik Gowda V R, solo)
Head-start prototype built after abstract submission (23 Dec 2026).

**Ranges, not false precision** — every forecast shows its uncertainty and its drivers.

## Open it

Double-click **`index.html`**. That's it — plain HTML/CSS/JS, no build step,
no internet, no libraries. Works offline on laptop and phone.
No hardware, no paid APIs, no data leaves the device. All data is synthetic.

## What it does

- **Study assumption inputs** — enrolment target/duration, sites, randomisation
  ratio, visit interval, treatment duration, kits per visit (active/placebo),
  discontinuation %, lead time, shelf life, safety-stock service level.
  Every change re-runs the forecast instantly (what-if controls).
- **Monte Carlo simulation** — 2,000 simulated trials (seeded, reproducible):
  enrolment ramp-up with faster/slower pace per trial, randomisation,
  visit-window jitter, discontinuation. Output: weekly kit demand
  **P10/P50/P90 bands** + cumulative kits chart (canvas, hand-drawn).
- **Safety-stock recommendation** — reorder point covering lead-time demand at
  the chosen service level, capped so stock can be used before expiry at P50
  demand, with an explicit expiry-risk warning when the cap binds.
- **Sensitivity tornado** — each assumption varied alone; ranked by how much it
  moves total P50 kits, so planners see which assumption to nail down first.
- **Forecast vs actual** — clearly-labelled **synthetic** actuals for the first
  12 weeks, band-coverage %, variance, and a recalibration factor that rescales
  the remaining forecast (orange dashed line).
- **Transparent assumptions panel** in the UI; assumptions also documented in
  `sim.js` comments.

## Files

| File | Purpose |
|---|---|
| `index.html` | Page structure |
| `style.css` | Styling (responsive, phone + desktop) |
| `sim.js` | Simulation engine — pure JS, browser + Node |
| `app.js` | UI wiring + canvas charts |
| `test/sim.test.js` | Node tests for percentile/simulation logic |

## Tests

```bash
node test/sim.test.js
```

Covers percentile interpolation, seeded determinism, P10 ≤ P50 ≤ P90 ordering,
demand scaling with target/discontinuation, expiry cap on safety stock,
sensitivity ranking, and synthetic-actuals coverage/recalibration.

## Roadmap if shortlisted (Top 150 Build phase)

- Import real study assumptions / actual dispensing data (CSV)
- Multi-depot / per-site supply with shipment scheduling
- Backtesting harness: hide later actuals, forecast, measure band coverage
- Cost view: buffer kits vs expiry waste trade-off
