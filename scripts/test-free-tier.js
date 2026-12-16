/* global console */
import assert from 'node:assert';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';
import * as client from '../src/lib/access.js';

const require = createRequire(import.meta.url);
const server = require('../functions/lib/freeTier.js');
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');

console.log('Testing free-tier logic...');

const NOW = Date.UTC(2026, 0, 1, 12);
const DAY = 24 * 60 * 60 * 1000;

const fresh = { role: 'client', subscriptionStatus: 'pending', accountApproved: false };
const legacyPaid = { ...fresh, subscriptionStatus: 'active', accountApproved: true };
const paidExpired = {
  ...legacyPaid,
  subscriptionStatus: 'expired',
  purchasedAt: NOW - 40 * DAY,
  purchaseSnapshot: { packageId: 'momentum', durationMonths: 1 }
};
const freeActive = {
  ...fresh,
  plan: 'free',
  freeStartedAt: NOW - 2 * DAY,
  freeEndsAt: NOW + 5 * DAY
};
const freeEnded = {
  ...fresh,
  plan: 'free',
  freeStartedAt: NOW - 10 * DAY,
  freeEndsAt: NOW - DAY
};
const admin = { ...fresh, role: 'admin' };
const withHistory = { ...fresh, purchaseHistory: [{ packageId: 'foundation' }] };
const withSnapshot = { ...fresh, purchaseSnapshot: { packageId: 'momentum' } };
const withConfirmedPackage = { ...fresh, packageId: 'foundation', confirmedAt: NOW - DAY };

// --- Eligibility: one week, only for genuinely new accounts ---
assert.deepStrictEqual(server.canStartFreeWeek(fresh), { ok: true, reason: 'ok' });
assert.strictEqual(server.canStartFreeWeek(freeActive).reason, 'already_used');
assert.strictEqual(server.canStartFreeWeek(freeEnded).reason, 'already_used');
assert.strictEqual(server.canStartFreeWeek(legacyPaid).reason, 'paid_history');
assert.strictEqual(server.canStartFreeWeek(paidExpired).reason, 'paid_history');
assert.strictEqual(server.canStartFreeWeek(admin).reason, 'admin');
assert.strictEqual(server.canStartFreeWeek(withHistory).reason, 'paid_history');
assert.strictEqual(server.canStartFreeWeek(withSnapshot).reason, 'paid_history');
assert.strictEqual(server.canStartFreeWeek(withConfirmedPackage).reason, 'paid_history');
assert.strictEqual(server.canStartFreeWeek(null).reason, 'no_profile');

// An account that used the week can never restart it, even after expiry.
assert.strictEqual(server.hasUsedFreeWeek(freeEnded), true);
assert.strictEqual(server.hasUsedFreeWeek({ plan: 'paid', freeEndsAt: NOW - DAY }), true);

// --- Server/client parity: the UI must agree with the callable ---
for (const [name, profile] of Object.entries({ fresh, legacyPaid, paidExpired, freeActive, freeEnded, admin, withHistory, withSnapshot })) {
  assert.strictEqual(
    server.canStartFreeWeek(profile).reason,
    client.canStartFreeWeek(profile).reason,
    `startFreeWeek decision mismatch for ${name}`
  );
  assert.strictEqual(
    server.hasEverHadPaidSubscription(profile),
    client.hasEverHadPaidSubscription(profile),
    `paid-history detection mismatch for ${name}`
  );
  assert.strictEqual(
    server.isFreeWeekActive(profile, NOW),
    client.isFreeWeekActive(profile, NOW),
    `free-active mismatch for ${name}`
  );
  assert.strictEqual(
    server.isFreeWeekExpired(profile, NOW),
    client.isFreeWeekExpired(profile, NOW),
    `free-expired mismatch for ${name}`
  );
}

// --- Expiry is exact and server-time based (no cron needed) ---
assert.strictEqual(server.isFreeWeekActive({ plan: 'free', freeEndsAt: NOW + 1 }, NOW), true);
assert.strictEqual(server.isFreeWeekExpired({ plan: 'free', freeEndsAt: NOW }, NOW), true);
assert.strictEqual(server.isFreeWeekActive({ plan: 'free', freeEndsAt: null }, NOW), false);
assert.strictEqual(server.isFreeWeekActive({ plan: 'paid', freeEndsAt: NOW + DAY }, NOW), false);
assert.strictEqual(client.getFreeDaysLeft(freeActive, NOW), 5);
assert.strictEqual(client.getFreeDaysLeft(freeEnded, NOW), 0);

// --- Access states and feature gates ---
assert.strictEqual(client.getAccessState(fresh, NOW), 'none');
assert.strictEqual(client.getAccessState(legacyPaid, NOW), 'paid_active');
assert.strictEqual(client.getAccessState(paidExpired, NOW), 'paid_expired');
assert.strictEqual(client.getAccessState(freeActive, NOW), 'free_active');
assert.strictEqual(client.getAccessState(freeEnded, NOW), 'free_expired');
assert.strictEqual(client.getAccessState(admin, NOW), 'admin');

