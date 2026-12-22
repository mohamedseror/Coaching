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
const paidPaused = { ...paidExpired, subscriptionStatus: 'paused' };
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

// --- Assessment gate: the boolean alone is not enough ---
const completeAssessment = {
  ...freeActive,
  onboardingCompleted: true,
  displayName: 'Mohamed',
  gender: 'm',
  age: 25,
  height: 175,
  weight: 80,
  targetWeight: 72,
  activityLevel: 1.375,
  mainGoal: 'lose_fat',
  assessmentFrontPhoto: 'https://res.cloudinary.com/example/front.jpg',
  assessmentSidePhoto: 'https://res.cloudinary.com/example/side.jpg'
};
assert.strictEqual(client.hasCompletedProfileAssessment(completeAssessment), true);
assert.strictEqual(client.hasCompletedProfileAssessment({ ...completeAssessment, assessmentSidePhoto: '' }), false);
assert.strictEqual(client.hasCompletedProfileAssessment({ ...completeAssessment, onboardingCompleted: false }), false);
assert.strictEqual(client.hasCompletedProfileAssessment({ ...completeAssessment, weight: null }), false);
assert.strictEqual(client.hasContactPhone({ contactPhone: '+20 100 123 4567' }), true);
assert.strictEqual(client.hasContactPhone({ phone: '01001234567' }), true);
assert.strictEqual(client.hasContactPhone({ contactPhone: '12345' }), false);
assert.strictEqual(client.hasContactPhone({}), false);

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
assert.strictEqual(client.canUseFeature(freeActive, 'nutrition_plan', NOW).reason, 'free');
assert.strictEqual(server.canUseFeature(freeActive, 'nutrition_plan', NOW).reason, 'free');
assert.strictEqual(client.canUseFeature(freeActive, 'coach_files', NOW).reason, 'free_locked');
assert.strictEqual(client.canUseFeature(freeActive, 'transformations', NOW).reason, 'free_locked');
assert.strictEqual(client.canUseFeature(freeActive, 'progress_deep', NOW).reason, 'free_locked');
assert.strictEqual(client.canUseFeature(freeEnded, 'daily_tracking', NOW).reason, 'free_expired');
assert.strictEqual(client.canUseFeature(legacyPaid, 'nutrition_plan', NOW).ok, true);

// --- Banner visibility (state comes from the profile, never the UI) ---
assert.deepStrictEqual(client.shouldShowFreeBanner(null, { isLoggedIn: false }), { show: true, state: 'logged_out' });
assert.deepStrictEqual(client.shouldShowFreeBanner(null, { isLoggedIn: false, isAdmin: true }), { show: false, state: 'admin' });
assert.deepStrictEqual(client.shouldShowFreeBanner(null, { isLoggedIn: true, nowMs: NOW }), { show: false, state: 'no_profile' });
assert.strictEqual(client.shouldShowFreeBanner(admin, { isLoggedIn: true, nowMs: NOW }).show, false);
assert.strictEqual(client.shouldShowFreeBanner({ ...admin, role: 'client' }, { isLoggedIn: true, isAdmin: true, nowMs: NOW }).show, false);
assert.strictEqual(client.shouldShowFreeBanner(legacyPaid, { isLoggedIn: true, nowMs: NOW }).show, false);
assert.strictEqual(client.shouldShowFreeBanner(paidExpired, { isLoggedIn: true, nowMs: NOW }).show, false);
assert.strictEqual(client.shouldShowFreeBanner(paidPaused, { isLoggedIn: true, nowMs: NOW }).show, false);
assert.strictEqual(client.shouldShowFreeBanner(withHistory, { isLoggedIn: true, nowMs: NOW }).show, false);
assert.strictEqual(client.shouldShowFreeBanner(withSnapshot, { isLoggedIn: true, nowMs: NOW }).show, false);
assert.strictEqual(client.shouldShowFreeBanner({ ...fresh, plan: 'free' }, { isLoggedIn: true, nowMs: NOW }).show, false);
assert.strictEqual(client.shouldShowFreeBanner(fresh, { isLoggedIn: true, nowMs: NOW }).state, 'eligible');
assert.strictEqual(client.shouldShowFreeBanner(freeActive, { isLoggedIn: true, nowMs: NOW }).state, 'free_active');
assert.strictEqual(client.shouldShowFreeBanner(freeEnded, { isLoggedIn: true, nowMs: NOW }).state, 'free_expired');

