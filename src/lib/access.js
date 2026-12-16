/**
 * Central free-tier / plan access model.
 *
 * Existing accounts without plan fields behave exactly as today (paid / no free).
 * A free account must NOT use subscriptionStatus: 'active'.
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
  aiCoachLimited: true,
  freePreviewVideos: true,
});

export const LOCKED_FOR_FREE = Object.freeze({
  nutritionPlanFromCoach: true,
  proposedPlanRequests: true,
  coachFiles: true,
  clientTransformations: true,
  nonPreviewVideos: true,
  deepProgressAnalytics: true,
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

export function isFreePlan(profile) {
  return profile?.plan === PLAN_FREE;
}

export function hasUsedFreeWeek(profile) {
  return getFreeStartedAtMs(profile) != null
    || getFreeEndsAtMs(profile) != null
    || profile?.plan === PLAN_FREE;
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
  if (isFreePlan(profile)) return PLAN_FREE;
  return PLAN_PAID;
}

export function canAccessPaidCoaching(profile) {
  return profile?.role === 'admin' || profile?.subscriptionStatus === 'active';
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
  if (profile.subscriptionStatus === 'active') return 'paid_active';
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
  if (profile.accountApproved === true && profile.subscriptionStatus === 'active') {
    return { ok: false, reason: 'already_active' };
  }
  return { ok: true, reason: 'ok' };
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

export function canUseFeature(profile, feature, nowMs = Date.now()) {
  const access = getAccessState(profile, nowMs);
  if (access === 'admin' || access === 'paid_active') return { ok: true, reason: 'paid' };

  if (access === 'free_active') {
    if (feature === 'daily_tracking') return { ok: true, reason: 'free' };
    if (feature === 'onboarding') return { ok: true, reason: 'free' };
    if (feature === 'notifications') return { ok: true, reason: 'free' };
    if (feature === 'progress_basic') return { ok: true, reason: 'free' };
    if (feature === 'ai_coach') return { ok: true, reason: 'free_limited' };
    if (feature === 'videos_preview') return { ok: true, reason: 'free_limited' };
    return { ok: false, reason: 'free_locked' };
  }

  if (access === 'free_expired') return { ok: false, reason: 'free_expired' };
  if (access === 'paid_expired') return { ok: false, reason: 'paid_expired' };
  return { ok: false, reason: 'no_access' };
}
