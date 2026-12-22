/**
 * Free-week eligibility + limits. Pure helpers, no Firebase imports, so they
 * can be unit-tested without the emulator. Mirrored in src/lib/access.js for
 * the browser.
 *
 * KEEP IN SYNC: this file is the server half of src/lib/access.js. When you
 * change eligibility, expiry, access state, feature access or the AI cap,
 * make the same change in both files and extend the parity checks in
 * scripts/test-free-tier.js. Firestore rules and askAiCoach consume these
 * decisions, so a mismatch would let the callable and the UI disagree.
 */

const PLAN_FREE = 'free';
const PLAN_PAID = 'paid';
const FREE_WEEK_DAYS = 7;
const FREE_AI_MESSAGES_PER_DAY = 1;
const MS_PER_DAY = 24 * 60 * 60 * 1000;

function toMillis(value) {
  if (value == null) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (value instanceof Date) {
    const time = value.getTime();
    return Number.isFinite(time) ? time : null;
  }
  if (typeof value.toMillis === 'function') {
    try {
      const time = value.toMillis();
      return Number.isFinite(time) ? time : null;
    } catch {
      return null;
    }
  }
  if (typeof value.seconds === 'number') {
    return Number.isFinite(value.seconds) ? value.seconds * 1000 : null;
  }
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : null;
}

function getFreeEndsAtMs(profile) {
  return toMillis(profile?.freeEndsAt);
}

function getFreeStartedAtMs(profile) {
  return toMillis(profile?.freeStartedAt);
}

/** A confirmed payment sets subscriptionStatus='active'; that outranks `plan`. */
function hasActivePaidSubscription(profile) {
  return profile?.subscriptionStatus === 'active';
}

function isFreePlan(profile) {
  return profile?.plan === PLAN_FREE && !hasActivePaidSubscription(profile);
}

function hasEverHadPaidSubscription(profile) {
  if (!profile) return false;
  if (profile.purchasedAt) return true;
  if (profile.confirmedAt) return true;
  if (profile.purchasedPackageId) return true;
  if (profile.purchasedPackageName) return true;
  if (profile.purchaseSnapshot) return true;
  if (Array.isArray(profile.purchaseHistory) && profile.purchaseHistory.length > 0) return true;
  // Every real subscription lifecycle writes a status other than the default
  // 'pending' (active / expired / paused / cancelled ...).
  const status = profile.subscriptionStatus;
  return Boolean(status && status !== 'pending');
}

function hasUsedFreeWeek(profile) {
  return getFreeStartedAtMs(profile) != null
    || getFreeEndsAtMs(profile) != null
    || profile?.plan === PLAN_FREE;
}

function isFreeWeekActive(profile, nowMs = Date.now()) {
  if (!isFreePlan(profile)) return false;
  const endMs = getFreeEndsAtMs(profile);
  if (endMs == null) return false;
  return nowMs < endMs;
}

function isFreeWeekExpired(profile, nowMs = Date.now()) {
  if (!isFreePlan(profile)) return false;
  const endMs = getFreeEndsAtMs(profile);
  if (endMs == null) return false;
  return nowMs >= endMs;
}

function getFreeDaysLeft(profile, nowMs = Date.now()) {
  if (!isFreeWeekActive(profile, nowMs)) return 0;
  const endMs = getFreeEndsAtMs(profile);
  return Math.max(0, Math.ceil((endMs - nowMs) / MS_PER_DAY));
}

function getEffectivePlan(profile) {
  if (hasActivePaidSubscription(profile)) return PLAN_PAID;
  if (isFreePlan(profile)) return PLAN_FREE;
  return PLAN_PAID;
}

function canAccessPaidCoaching(profile) {
  return profile?.role === 'admin' || hasActivePaidSubscription(profile);
}

function canAccessFreeWeek(profile, nowMs = Date.now()) {
  return profile?.role !== 'admin' && isFreeWeekActive(profile, nowMs);
}

