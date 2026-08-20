/**
 * Core Nutrition & Progress Calculation Engine for Elevate with Malek
 * Transferred directly from Reference Project (public/calc.js & public/state.js)
 */

/**
 * Mifflin-St Jeor BMR & TDEE target calculations.
 * @param {Object} p - { sex, age, ht, w, act, gw }
 * @returns {Object} - { klo, khi, plo, phi, tdee }
 */
export function calcTargets(p) {
  const sex = p.sex || 'm';
  const age = Number(p.age) || 25;
  const ht = Number(p.ht) || 170;
  const w = Number(p.w) || 70;
  const act = Number(p.act) || 1.375;
  const gw = p.gw !== undefined && p.gw !== null ? Number(p.gw) : w;

  const bmr = 10 * w + 6.25 * ht - 5 * age + (sex === 'm' ? 5 : -161);
  const tdee = Math.round(bmr * act);

  // Deficit based on body weight (~0.75% body weight / week = 8.25 kcal / kg / day)
  const delta = gw < w ? -Math.min(1100, Math.max(300, 8.25 * w)) : gw > w ? 300 : 0;

  // BMR floor: 1250 kcal rounded to nearest 50
  const floor = Math.max(1250, Math.ceil(bmr / 50) * 50);
  const mid = Math.max(floor, Math.round((tdee + delta) / 50) * 50);

  const proteinWeight = gw < w ? gw : w;
  const phi = Math.min(300, Math.round(2.2 * proteinWeight));
  const plo = Math.min(phi, Math.round(2.0 * proteinWeight));

  return {
    klo: mid - 50,
    khi: mid + 50,
    plo,
    phi,
    tdee
  };
}

/**
 * Weight loss rate band: 0.5% - 1.0% of body weight per week.
 */
export function rateBand(w) {
  const weight = Number(w) || 70;
  return {
    lo: (0.005 * weight).toFixed(1),
    hi: (0.01 * weight).toFixed(1)
  };
}

/**
 * Calculates basis weight as average of weigh-ins in the last `days` days (default 14 days).
 * Falls back to latest weigh-in if no entries within window.
 */
export function basisWeight(ws = [], asOfDate = new Date().toISOString().split('T')[0], days = 14) {
  if (!ws || !ws.length) return null;
  const cut = new Date(asOfDate + 'T12:00:00').getTime() - days * 864e5;
  const win = ws.filter((p) => new Date(p.date + 'T12:00:00').getTime() >= cut);
  const use = win.length ? win : [ws[ws.length - 1]];
  const sum = use.reduce((acc, p) => acc + Number(p.w), 0);
  return sum / use.length;
}

/**
 * Checks if calorie target moved by at least 50 kcal (a full rounding step).
 */
export function targetsMoved(a, b) {
  if (!a || !b) return true;
  return Math.abs(Number(a.klo) - Number(b.klo)) >= 50;
}

/**
 * Validates physical profile bounds.
 */
export function validProfile(p) {
  if (!p) return false;
  const age = Number(p.age);
  const ht = Number(p.ht);
  const w = Number(p.w);
  const gw = Number(p.gw);
  const goalBmi = gw / (ht / 100) ** 2;

  return (
    age >= 18 &&
    age <= 100 &&
    ht >= 120 &&
    ht <= 230 &&
    w >= 30 &&
    w <= 300 &&
    gw >= 30 &&
    gw <= 300 &&
    goalBmi >= 18.5 &&
    goalBmi <= 40
  );
}

/**
 * Validates calculated nutrition targets bounds.
 */
export function validTargets(t) {
  if (!t) return false;
  return (
    t.klo >= 1200 &&
    t.khi >= t.klo &&
    t.khi <= 6000 &&
    t.plo >= 40 &&
    t.phi >= t.plo &&
    t.phi <= 300
  );
}

/**
 * Calculates fat and carb macro hints based on target calorie & protein midpoints.
 */
export function macroHints(g) {
  const kmid = (Number(g.klo) + Number(g.khi)) / 2;
  const pmid = (Number(g.plo) + Number(g.phi)) / 2;
  const flo = Math.round((kmid * 0.25) / 9);
  const preferredFhi = Math.round((kmid * 0.3) / 9);
  const clo = Math.max(0, Math.round((kmid - pmid * 4 - preferredFhi * 9) / 4));
  const chi = Math.max(0, Math.round((kmid - pmid * 4 - flo * 9) / 4));

  return { flo, fhi: preferredFhi, clo, chi };
}

/**
 * Detects if logged calories mismatch calculated macros (P*4 + F*9 + C*4) by > 10%.
 */
export function macroMismatch(o) {
  const k = Number(o.k || o.calories) || 0;
  const p = Number(o.p || o.protein) || 0;
  const f = Number(o.f || o.fat) || 0;
  const c = Number(o.c || o.carbs) || 0;
  const macroCalories = p * 4 + f * 9 + c * 4;
  return k > 0 && Math.abs(k - macroCalories) / k > 0.1;
}

/**
 * Generates weight projection curve points up to 60 weeks into the future.
 */
export function project(profile, fromW, fromDate) {
  const g = profile || {};
  const gw = Number(g.gw) || fromW;
  const intake = ((Number(g.klo) || 2000) + (Number(g.khi) || 2000)) / 2;
  const dir = gw < fromW ? -1 : 1;
  const pts = [];
  let w = fromW;
  let d = new Date(fromDate + 'T12:00:00');

  for (let i = 0; i < 60 && (gw - w) * dir > 0; i++) {
    const tdee = g.ht
      ? calcTargets({ sex: g.sex, age: g.age, ht: g.ht, act: g.act, w, gw }).tdee
      : 27.4 * w;
    w -= ((tdee - intake) * 7) / 7700;
    d = new Date(d.getTime() + 7 * 864e5);
    pts.push({
      date: d.toISOString().slice(0, 10),
      w: dir < 0 ? Math.max(w, gw) : Math.min(w, gw)
    });
  }
  return pts;
}
