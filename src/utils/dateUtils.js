export function formatLocalDate(date = new Date()) {
  const value = date instanceof Date ? date : new Date(date);
  const year = value.getFullYear();
  const month = String(value.getMonth() + 1).padStart(2, '0');
  const day = String(value.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addLocalDays(date, days) {
  const next = date instanceof Date ? new Date(date) : new Date(date);
  next.setDate(next.getDate() + days);
  return next;
}

export function recentLocalDateRange(daysBack = 90, asOfDate = new Date()) {
  const endDate = formatLocalDate(asOfDate);
  const startDate = formatLocalDate(addLocalDays(asOfDate, -Math.max(0, daysBack - 1)));
  return { startDate, endDate };
}