// --- Post-sign-in banner routing: a logged-out subscriber never starts free ---
assert.deepStrictEqual(client.resolveFreeBannerAction(fresh, { nowMs: NOW }), { action: 'start', reason: 'eligible' });
assert.deepStrictEqual(client.resolveFreeBannerAction(freeActive, { nowMs: NOW }), { action: 'dashboard', reason: 'free_active' });
assert.deepStrictEqual(client.resolveFreeBannerAction(freeEnded, { nowMs: NOW }), { action: 'packages', reason: 'free_expired' });
assert.deepStrictEqual(client.resolveFreeBannerAction(admin, { isAdmin: true, nowMs: NOW }), { action: 'dashboard', reason: 'admin' });
assert.deepStrictEqual(client.resolveFreeBannerAction(legacyPaid, { nowMs: NOW }), { action: 'dashboard', reason: 'paid_active' });
assert.deepStrictEqual(client.resolveFreeBannerAction(paidExpired, { nowMs: NOW }), { action: 'packages', reason: 'paid_expired' });
assert.deepStrictEqual(client.resolveFreeBannerAction(paidPaused, { nowMs: NOW }), { action: 'packages', reason: 'paid_expired' });
assert.deepStrictEqual(client.resolveFreeBannerAction(withSnapshot, { nowMs: NOW }), { action: 'dashboard', reason: 'paid_history' });
assert.deepStrictEqual(client.resolveFreeBannerAction(withHistory, { nowMs: NOW }), { action: 'dashboard', reason: 'paid_history' });
assert.deepStrictEqual(client.resolveFreeBannerAction(null, { nowMs: NOW }), { action: 'notice', reason: 'no_profile' });
for (const [name, profile] of Object.entries({ admin, legacyPaid, paidExpired, paidPaused, withHistory, withSnapshot })) {
  assert.notStrictEqual(
    client.resolveFreeBannerAction(profile, { isAdmin: profile.role === 'admin', nowMs: NOW }).action,
    'start',
    `Banner sign-in must not start a free week for ${name}`
  );
}

// --- Callable refusals become copy keys, never raw Firebase text ---
assert.strictEqual(client.getFreeStartNoticeKey({ code: 'functions/permission-denied' }), 'notAllowed');
assert.strictEqual(client.getFreeStartNoticeKey({ code: 'functions/not-found' }), 'refresh');
assert.strictEqual(client.getFreeStartNoticeKey({ code: 'functions/unauthenticated' }), 'loginAgain');
assert.strictEqual(client.getFreeStartNoticeKey({ code: 'functions/failed-precondition', message: 'Please verify your identity first.' }), 'verifyIdentity');
assert.strictEqual(client.getFreeStartNoticeKey({ code: 'functions/failed-precondition', message: 'Already used free week.' }), 'unavailable');
assert.strictEqual(client.getFreeStartNoticeKey(null), 'generic');

// --- Daily AI cap is enforced in the callable, not just the UI ---
assert.strictEqual(server.resolveAiDailyLimit(freeActive, 10, NOW), 1);
assert.strictEqual(server.resolveAiDailyLimit(freeEnded, 10, NOW), 10);
assert.strictEqual(server.resolveAiDailyLimit(legacyPaid, 10, NOW), 10);
assert.strictEqual(server.resolveAiDailyLimit(admin, 10, NOW), 10);
assert.strictEqual(client.resolveAiDailyLimit(freeActive, 10, NOW), 1, 'Client must mirror AI cap');
assert.strictEqual(client.resolveAiDailyLimit({ ...freeActive, plan: 'free', subscriptionStatus: 'active', freeEndsAt: NOW + 5 * DAY }, 10, NOW), 10, 'Paid active wins over free for AI cap');

