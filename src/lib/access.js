/**
 * Central free-tier / plan access model.
 *
 * Existing accounts without plan fields behave exactly as today (paid / no free).
 * A free account must NOT use subscriptionStatus: 'active'.
 * An active paid subscription always WINS over a stale `plan: 'free'` value.
 *
 * KEEP IN SYNC: functions/lib/freeTier.js mirrors the decisions in this file
 * so the callable backend and the browser cannot disagree. When you change
 * eligibility, expiry, access state or the AI cap here, make the same change
 * there and extend the parity checks in scripts/test-free-tier.js.
 */

export const PLAN_FREE = 'free';
export const PLAN_PAID = 'paid';

export const FREE_WEEK_DAYS = 7;
export const FREE_AI_MESSAGES_PER_DAY = 1;

export const FREE_FEATURES = Object.freeze({
  landing: true,
  onboarding: true,
  basicNotifications: true,
  dailyTracking: true,
  progressBasicSummary: true,
  nutritionPlanFromCoach: true,
  aiCoachLimited: true,
  freePreviewVideos: true
});

export const LOCKED_FOR_FREE = Object.freeze({
  proposedPlanRequests: true,
  coachFiles: true,
  clientTransformations: true,
  nonPreviewVideos: true,
  deepProgressAnalytics: true
});

function toMillis(value) {
  if (value == null) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (value instanceof Date) {
    const t = value.getTime();
    return Number.isFinite(t) ? t : null;
  }
  if (typeof value?.toMillis === 'function') {
    try {
      const t = value.toMillis();
      return Number.isFinite(t) ? t : null;
    } catch {
      return null;
    }
  }
  if (typeof value?.seconds === 'number') {
    return Number.isFinite(value.seconds) ? value.seconds * 1000 : null;
  }
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : null;
}

export function getFreeEndsAtMs(profile) {
  return toMillis(profile?.freeEndsAt);
}

export function getFreeStartedAtMs(profile) {
  return toMillis(profile?.freeStartedAt);
}

/** A confirmed payment sets subscriptionStatus='active'; that outranks `plan`. */
export function hasActivePaidSubscription(profile) {
  return profile?.subscriptionStatus === 'active';
}

export function isFreePlan(profile) {
  return profile?.plan === PLAN_FREE && !hasActivePaidSubscription(profile);
}

export function hasUsedFreeWeek(profile) {
  return getFreeStartedAtMs(profile) != null
    || getFreeEndsAtMs(profile) != null
    || profile?.plan === PLAN_FREE;
}

/** Mirrors the server-side phone check in startFreeWeek. */
export function hasContactPhone(profile) {
  return String(profile?.contactPhone || profile?.phone || '').replace(/\D/g, '').length >= 8;
}

/**
 * Assessment completion is based on the actual coaching inputs, not only the
 * legacy boolean flag. This keeps old/partially-created accounts from reaching
 * the dashboard without the measurements and photos the coach needs.
 */
export function hasCompletedProfileAssessment(profile) {
  if (!profile?.onboardingCompleted) return false;
  const requiredText = ['displayName', 'gender', 'mainGoal', 'assessmentFrontPhoto', 'assessmentSidePhoto'];
  if (requiredText.some((key) => !String(profile[key] || '').trim())) return false;
  const requiredNumbers = ['age', 'height', 'weight', 'targetWeight', 'activityLevel'];
  return requiredNumbers.every((key) => Number.isFinite(Number(profile[key])) && Number(profile[key]) > 0);
}

export function hasEverHadPaidSubscription(profile) {
  if (!profile) return false;
  if (profile.purchasedAt) return true;
  if (profile.confirmedAt) return true;
  if (profile.purchasedPackageId) return true;
  if (profile.purchasedPackageName) return true;
  if (profile.purchaseSnapshot) return true;
  if (Array.isArray(profile.purchaseHistory) && profile.purchaseHistory.length > 0) return true;
  const status = profile.subscriptionStatus;
  if (status && status !== 'pending') return true;
  return false;
}

export function isFreeWeekActive(profile, nowMs = Date.now()) {
  if (!isFreePlan(profile)) return false;
  const endMs = getFreeEndsAtMs(profile);
  if (endMs == null) return false;
  return nowMs < endMs;
}

export function isFreeWeekExpired(profile, nowMs = Date.now()) {
  if (!isFreePlan(profile)) return false;
  const endMs = getFreeEndsAtMs(profile);
  if (endMs == null) return false;
  return nowMs >= endMs;
}

export function getFreeDaysLeft(profile, nowMs = Date.now()) {
  if (!isFreeWeekActive(profile, nowMs)) return 0;
  const endMs = getFreeEndsAtMs(profile);
  const remaining = endMs - nowMs;
  return Math.max(0, Math.ceil(remaining / (24 * 60 * 60 * 1000)));
}

export function getEffectivePlan(profile) {
  if (hasActivePaidSubscription(profile)) return PLAN_PAID;
  if (isFreePlan(profile)) return PLAN_FREE;
  return PLAN_PAID;
}