function hasAppAccess(profile, nowMs = Date.now()) {
  if (!profile) return false;
  if (profile.role === 'admin') return true;
  if (canAccessPaidCoaching(profile)) return true;
  if (canAccessFreeWeek(profile, nowMs)) return true;
  return false;
}

function getAccessState(profile, nowMs = Date.now()) {
  if (!profile) return 'none';
  if (profile.role === 'admin') return 'admin';
  if (hasActivePaidSubscription(profile)) return 'paid_active';
  if (isFreeWeekActive(profile, nowMs)) return 'free_active';
  if (isFreeWeekExpired(profile, nowMs)) return 'free_expired';
  if (profile.subscriptionStatus === 'expired') return 'paid_expired';
  if (profile.subscriptionStatus === 'paused') return 'paid_paused';
  return 'none';
}

function canStartFreeWeek(profile) {
  if (!profile) return { ok: false, reason: 'no_profile' };
  if (profile.role === 'admin') return { ok: false, reason: 'admin' };
  if (hasUsedFreeWeek(profile)) return { ok: false, reason: 'already_used' };
  if (hasEverHadPaidSubscription(profile)) return { ok: false, reason: 'paid_history' };
  if (hasActivePaidSubscription(profile)) return { ok: false, reason: 'already_active' };
  return { ok: true, reason: 'ok' };
}

/** Server-time fields written by the startFreeWeek transaction. */
function buildFreeWeekFields(nowMs = Date.now()) {
  return {
    plan: PLAN_FREE,
    // A free week is not a paid package. Clear the signup-time Momentum
    // placeholder so admin views cannot report a false 3-month subscription.
    packageId: null,
    freeStartedAt: new Date(nowMs),
    freeEndsAt: new Date(nowMs + FREE_WEEK_DAYS * MS_PER_DAY)
  };
}

/** Free accounts get one AI message/day; every other account keeps its limit. */
function resolveAiDailyLimit(profile, configuredLimit, nowMs = Date.now()) {
  return getAccessState(profile, nowMs) === 'free_active' ? FREE_AI_MESSAGES_PER_DAY : configuredLimit;
}

/** Locked features are enforced by rules + callable; this mirrors the UI. */
function canUseFeature(profile, feature, nowMs = Date.now()) {
  const access = getAccessState(profile, nowMs);
  if (access === 'admin' || access === 'paid_active') return { ok: true, reason: 'paid' };

  if (access === 'free_active') {
    if (feature === 'daily_tracking') return { ok: true, reason: 'free' };
    if (feature === 'onboarding') return { ok: true, reason: 'free' };
    if (feature === 'notifications') return { ok: true, reason: 'free' };
    if (feature === 'progress_basic') return { ok: true, reason: 'free' };
    if (feature === 'nutrition_plan') return { ok: true, reason: 'free' };
    if (feature === 'ai_coach') return { ok: true, reason: 'free_limited' };
    if (feature === 'videos_preview') return { ok: true, reason: 'free_limited' };
    return { ok: false, reason: 'free_locked' };
  }

  if (access === 'free_expired') return { ok: false, reason: 'free_expired' };
  if (access === 'paid_expired') return { ok: false, reason: 'paid_expired' };
  return { ok: false, reason: 'no_access' };
}

module.exports = {
  PLAN_FREE,
  PLAN_PAID,
  FREE_WEEK_DAYS,
  FREE_AI_MESSAGES_PER_DAY,
  MS_PER_DAY,
  toMillis,
  getFreeEndsAtMs,
  getFreeStartedAtMs,
  hasActivePaidSubscription,
  isFreePlan,
  hasEverHadPaidSubscription,
  hasUsedFreeWeek,
  isFreeWeekActive,
  isFreeWeekExpired,
  getFreeDaysLeft,
  getEffectivePlan,
  canAccessPaidCoaching,
  canAccessFreeWeek,
  hasAppAccess,
  getAccessState,
  canStartFreeWeek,
  buildFreeWeekFields,
  resolveAiDailyLimit,
  canUseFeature
};
