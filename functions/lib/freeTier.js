/**
 * Free-week eligibility + limits. Pure helpers, no Firebase imports, so they
 * can be unit-tested without the emulator. Mirrored in src/lib/access.js for
 * the browser — keep the two in sync when changing the rules.
 */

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
  return toMillis(profile?.freeStartedAt) != null
    || toMillis(profile?.freeEndsAt) != null
    || profile?.plan === 'free';
}

function isFreeWeekActive(profile, nowMs = Date.now()) {
  if (profile?.plan !== 'free') return false;
  const endMs = toMillis(profile?.freeEndsAt);
  if (endMs == null) return false;
  return nowMs < endMs;
}

function isFreeWeekExpired(profile, nowMs = Date.now()) {
  if (profile?.plan !== 'free') return false;
  const endMs = toMillis(profile?.freeEndsAt);
  if (endMs == null) return false;
  return nowMs >= endMs;
}

function canStartFreeWeek(profile) {
  if (!profile) return { ok: false, reason: 'no_profile' };
  if (profile.role === 'admin') return { ok: false, reason: 'admin' };
  if (hasUsedFreeWeek(profile)) return { ok: false, reason: 'already_used' };
  if (hasEverHadPaidSubscription(profile)) return { ok: false, reason: 'paid_history' };
  if (profile.subscriptionStatus === 'active') return { ok: false, reason: 'already_active' };
  return { ok: true, reason: 'ok' };
}

/** Server-time fields written by the startFreeWeek transaction. */
function buildFreeWeekFields(nowMs = Date.now()) {
  return {
    plan: 'free',
    freeStartedAt: new Date(nowMs),
    freeEndsAt: new Date(nowMs + FREE_WEEK_DAYS * MS_PER_DAY)
  };
}

/** Free accounts get the strict daily AI cap; everyone else keeps existing behavior. */
function resolveAiDailyLimit(profile, configuredLimit, nowMs = Date.now()) {
  if (isFreeWeekActive(profile, nowMs)) return FREE_AI_MESSAGES_PER_DAY;
  return configuredLimit;
}

module.exports = {
  FREE_WEEK_DAYS,
  FREE_AI_MESSAGES_PER_DAY,
  MS_PER_DAY,
  toMillis,
  hasEverHadPaidSubscription,
  hasUsedFreeWeek,
  isFreeWeekActive,
  isFreeWeekExpired,
  canStartFreeWeek,
  buildFreeWeekFields,
  resolveAiDailyLimit
};
