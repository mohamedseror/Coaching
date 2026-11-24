// Pure, framework-free subscription period helpers.
//
// This is the single source of truth for "when does this paid period end?".
// The Cloud Functions package cannot import from src/, so the same logic is
// mirrored in functions/index.js — keep both in sync when changing it.

export const MS_PER_DAY = 24 * 60 * 60 * 1000;
const MS_PER_HOUR = 60 * 60 * 1000;

/** Accepts Firestore Timestamps, seconds objects, Dates, numbers and date strings. */
export function subscriptionMillis(value) {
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
  if (typeof value.seconds === 'number') return Number.isFinite(value.seconds) ? value.seconds * 1000 : null;
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Adds whole months in UTC and clamps the day to the target month's length.
 * `Date.setMonth` overflows (Jan 31 + 1 month -> Mar 3) and uses local time;
 * neither is acceptable for a paid period that must agree across servers and
 * browsers in different timezones.
 */
export function addUtcMonths(ms, months) {
  const count = Math.round(Number(months));
  if (!Number.isFinite(count) || count <= 0) return null;
  const date = new Date(ms);
  if (Number.isNaN(date.getTime())) return null;

  const day = date.getUTCDate();
  const target = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + count, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(day, lastDay));
  target.setUTCHours(date.getUTCHours(), date.getUTCMinutes(), date.getUTCSeconds(), date.getUTCMilliseconds());
  return target.getTime();
}

function asRecord(value) {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : null;
}

function lastPurchase(userDoc) {
  const history = Array.isArray(userDoc?.purchaseHistory) ? userDoc.purchaseHistory : [];
  for (let index = history.length - 1; index >= 0; index -= 1) {
    const entry = asRecord(history[index]);
    if (entry) return entry;
  }
  return null;
}

/**
 * Resolves a paid period from any of the shapes that exist in production:
 * direct fields (new confirmations), purchaseSnapshot (legacy/canonical
 * snapshots) and purchaseHistory (older renewals).
 *
 * `needsAttention` is true when start or duration is missing entirely — those
 * accounts cannot be expired safely and should be surfaced to the admin.
 */
export function getSubscriptionInfo(userDoc, nowMs = Date.now()) {
  const snapshot = asRecord(userDoc?.purchaseSnapshot);
  const history = lastPurchase(userDoc);

  const directStart = subscriptionMillis(userDoc?.purchasedAt);
  const startMs =
    directStart ??
    subscriptionMillis(userDoc?.subscriptionStartDate) ??
    subscriptionMillis(snapshot?.subscriptionDate) ??
    subscriptionMillis(history?.subscriptionDate) ??
    null;

  const candidates = [
    userDoc?.purchasedPackageDurationMonths,
    snapshot?.durationMonths,
    history?.durationMonths
  ];
  const durationMonths =
    candidates.map((value) => Number(value)).find((value) => Number.isFinite(value) && value > 0) ?? null;

  const endMs = startMs != null && durationMonths != null ? addUtcMonths(startMs, durationMonths) : null;
  const remainingMs = endMs == null ? null : Math.max(0, endMs - nowMs);

  return {
    startMs,
    durationMonths,
    endMs,
    expired: endMs != null && nowMs >= endMs,
    remainingMs,
    daysLeft: remainingMs == null ? null : Math.ceil(remainingMs / MS_PER_DAY),
    hoursLeft: remainingMs == null ? null : Math.ceil(remainingMs / MS_PER_HOUR),
    needsAttention: endMs == null,
    source: directStart != null && durationMonths != null ? 'direct' : 'snapshot'
  };
}

export const getSubscriptionEndMs = (userDoc, nowMs = Date.now()) => getSubscriptionInfo(userDoc, nowMs).endMs;

export const isSubscriptionExpired = (userDoc, nowMs = Date.now()) => getSubscriptionInfo(userDoc, nowMs).expired;