export function canAccessPaidCoaching(profile) {
  return profile?.role === 'admin' || hasActivePaidSubscription(profile);
}

export function canAccessFreeWeek(profile, nowMs = Date.now()) {
  return profile?.role !== 'admin' && isFreeWeekActive(profile, nowMs);
}

export function hasAppAccess(profile, nowMs = Date.now()) {
  if (!profile) return false;
  if (profile.role === 'admin') return true;
  if (canAccessPaidCoaching(profile)) return true;
  if (canAccessFreeWeek(profile, nowMs)) return true;
  return false;
}

export function getAccessState(profile, nowMs = Date.now()) {
  if (!profile) return 'none';
  if (profile.role === 'admin') return 'admin';
  if (hasActivePaidSubscription(profile)) return 'paid_active';
  if (isFreeWeekActive(profile, nowMs)) return 'free_active';
  if (isFreeWeekExpired(profile, nowMs)) return 'free_expired';
  if (profile.subscriptionStatus === 'expired') return 'paid_expired';
  if (profile.subscriptionStatus === 'paused') return 'paid_paused';
  return 'none';
}

export function canStartFreeWeek(profile) {
  if (!profile) return { ok: false, reason: 'no_profile' };
  if (profile.role === 'admin') return { ok: false, reason: 'admin' };
  if (hasUsedFreeWeek(profile)) return { ok: false, reason: 'already_used' };
  if (hasEverHadPaidSubscription(profile)) return { ok: false, reason: 'paid_history' };
  if (hasActivePaidSubscription(profile)) return { ok: false, reason: 'already_active' };
  return { ok: true, reason: 'ok' };
}

/** Free accounts get one AI message/day; every other account keeps its limit. */
export function resolveAiDailyLimit(profile, configuredLimit, nowMs = Date.now()) {
  return getAccessState(profile, nowMs) === 'free_active' ? FREE_AI_MESSAGES_PER_DAY : configuredLimit;
}

export function shouldShowFreeBanner(profile, { isLoggedIn = false, isAdmin = false, nowMs = Date.now() } = {}) {
  if (isAdmin) return { show: false, state: 'admin' };
  if (!isLoggedIn) return { show: true, state: 'logged_out' };
  if (!profile) return { show: false, state: 'no_profile' };
  if (profile.role === 'admin') return { show: false, state: 'admin' };

  const access = getAccessState(profile, nowMs);
  if (access === 'paid_active') return { show: false, state: 'paid_active' };
  if (hasEverHadPaidSubscription(profile)) {
    return { show: false, state: 'paid_history' };
  }
  if (access === 'free_active') return { show: true, state: 'free_active' };
  if (access === 'free_expired') return { show: true, state: 'free_expired' };
  if (hasUsedFreeWeek(profile)) return { show: false, state: 'used' };
  return { show: true, state: 'eligible' };
}

/**
 * UI-only routing for the public banner and for the "signed in through the
 * banner" hand-off. It is deliberately profile-driven and never trusts which
 * button was clicked. The callable still re-checks eligibility server-side.
 * No server mirror is needed: this does not change an access decision.
 */
export function resolveFreeBannerAction(profile, { isAdmin = false, nowMs = Date.now() } = {}) {
  if (isAdmin || profile?.role === 'admin') return { action: 'dashboard', reason: 'admin' };
  if (!profile) return { action: 'notice', reason: 'no_profile' };

  const access = getAccessState(profile, nowMs);
  if (access === 'paid_active') return { action: 'dashboard', reason: 'paid_active' };
  if (access === 'paid_expired' || access === 'paid_paused') return { action: 'packages', reason: 'paid_expired' };
  if (hasEverHadPaidSubscription(profile)) return { action: 'dashboard', reason: 'paid_history' };
  if (access === 'free_active') return { action: 'dashboard', reason: 'free_active' };
  if (access === 'free_expired') return { action: 'packages', reason: 'free_expired' };

  const decision = canStartFreeWeek(profile);
  if (decision.ok) return { action: 'start', reason: 'eligible' };
  if (decision.reason === 'already_active') return { action: 'dashboard', reason: 'already_active' };
  if (decision.reason === 'already_used') return { action: 'packages', reason: 'already_used' };
  return { action: 'notice', reason: decision.reason };
}

/**
 * Maps a callable refusal to a copy key so no raw Firebase/English error text
 * ever reaches the banner.
 */
export function getFreeStartNoticeKey(error) {
  const code = String(error?.code || '');
  const message = String(error?.message || '');
  if (code.includes('unauthenticated')) return 'loginAgain';
  if (code.includes('permission-denied')) return 'notAllowed';
  if (code.includes('not-found')) return 'refresh';
  if (code.includes('failed-precondition') || code.includes('already-exists')) {
    if (/verif/i.test(message)) return 'verifyIdentity';
    if (/phone/i.test(message)) return 'phoneRequired';
    if (/free week|subscription/i.test(message)) return 'unavailable';
  }
  return 'generic';
}

export function canUseFeature(profile, feature, nowMs = Date.now()) {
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
