/* SupplyCast simulation engine — pure JS, no dependencies.
   Works in browser (window.SupplyCastSim) and Node (module.exports) for tests.
   All data is synthetic / assumption-driven; no real trial data. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.SupplyCastSim = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  // Seeded RNG (mulberry32) so runs are reproducible when a seed is given.
  function mulberry32(seed) {
    var a = seed >>> 0;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function percentile(sorted, p) {
    if (!sorted.length) return 0;
    if (sorted.length === 1) return sorted[0];
    var idx = (p / 100) * (sorted.length - 1);
    var lo = Math.floor(idx), hi = Math.ceil(idx);
    if (lo === hi) return sorted[lo];
    return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
  }

  function normal(rng) { // Box–Muller
    var u = Math.max(rng(), 1e-9), v = rng();
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }

  function poisson(rng, lambda) {
    if (lambda <= 0) return 0;
    if (lambda > 30) return Math.max(0, Math.round(lambda + Math.sqrt(lambda) * normal(rng)));
    var L = Math.exp(-lambda), k = 0, p = 1;
    do { k++; p *= rng(); } while (p > L);
    return k - 1;
  }

  var DEFAULTS = {
    target: 240,          // total subjects to enrol
    enrolWeeks: 26,       // planned enrolment duration
    sites: 18,
    activeRatio: 2,       // randomisation: active : placebo = activeRatio : 1
    visitInterval: 4,     // weeks between dosing visits
    treatmentWeeks: 24,   // weeks on treatment per subject
    kitsActive: 2,        // kits per visit, active arm
    kitsPlacebo: 2,       // kits per visit, placebo arm
    discontinuation: 12,  // % of subjects discontinuing over treatment
    leadTime: 6,          // supply lead time, weeks
    shelfLife: 26,        // kit shelf life on arrival, weeks
    serviceLevel: 90,     // safety-stock service level (percentile), %
    paths: 2000,
    seed: 42
  };

  function visitWeeks(cfg) {
    var v = [];
    for (var w = 0; w <= cfg.treatmentWeeks; w += cfg.visitInterval) v.push(w);
    if (v[v.length - 1] !== cfg.treatmentWeeks) v.push(cfg.treatmentWeeks);
    return v;
  }

  /* One Monte Carlo run.
     Returns weekly demand bands (total/active/placebo), cumulative bands,
     totals, peak, and a safety-stock recommendation. */
  function simulate(input) {
    var cfg = Object.assign({}, DEFAULTS, input || {});
    ['target','enrolWeeks','sites','visitInterval','treatmentWeeks','leadTime','shelfLife','paths']
      .forEach(function (k) { cfg[k] = Math.max(1, Math.round(cfg[k])); });
    var rng = mulberry32(cfg.seed);
    var visits = visitWeeks(cfg);
    var horizon = cfg.enrolWeeks + cfg.treatmentWeeks + 4;
    var pActive = cfg.activeRatio / (cfg.activeRatio + 1);
    // per-visit discontinuation hazard giving ~cfg.discontinuation% overall
    var hazard = 1 - Math.pow(1 - cfg.discontinuation / 100, 1 / Math.max(1, visits.length - 1));

    // Expected enrolment curve: ramp-up (site activation) then plateau.
    var weights = [], wsum = 0;
    for (var w = 0; w < cfg.enrolWeeks; w++) {
      var ramp = Math.min(1, (w + 1) / Math.max(2, cfg.enrolWeeks * 0.35));
      var siteFactor = 0.55 + 0.45 * Math.min(1, cfg.sites / 20);
      weights.push(ramp * siteFactor); wsum += weights[w];
    }

    var weekly = [];   // weekly[path] = Float array total kits
    var weeklyA = [], weeklyP = [];
    var totals = [];

    for (var path = 0; path < cfg.paths; path++) {
      var demand = new Float64Array(horizon);
      var dA = new Float64Array(horizon), dP = new Float64Array(horizon);
      // Path-level enrolment pace: faster/slower trials shift enrolment timing;
      // the target itself is still met (that is the planning assumption).
      var pace = Math.exp(0.16 * normal(rng));
      var cdf = [], acc = 0;
      for (var cw = 0; cw < weights.length; cw++) { acc += weights[cw] / wsum; cdf.push(acc); }
      for (var s = 0; s < cfg.target; s++) {
          var u = rng(), ew0 = 0;
          while (ew0 < cdf.length - 1 && cdf[ew0] < u) ew0++;
          var ew = Math.max(0, Math.round(ew0 / pace));
          var active = rng() < pActive;
          var kits = active ? cfg.kitsActive : cfg.kitsPlacebo;
          for (var vi = 0; vi < visits.length; vi++) {
            if (vi > 0 && rng() < hazard) break; // discontinued before this visit
            // visit-window jitter: -1, 0 or +1 week
            var jitter = rng() < 0.18 ? (rng() < 0.5 ? -1 : 1) : 0;
            var wk = ew + visits[vi] + jitter;
            if (wk < 0) wk = 0; if (wk >= horizon) wk = horizon - 1;
            demand[wk] += kits;
            if (active) dA[wk] += kits; else dP[wk] += kits;
          }
      }
      weekly.push(demand); weeklyA.push(dA); weeklyP.push(dP);
      var tot = 0; for (var i = 0; i < horizon; i++) tot += demand[i];
      totals.push(tot);
    }

    function bands(matrix) {
      var p10 = [], p50 = [], p90 = [], mean = [];
      for (var wk = 0; wk < horizon; wk++) {
        var col = new Float64Array(cfg.paths);
        for (var p = 0; p < cfg.paths; p++) col[p] = matrix[p][wk];
        var sorted = Array.from(col).sort(function (a, b) { return a - b; });
        p10.push(percentile(sorted, 10));
        p50.push(percentile(sorted, 50));
        p90.push(percentile(sorted, 90));
        var m = 0; for (var j = 0; j < sorted.length; j++) m += sorted[j];
        mean.push(m / sorted.length);
      }
      return { p10: p10, p50: p50, p90: p90, mean: mean };
    }

    var total = bands(weekly), active = bands(weeklyA), placebo = bands(weeklyP);
    function cumulative(arr) { var out = [], s = 0; for (var i = 0; i < arr.length; i++) { s += arr[i]; out.push(s); } return out; }
    var cum = { p10: cumulative(total.p10), p50: cumulative(total.p50), p90: cumulative(total.p90) };

    var sortedTotals = totals.slice().sort(function (a, b) { return a - b; });
    var peakWeek = 0;
    for (var i2 = 1; i2 < horizon; i2++) if (total.p50[i2] > total.p50[peakWeek]) peakWeek = i2;

    /* Safety stock: cover demand over lead time at the chosen service level,
       capped so stock on hand can be used before expiry at P50 demand. */
    var svc = Math.min(99, Math.max(50, cfg.serviceLevel));
    function windowDemand(arr, start, len) {
      var s = 0; for (var i = start; i < Math.min(horizon, start + len); i++) s += arr[i]; return s;
    }
    // Use the busiest lead-time window (around peak) — the binding constraint.
    var leadStart = Math.max(0, peakWeek - Math.floor(cfg.leadTime / 2));
    var leadP50 = windowDemand(total.p50, leadStart, cfg.leadTime);
    // interpolate band at service level between P50 and P90 (approx)
    var leadSvc = svc <= 50 ? leadP50
      : leadP50 + (windowDemand(total.p90, leadStart, cfg.leadTime) - leadP50) * Math.min(1, (svc - 50) / 40);
    var safetyStock = Math.max(0, Math.round(leadSvc - leadP50));
    var reorderPoint = Math.round(leadSvc);
    var expiryCap = Math.round(windowDemand(total.p50, leadStart, cfg.shelfLife));
    var maxStock = Math.min(reorderPoint + safetyStock, expiryCap);
    var expiryRisk = reorderPoint + safetyStock > expiryCap;

    return {
      cfg: cfg, horizon: horizon, visits: visits,
      weekly: total, active: active, placebo: placebo, cumulative: cum,
      totalKits: {
        p10: Math.round(percentile(sortedTotals, 10)),
        p50: Math.round(percentile(sortedTotals, 50)),
        p90: Math.round(percentile(sortedTotals, 90))
      },
      peak: { week: peakWeek, p50: Math.round(total.p50[peakWeek]), p90: Math.round(total.p90[peakWeek]) },
      safety: {
        safetyStock: safetyStock, reorderPoint: reorderPoint,
        maxStock: maxStock, expiryCap: expiryCap, expiryRisk: expiryRisk,
        leadDemandP50: Math.round(leadP50)
      }
    };
  }

  /* Sensitivity: vary one assumption at a time (±20%, or ±5pts for %),
     measure change in P50 total kits. Fewer paths for speed, same seed. */
  function sensitivity(input) {
    var base = Object.assign({}, DEFAULTS, input || {}, { paths: 500 });
    var baseTotal = simulate(base).totalKits.p50;
    var specs = [
      ['target', 'Enrolment target', 0.2],
      ['enrolWeeks', 'Enrolment pace (duration)', 0.2],
      ['discontinuation', 'Discontinuation %', 0.4],
      ['kitsActive', 'Kits per visit (active)', 0.5],
      ['visitInterval', 'Visit interval', 0.25],
      ['treatmentWeeks', 'Treatment duration', 0.2],
      ['kitsPlacebo', 'Kits per visit (placebo)', 0.5]
    ];
    return specs.map(function (sp) {
      var key = sp[0], frac = sp[2];
      var lo = Object.assign({}, base), hi = Object.assign({}, base);
      lo[key] = Math.max(key === 'discontinuation' ? 0 : 1, base[key] * (1 - frac));
      hi[key] = base[key] * (1 + frac);
      if (key === 'discontinuation') hi[key] = Math.min(60, hi[key]);
      var loT = simulate(lo).totalKits.p50, hiT = simulate(hi).totalKits.p50;
      return {
        key: key, label: sp[1], base: baseTotal,
        low: loT - baseTotal, high: hiT - baseTotal,
        swing: Math.abs(hiT - loT)
      };
    }).sort(function (a, b) { return b.swing - a.swing; });
  }

  /* Synthetic "actuals" for the forecast-vs-actual demo: first `weeks` weeks
     drawn around P50 with noise and a slight drift. Clearly synthetic. */
  function syntheticActuals(result, weeks, seed) {
    var rng = mulberry32(seed == null ? 7 : seed);
    var drift = 1.08; // actuals running 8% hot — shows recalibration value
    var actual = [], within = 0, cumA = 0, cumF = 0;
    for (var w = 0; w < weeks; w++) {
      var a = Math.max(0, Math.round(result.weekly.p50[w] * drift * (1 + 0.16 * normal(rng))));
      actual.push(a); cumA += a; cumF += result.weekly.p50[w];
      if (a >= result.weekly.p10[w] && a <= result.weekly.p90[w]) within++;
    }
    var factor = cumF > 0 ? cumA / cumF : 1;
    var recalibrated = result.weekly.p50.map(function (v, i) {
      return i < weeks ? actual[i] : v * factor;
    });
    return {
      actual: actual, weeks: weeks,
      coverage: weeks ? Math.round(100 * within / weeks) : 0,
      cumActual: cumA, cumForecast: Math.round(cumF),
      factor: factor, recalibrated: recalibrated
    };
  }

  return {
    DEFAULTS: DEFAULTS, simulate: simulate, sensitivity: sensitivity,
    syntheticActuals: syntheticActuals, percentile: percentile,
    mulberry32: mulberry32, visitWeeks: visitWeeks
  };
});
