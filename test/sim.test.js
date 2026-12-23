// Run: node test/sim.test.js   (from the supplycast folder)
'use strict';
const assert = require('assert');
const Sim = require('../sim.js');

// percentile logic
assert.strictEqual(Sim.percentile([1, 2, 3, 4, 5], 50), 3);
assert.strictEqual(Sim.percentile([1, 2, 3, 4, 5], 10), 1.4);
assert.strictEqual(Sim.percentile([10], 90), 10);
assert.strictEqual(Sim.percentile([], 50), 0);

// seeded determinism
const a = Sim.simulate({ paths: 300, seed: 42 });
const b = Sim.simulate({ paths: 300, seed: 42 });
assert.deepStrictEqual(a.totalKits, b.totalKits, 'same seed => same result');
const c = Sim.simulate({ paths: 300, seed: 43 });
assert.notDeepStrictEqual(a.weekly.p50, c.weekly.p50, 'different seed => different paths');

// band ordering everywhere
for (let w = 0; w < a.horizon; w++) {
  assert(a.weekly.p10[w] <= a.weekly.p50[w] + 1e-9, 'p10<=p50 week ' + w);
  assert(a.weekly.p50[w] <= a.weekly.p90[w] + 1e-9, 'p50<=p90 week ' + w);
}
assert(a.totalKits.p10 <= a.totalKits.p50 && a.totalKits.p50 <= a.totalKits.p90);
assert(a.totalKits.p50 > 0 && a.peak.p50 > 0);

// more subjects => more kits; more discontinuation => fewer kits
const big = Sim.simulate({ paths: 400, seed: 1, target: 480 });
const small = Sim.simulate({ paths: 400, seed: 1, target: 120 });
assert(big.totalKits.p50 > small.totalKits.p50 * 2.5, 'target scales demand');
const drop = Sim.simulate({ paths: 400, seed: 1, discontinuation: 40 });
const keep = Sim.simulate({ paths: 400, seed: 1, discontinuation: 0 });
assert(drop.totalKits.p50 < keep.totalKits.p50, 'discontinuation reduces demand');

// safety stock respects expiry cap
assert(a.safety.maxStock <= a.safety.expiryCap, 'max stock capped by expiry');
assert(a.safety.safetyStock >= 0 && a.safety.reorderPoint > 0);

// sensitivity returns ranked drivers
const sens = Sim.sensitivity({ seed: 5 });
assert.strictEqual(sens.length, 7);
for (let i = 1; i < sens.length; i++) assert(sens[i - 1].swing >= sens[i].swing, 'sorted by swing');

// synthetic actuals + coverage + recalibration
const act = Sim.syntheticActuals(a, 12);
assert.strictEqual(act.actual.length, 12);
assert(act.coverage >= 0 && act.coverage <= 100);
assert(act.factor > 0.8 && act.factor < 1.4, 'recalibration factor sane: ' + act.factor);

console.log('All SupplyCast sim tests passed.');
console.log('Default P50 total kits:', a.totalKits.p50, '| P10–P90:', a.totalKits.p10, '–', a.totalKits.p90);
console.log('Peak week', a.peak.week, 'P50', a.peak.p50, 'kits | safety stock', a.safety.safetyStock);
console.log('Top sensitivity driver:', sens[0].label, '(swing', sens[0].swing, 'kits)');