// --- Edge case 1: buying during an active free week gives immediate full access ---
// Payment confirmation sets subscriptionStatus='active' and plan='paid'. The
// active subscription wins everywhere, and the stale free timestamps do not
// block access.
const freeActiveThenBought = {
  ...freeActive,
  plan: 'paid',
  subscriptionStatus: 'active',
  accountApproved: true,
  purchasedAt: NOW,
  purchaseSnapshot: { packageId: 'momentum', durationMonths: 1 }
};
assert.strictEqual(client.getAccessState(freeActiveThenBought, NOW), 'paid_active');
assert.strictEqual(server.getAccessState(freeActiveThenBought, NOW), 'paid_active');
assert.strictEqual(client.canUseFeature(freeActiveThenBought, 'nutrition_plan', NOW).ok, true);
assert.strictEqual(client.canUseFeature(freeActiveThenBought, 'coach_files', NOW).ok, true);
assert.strictEqual(server.resolveAiDailyLimit(freeActiveThenBought, 10, NOW), 10);
assert.strictEqual(client.isFreeWeekActive(freeActiveThenBought, NOW), false);
assert.strictEqual(client.isFreePlan(freeActiveThenBought), false);

// --- Edge case 2: free week ended, user paid -> admin can activate normally ---
// The admin activation guard must only block ACTIVE free weeks. An expired-free
// account that paid is no longer in an active free week, so the guard does not
// block it; activation also sets plan='paid'.
const expiredFreePaidThenActivated = {
  ...freeEnded,
  plan: 'paid',
  subscriptionStatus: 'active',
  accountApproved: true,
  purchasedAt: NOW,
  purchasedPackageDurationMonths: 1,
  purchaseSnapshot: { packageId: 'momentum', durationMonths: 1 }
};
assert.strictEqual(client.isFreeWeekActive(freeEnded, NOW), false, 'Expired free week is not active');
assert.strictEqual(client.isFreeWeekExpired(freeEnded, NOW), true);
assert.strictEqual(client.getAccessState(expiredFreePaidThenActivated, NOW), 'paid_active');
assert.strictEqual(client.canUseFeature(expiredFreePaidThenActivated, 'nutrition_plan', NOW).ok, true);
assert.strictEqual(server.canUseFeature(expiredFreePaidThenActivated, 'videos_preview', NOW).ok, true);

// --- Fields written by startFreeWeek ---
const fields = server.buildFreeWeekFields(NOW);
assert.strictEqual(fields.plan, 'free');
assert.strictEqual(fields.packageId, null);
assert.strictEqual(fields.freeEndsAt.getTime() - fields.freeStartedAt.getTime(), 7 * DAY);
assert.strictEqual(fields.freeStartedAt.getTime(), NOW);
assert.strictEqual(Object.keys(fields).length, 4, 'No payment/subscription fields may be written');

