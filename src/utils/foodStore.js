/**
 * Custom Food Store and Food Lookups for Elevate with Malek.
 * Preserves historical daily logs so modifying/deleting custom foods does not corrupt historical entries.
 */

import { MEALS, EXTRAS, CALREF } from '../data/referenceFoods.js';

/**
 * Get option for a given meal key (b, s, l, etc.) and selection value (number or custom 'c0', 'c1').
 */
export function getMealOption(key, sel, customFoods = {}) {
  if (sel === undefined || sel === null) return null;
  if (typeof sel === 'string' && sel.startsWith('c')) {
    const idx = parseInt(sel.slice(1), 10);
    const list = customFoods[key] || [];
    return list[idx] || null;
  }
  const mealConfig = MEALS[key];
  if (!mealConfig || !mealConfig.opts) return null;
  return mealConfig.opts[sel] || null;
}

/**
 * Get extra item by index (number or custom 'c0', 'c1').
 */
export function getExtraOption(sel, customFoods = {}) {
  if (sel === undefined || sel === null) return null;
  if (typeof sel === 'string' && sel.startsWith('c')) {
    const idx = parseInt(sel.slice(1), 10);
    const list = customFoods.extras || [];
    return list[idx] || null;
  }
  return EXTRAS[sel] || null;
}

/**
 * Calculates total macros for a given daily log entry.
 */
export function calculateDailyTotals(dayLog = {}, customFoods = {}) {
  let k = 0, p = 0, f = 0, c = 0;

  // Process reference meals
  for (const key in MEALS) {
    const sel = dayLog[key];
    const opt = getMealOption(key, sel, customFoods);
    if (opt) {
      k += Number(opt.k) || 0;
      p += Number(opt.p) || 0;
      f += Number(opt.f) || 0;
      c += Number(opt.c) || 0;
    }
  }

  // Process extras
  const extrasList = Array.isArray(dayLog.extras) ? dayLog.extras : [];
  extrasList.forEach((item) => {
    // Item can be an index or a custom snapshot object
    if (typeof item === 'object' && item !== null && item.k != null) {
      k += Number(item.k) || 0;
      p += Number(item.p) || 0;
      f += Number(item.f) || 0;
      c += Number(item.c) || 0;
    } else {
      const opt = getExtraOption(item, customFoods);
      if (opt) {
        k += Number(opt.k) || 0;
        p += Number(opt.p) || 0;
        f += Number(opt.f) || 0;
        c += Number(opt.c) || 0;
      }
    }
  });

  // Include direct manual override totals if present
  if (dayLog.manualTotals) {
    if (dayLog.manualTotals.k) k = Number(dayLog.manualTotals.k);
    if (dayLog.manualTotals.p) p = Number(dayLog.manualTotals.p);
    if (dayLog.manualTotals.f) f = Number(dayLog.manualTotals.f);
    if (dayLog.manualTotals.c) c = Number(dayLog.manualTotals.c);
  }

  return { k, p, f, c };
}

/**
 * Combines all reference and custom food names for quick search / autocompletion.
 */
export function getAllFoodItems(customFoods = {}) {
  const mine = Object.keys(customFoods)
    .filter((k) => k !== '_ts')
    .flatMap((k) => customFoods[k] || []);

  const builtin = [
    ...Object.values(MEALS).flatMap((m) => m.opts || []),
    ...EXTRAS,
    ...CALREF.flatMap((g) => g.items || [])
  ];

  const map = new Map();
  [...mine, ...builtin].forEach((item) => {
    if (item && item.t && !map.has(item.t)) {
      map.set(item.t, item);
    }
  });

  return [...map.values()];
}
