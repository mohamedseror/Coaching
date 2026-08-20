/* global console */
/* eslint-disable no-unused-vars */
import assert from 'node:assert';
import {
  calcTargets,
  rateBand,
  basisWeight,
  targetsMoved,
  validProfile,
  validTargets,
  macroHints,
  macroMismatch,
  project
} from '../src/utils/nutritionEngine.js';

console.log('Testing nutritionEngine.js...');

// Test 1: Male cut targets
const m = calcTargets({ sex: 'm', age: 30, ht: 175, w: 90, act: 1.55, gw: 80 });
assert.strictEqual(m.klo, 2050, 'Male cut klo should be 2050');
assert.strictEqual(m.khi, 2150, 'Male cut khi should be 2150');
assert.strictEqual(m.plo, 160, 'Male cut plo should be 160');
assert.strictEqual(m.phi, 176, 'Male cut phi should be 176');

// Test 2: Female cut targets
const f = calcTargets({ sex: 'f', age: 30, ht: 165, w: 70, act: 1.375, gw: 60 });
assert.strictEqual(f.klo, 1400, 'Female cut klo should be 1400');
assert.strictEqual(f.khi, 1500, 'Female cut khi should be 1500');
assert.strictEqual(f.plo, 120, 'Female cut plo should be 120');
assert.strictEqual(f.phi, 132, 'Female cut phi should be 132');

// Test 3: Rate band
const band = rateBand(99.6);
assert.strictEqual(band.lo, '0.5', 'Rate band lo should be 0.5');
assert.strictEqual(band.hi, '1.0', 'Rate band hi should be 1.0');

// Test 4: basisWeight
const series = [
  { date: '2026-07-01', w: 105 },
  { date: '2026-07-25', w: 100 },
  { date: '2026-07-29', w: 99.2 }
];
assert.strictEqual(basisWeight(series, '2026-07-30'), 99.6, 'basisWeight should average last 14 days only');

// Test 5: targetsMoved
assert.strictEqual(targetsMoved({ klo: 2250 }, { klo: 2201 }), false, 'Difference of 49 kcal is not target moved');
assert.strictEqual(targetsMoved({ klo: 2250 }, { klo: 2200 }), true, 'Difference of 50 kcal is target moved');

// Test 6: macroHints
const hints = macroHints({ klo: 2000, khi: 2200, plo: 150, phi: 170 });
assert(hints.flo > 0 && hints.fhi > hints.flo, 'Macro hints fat ranges calculated');
assert(hints.clo >= 0 && hints.chi > hints.clo, 'Macro hints carb ranges calculated');

// Test 7: macroMismatch
assert.strictEqual(macroMismatch({ k: 2000, p: 150, f: 60, c: 215 }), false, 'Matching macros');
assert.strictEqual(macroMismatch({ k: 2000, p: 50, f: 10, c: 20 }), true, 'Mismatched macros');

// Test 8: project
const proj = project({ sex: 'm', age: 30, ht: 175, act: 1.55, klo: 2000, khi: 2100, gw: 80 }, 90, '2026-08-01');
assert(proj.length > 0, 'Projection generates points');
assert.strictEqual(proj[proj.length - 1].w, 80, 'Projection reaches goal weight');

console.log('ALL NUTRITION ENGINE TESTS PASSED SUCCESSFULLY! ✅');