// --- Static guards on the backend + rules (no accidental scope creep) ---
const rules = readFileSync(resolve(root, 'firestore.rules'), 'utf8');
assert.match(rules, /request\.resource\.data\.get\('plan', 'paid'\) == resource\.data\.get\('plan', 'paid'\)/, 'Client must not write plan');
assert.match(rules, /request\.resource\.data\.get\('freeStartedAt', null\) == resource\.data\.get\('freeStartedAt', null\)/, 'Client must not write freeStartedAt');
assert.match(rules, /request\.resource\.data\.get\('freeEndsAt', null\) == resource\.data\.get\('freeEndsAt', null\)/, 'Client must not write freeEndsAt');
assert.match(rules, /request\.resource\.data\.get\('plan', 'paid'\) == 'paid'/, 'New accounts must not self-assign free');
assert.match(rules, /subscriptionStatus == 'active'/, 'Existing paid-content gate must stay intact');
assert.match(rules, /canReadPaidContent\(\) \|\| \(/, 'Videos must allow active free preview reads');
assert.match(rules, /resource\.data\.get\('freePreview', false\) == true/, 'Video preview must require freePreview flag');
assert.match(rules, /match \/proposedPlans\/\{planId\} \{[\s\S]*?canReadPaidContent\(\)/, 'Proposed plans must be gated from free users');
assert.match(rules, /match \/clientFiles\/\{fileId\} \{[\s\S]*?canReadPaidContent\(\)/, 'Client files must be gated from free users');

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

assert.match(functionsSource, /exports\.askAiCoach[\s\S]*?resolveAiDailyLimit/, 'askAiCoach must cap free AI usage server-side');
assert.match(functionsSource, /exports\.askAiCoach[\s\S]*?free_expired/, 'askAiCoach must reject expired free users');
assert.match(functionsSource, /exports\.paymobWebhook[\s\S]*?plan: 'paid'/, 'Webhook confirmation must set plan to paid');
assert.match(functionsSource, /where\('subscriptionStatus', '==', 'active'\)/, 'Schedulers must only target active subscriptions');

const adminSource = readFileSync(resolve(root, 'src', 'pages', 'AdminPanel.jsx'), 'utf8');
assert.match(adminSource, /if \(isFreeWeekActive\(client\)\) \{/, 'Admin activation must block only an ACTIVE free week');
assert.match(adminSource, /Buying during an active free week must grant full access at once\./, 'Admin confirmation must set plan to paid');
assert.match(adminSource, /subscriptionStatus: 'active',[\s\S]*?plan: 'paid',/, 'Admin confirmation updates must include plan paid');
assert.match(adminSource, /plan: 'paid',\s*updatedAt: serverTimestamp\(\)/, 'Admin activation must set plan to paid');

const appSource = readFileSync(resolve(root, 'src', 'App.jsx'), 'utf8');
assert.match(appSource, /resolveFreeBannerAction\(latestProfile/, 'Banner actions must re-decide from the live profile');
assert.match(appSource, /if \(decision\.action !== 'start'\)/, 'Non-eligible accounts must never call the callable');
assert.match(appSource, /handleAuthSuccess\(\{ profile, user \}\)/, 'Post-auth routing must wait for the loaded profile at App level');
assert.match(appSource, /authOpen && \(!user \|\| profileLoading \|\| !profile\)/, 'Auth modal must stay mounted until the profile is ready');
assert.match(appSource, /setFreeBannerNoticeKey\(getFreeStartNoticeKey\(error\)\)/, 'Callable refusals must map to friendly copy keys');
assert.match(appSource, /notice=\{freeBannerNoticeKey \? t\(`freeBanner\.notice\.\$\{freeBannerNoticeKey\}`\) : ''\}/, 'Notices must be translated at render time');
assert.match(appSource, /followFreeBannerDecision[\s\S]*?setRouteNotFound\(false\);[\s\S]*?setView\('dashboard'\)/, 'Banner dashboard routing must clear a not-found route');
assert.match(appSource, /handleAuthSuccess[\s\S]*?setRouteNotFound\(false\);[\s\S]*?setView\('dashboard'\)/, 'Post-auth dashboard routing must clear a not-found route');
assert.strictEqual(/setFreeBannerNotice(?:Key)?\((?:error|t\()/.test(appSource), false, 'Raw error text must never reach the banner');

// --- Emulator-only safety guards ---
assert.match(functionsSource, /process\.env\.FUNCTIONS_EMULATOR === 'true' && process\.env\.MOCK_GEMINI === '1'/, 'MOCK_GEMINI must require the Functions emulator');
assert.strictEqual((functionsSource.match(/process\.env\.MOCK_GEMINI/g) || []).length, 1, 'MOCK_GEMINI must only be read in the single emulator guard');
assert.match(functionsSource, /if \(!apiKey && !USE_MOCK_GEMINI\)/, 'API-key bypass must use the emulator-only mock guard');
assert.match(functionsSource, /if \(USE_MOCK_GEMINI\) \{/, 'Mock Gemini reply must use the emulator-only mock guard');

const firebaseSource = readFileSync(resolve(root, 'src', 'firebase.js'), 'utf8');
assert.match(firebaseSource, /\['localhost', '127\.0\.0\.1'\]\.includes\(window\.location\.hostname\)/, 'Emulator connection must be limited to local hostnames');
assert.match(firebaseSource, /VITE_USE_FIREBASE_EMULATORS === 'true' && isLocalHost/, 'Emulator connection must require the explicit env flag AND local hostname');

const collectionHookSource = readFileSync(resolve(root, 'src', 'hooks', 'useFirestoreCollection.js'), 'utf8');
assert.match(collectionHookSource, /options\.enabled !== false/, 'Collection hook must support callers disabling restricted queries');
const dashboardSource = readFileSync(resolve(root, 'src', 'pages', 'Dashboard.jsx'), 'utf8');
assert.match(dashboardSource, /canUseFeature\(profile, 'videos_preview', nowMs\)\.ok/, 'Videos query must be gated by access state');
assert.match(dashboardSource, /enabled: canReadVideos/, 'Videos query must not run when the account cannot read videos');
console.log('ALL FREE-TIER TESTS PASSED SUCCESSFULLY! ✅');