assert.strictEqual(client.canUseFeature(freeActive, 'daily_tracking', NOW).ok, true);
assert.strictEqual(client.canUseFeature(freeActive, 'onboarding', NOW).ok, true);
assert.strictEqual(client.canUseFeature(freeActive, 'notifications', NOW).ok, true);
assert.strictEqual(client.canUseFeature(freeActive, 'progress_basic', NOW).ok, true);
assert.strictEqual(client.canUseFeature(freeActive, 'ai_coach', NOW).reason, 'free_limited');
assert.strictEqual(client.canUseFeature(freeActive, 'videos_preview', NOW).ok, true);
assert.strictEqual(client.canUseFeature(freeActive, 'nutrition_plan', NOW).reason, 'free_locked');
assert.strictEqual(client.canUseFeature(freeActive, 'coach_files', NOW).reason, 'free_locked');
assert.strictEqual(client.canUseFeature(freeActive, 'transformations', NOW).reason, 'free_locked');
assert.strictEqual(client.canUseFeature(freeActive, 'progress_deep', NOW).reason, 'free_locked');
assert.strictEqual(client.canUseFeature(freeEnded, 'daily_tracking', NOW).reason, 'free_expired');
assert.strictEqual(client.canUseFeature(legacyPaid, 'nutrition_plan', NOW).ok, true);

// --- Banner visibility (state comes from the profile, never the UI) ---
assert.deepStrictEqual(client.shouldShowFreeBanner(null, { isLoggedIn: false }), { show: true, state: 'logged_out' });
assert.strictEqual(client.shouldShowFreeBanner(null, { isLoggedIn: true, nowMs: NOW }).show, false);
assert.strictEqual(client.shouldShowFreeBanner(admin, { isLoggedIn: true, nowMs: NOW }).show, false);
assert.strictEqual(client.shouldShowFreeBanner(legacyPaid, { isLoggedIn: true, nowMs: NOW }).show, false);
assert.strictEqual(client.shouldShowFreeBanner(paidExpired, { isLoggedIn: true, nowMs: NOW }).show, false);
assert.strictEqual(client.shouldShowFreeBanner(withSnapshot, { isLoggedIn: true, nowMs: NOW }).show, false);
assert.strictEqual(client.shouldShowFreeBanner(fresh, { isLoggedIn: true, nowMs: NOW }).state, 'eligible');
assert.strictEqual(client.shouldShowFreeBanner(freeActive, { isLoggedIn: true, nowMs: NOW }).state, 'free_active');
assert.strictEqual(client.shouldShowFreeBanner(freeEnded, { isLoggedIn: true, nowMs: NOW }).state, 'free_expired');

// --- Daily AI cap is enforced in the callable, not just the UI ---
assert.strictEqual(server.resolveAiDailyLimit(freeActive, 10, NOW), 1);
assert.strictEqual(server.resolveAiDailyLimit(freeEnded, 10, NOW), 10);
assert.strictEqual(server.resolveAiDailyLimit(legacyPaid, 10, NOW), 10);
assert.strictEqual(server.resolveAiDailyLimit(admin, 10, NOW), 10);

// --- Fields written by startFreeWeek ---
const fields = server.buildFreeWeekFields(NOW);
assert.strictEqual(fields.plan, 'free');
assert.strictEqual(fields.freeEndsAt.getTime() - fields.freeStartedAt.getTime(), 7 * DAY);
assert.strictEqual(fields.freeStartedAt.getTime(), NOW);
assert.strictEqual(Object.keys(fields).length, 3, 'No payment/subscription fields may be written');

// --- Static guards on the backend + rules (no accidental scope creep) ---
const rules = readFileSync(resolve(root, 'firestore.rules'), 'utf8');
assert.match(rules, /request\.resource\.data\.get\('plan', 'paid'\) == resource\.data\.get\('plan', 'paid'\)/, 'Client must not write plan');
assert.match(rules, /request\.resource\.data\.get\('freeStartedAt', null\) == resource\.data\.get\('freeStartedAt', null\)/, 'Client must not write freeStartedAt');
assert.match(rules, /request\.resource\.data\.get\('freeEndsAt', null\) == resource\.data\.get\('freeEndsAt', null\)/, 'Client must not write freeEndsAt');
assert.match(rules, /request\.resource\.data\.get\('plan', 'paid'\) == 'paid'/, 'New accounts must not self-assign free');
assert.match(rules, /subscriptionStatus == 'active'/, 'Existing paid-content gate must stay intact');

const functionsSource = readFileSync(resolve(root, 'functions', 'index.js'), 'utf8');
const callableBody = functionsSource.slice(
  functionsSource.indexOf('exports.startFreeWeek'),
  functionsSource.indexOf('const HMAC_FIELDS')
);
assert(callableBody.length > 0, 'startFreeWeek callable must exist');
for (const forbidden of ['subscriptionStatus', 'accountApproved', 'packageId', 'purchasedAt', 'purchaseSnapshot']) {
  assert.strictEqual(callableBody.includes(forbidden), false, `startFreeWeek must not touch ${forbidden}`);
}
assert.match(callableBody, /runTransaction/, 'startFreeWeek must be transaction-safe');
assert.match(callableBody, /email_verified/, 'startFreeWeek must require verified identity');

console.log('ALL FREE-TIER TESTS PASSED SUCCESSFULLY! ✅');
