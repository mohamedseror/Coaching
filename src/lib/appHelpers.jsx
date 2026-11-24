// Shared domain helpers extracted from App.jsx (routes, packages,
// nutrition/plan normalization, progress metrics, small presentational
// bits). Pure functions + two tiny components; no app state.
import { formatLocalDate } from '../utils/dateUtils.js';
import { uploadToCloudinary } from '../cloudinary.js';

export const formatEgp = (value, language) =>
  new Intl.NumberFormat(language === 'ar' ? 'ar-EG' : 'en-EG', {
    style: 'currency',
    currency: 'EGP',
    maximumFractionDigits: 0
  }).format(value);

export const clampPercentage = (value) => {
  const val = Number(value);
  if (!Number.isFinite(val) || val < 0) return 0;
  if (val > 100) return 100;
  return Math.round(val);
};

export const getPackageText = (t, id, overrides, language) => {
  const base = t(`packages.items.${id}`);
  const override = overrides?.[id];
  const overrideName = override?.translations?.[language]?.name;
  return overrideName ? { ...base, name: overrideName } : base;
};

// --- Minimal history router (no dependencies) ---
// React state stays the single source of truth; a sync effect mirrors it
// to the URL, and popstate feeds the URL back into state.
export const ADMIN_TABS = ['overview', 'website', 'clients', 'subscriptions', 'nutrition', 'progress', 'videos', 'requests', 'notifications', 'settings'];
export const DASHBOARD_TAB_SLUGS = {
  overview: 'overview',
  tracking: 'daily-loops',
  nutrition: 'nutrition',
  progress: 'progress',
  training: 'training',
  ai: 'ai-coach',
  transformations: 'transformations',
  files: 'files',
  profile: 'profile'
};
export const DASHBOARD_SLUG_TO_TAB = Object.fromEntries(Object.entries(DASHBOARD_TAB_SLUGS).map(([tab, slug]) => [slug, tab]));

export const normalizeRoutePath = (pathname) => {
  const clean = String(pathname || '/').split('?')[0].split('#')[0].replace(/\/+$/, '');
  return clean === '' ? '/' : clean;
};

export const parseRoute = (pathname) => {
  const path = normalizeRoutePath(pathname);
  if (path === '/') return { view: 'home', tab: null, notFound: false };
  const segments = path.slice(1).split('/');
  if (segments[0] === 'privacy' || segments[0] === 'terms' || segments[0] === 'refund') {
    return { view: 'legal', tab: segments[0], notFound: false };
  }
  if (segments[0] === 'dashboard') {
    if (segments.length === 1) return { view: 'dashboard', tab: 'overview', notFound: false };
    const tab = DASHBOARD_SLUG_TO_TAB[segments[1]];
    if (segments.length === 2 && tab) return { view: 'dashboard', tab, notFound: false };
    return { view: 'home', tab: null, notFound: true };
  }
  if (segments[0] === 'admin') {
    if (segments.length === 1) return { view: 'admin', tab: 'overview', notFound: false };
    if (segments.length === 2 && ADMIN_TABS.includes(segments[1])) return { view: 'admin', tab: segments[1], notFound: false };
    return { view: 'home', tab: null, notFound: true };
  }
  return { view: 'home', tab: null, notFound: true };
};

export const buildRoutePath = (view, tab) => {
  if (view === 'dashboard') return `/dashboard/${DASHBOARD_TAB_SLUGS[tab] || 'overview'}`;
  if (view === 'admin') return `/admin/${ADMIN_TABS.includes(tab) ? tab : 'overview'}`;
  if (view === 'legal') return `/${tab}`;
  return '/';
};

// --- Subscription expiry helpers ---
// purchasedAt + purchasedPackageDurationMonths (both stored on the user doc
// at confirm time) define the paid period. Past the end date → expired.
export const timestampToMillis = (value) => {
  if (value == null) return null;
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value.toMillis === 'function') {
    try {
      return value.toMillis();
    } catch {
      return null;
    }
  }
  if (typeof value.seconds === 'number') return value.seconds * 1000;
  const parsed = new Date(value).getTime();
  return Number.isFinite(parsed) ? parsed : null;
};

export const getSubscriptionEndMs = (userDoc) => {
  const start = timestampToMillis(userDoc?.purchasedAt);
  const months = Number(userDoc?.purchasedPackageDurationMonths);
  if (start == null || !Number.isFinite(months) || months <= 0) return null;
  const end = new Date(start);
  end.setMonth(end.getMonth() + Math.round(months));
  return end.getTime();
};

export const isSubscriptionExpired = (userDoc, nowMs = Date.now()) => {
  const end = getSubscriptionEndMs(userDoc);
  return end != null && nowMs >= end;
};

export const getPackagePrice = (pkg, overrides) => {
  const override = overrides?.[pkg.id];
  return override?.price != null ? override.price : pkg.price;
};

export const getPackageDurationMonths = (pkg, overrides) => {
  const override = overrides?.[pkg.id];
  const months = Number(override?.durationMonths ?? pkg.durationMonths ?? 1);
  return Number.isFinite(months) && months > 0 ? Math.round(months) : 1;
};

export const getPackageDurationText = (months, t) =>
  months === 1 ? t('packages.durationOne', '1 month') : `${months} ${t('packages.durationMonths', 'months')}`;

export const isPackageActive = (pkg, overrides) => overrides?.[pkg.id]?.isActive !== false;

export const getPackageOriginalPrice = (pkg, overrides) => {
  const override = overrides?.[pkg.id];
  if (override && Object.prototype.hasOwnProperty.call(override, 'originalPrice')) {
    return override.originalPrice != null && override.originalPrice !== '' ? Number(override.originalPrice) : null;
  }
  return pkg.originalPrice || null;
};

export const calcPackageDiscount = (oldPrice, newPrice, isManual = false, manualDiscount = null) => {
  if (isManual && manualDiscount != null && manualDiscount !== '') {
    return clampPercentage(manualDiscount);
  }
  const oldP = Number(oldPrice);
  const newP = Number(newPrice);
  if (!Number.isFinite(oldP) || !Number.isFinite(newP) || oldP <= 0 || newP >= oldP) {
    return 0;
  }
  const discount = Math.round(((oldP - newP) / oldP) * 100);
  return Math.max(0, Math.min(100, discount));
};

export const getPackageDiscount = (pkg, overrides) => {
  const override = overrides?.[pkg.id];
  const price = getPackagePrice(pkg, overrides);
  const originalPrice = getPackageOriginalPrice(pkg, overrides);
  if (override?.isManualDiscount) {
    return calcPackageDiscount(originalPrice, price, true, override.manualDiscount);
  }
  return calcPackageDiscount(originalPrice, price, false);
};

export const getActivePackagePromotion = (pkg, overrides, today = formatLocalDate()) => {
  const raw = overrides?.[pkg.id]?.promotion || pkg.promotion;
  if (!raw?.active) return null;
  const discountPercentage = clampPercentage(raw.discountPercentage);
  if (raw.startDate && today < raw.startDate) return null;
  if (raw.endDate && today > raw.endDate) return null;

  const maxSubscribers = raw.maxSubscribers === '' || raw.maxSubscribers == null ? null : Number(raw.maxSubscribers);
  const subscriberCount = Number(raw.subscriberCount || 0);
  if (Number.isFinite(maxSubscribers) && maxSubscribers > 0 && subscriberCount >= maxSubscribers) {
    return null;
  }

  const normalizedMaxSubscribers = Number.isFinite(maxSubscribers) && maxSubscribers > 0 ? Math.round(maxSubscribers) : null;
  if (discountPercentage <= 0 && !raw.endDate && !normalizedMaxSubscribers) return null;

  return {
    discountPercentage,
    startDate: raw.startDate || '',
    endDate: raw.endDate || '',
    maxSubscribers: normalizedMaxSubscribers,
    subscriberCount: Number.isFinite(subscriberCount) && subscriberCount > 0 ? Math.round(subscriberCount) : 0
  };
};

export const getPackageFriendsOffer = (pkg, overrides) => {
  const raw = overrides?.[pkg.id]?.friendsOffer || pkg.friendsOffer;
  if (!raw?.active) return null;
  const today = formatLocalDate();
  if (raw.startDate && today < raw.startDate) return null;
  if (raw.endDate && today > raw.endDate) return null;
  const friendsCount = Math.max(2, Math.round(Number(raw.friendsCount) || 2));
  const discountPercentage = clampPercentage(raw.discountPercentage);
  const giftText = raw.giftText || '';
  const tshirtImageUrl = raw.tshirtImageUrl || '';
  if (discountPercentage <= 0 && !giftText && !tshirtImageUrl) return null;
  return {
    friendsCount,
    discountPercentage,
    giftText,
    startDate: raw.startDate || '',
    endDate: raw.endDate || '',
    tshirtImageUrl
  };
};

export const formatOfferDate = (dateStr, language) => {
  if (!dateStr) return '';
  const date = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(date.getTime())) return dateStr;
  return date.toLocaleDateString(language === 'ar' ? 'ar-EG' : 'en-US', { month: 'long', day: 'numeric' });
};

export const getPromotionCopy = (promotion, t, language) => {
  if (!promotion) return null;
  const details = [];
  if (promotion.maxSubscribers) {
    details.push(`${t('packages.firstSubscribers', 'First')} ${promotion.maxSubscribers} ${t('packages.subscribers', 'subscribers')}`);
  }
  if (promotion.endDate) {
    details.push(`${t('packages.ends', 'Ends')} ${formatOfferDate(promotion.endDate, language)}`);
  }
  return {
    title: promotion.discountPercentage > 0
      ? `${promotion.discountPercentage}% ${t('packages.off', 'OFF')}`
      : t('packages.specialOffer', 'Special offer'),
    details: details.join(' · ')
  };
};

export const getFriendsOfferCopy = (friendsOffer, t) => {
  if (!friendsOffer) return null;
  const pieces = [`${friendsOffer.friendsCount} ${t('packages.friendsTogether', 'friends together')}`];
  if (friendsOffer.discountPercentage > 0) {
    pieces.push(`${friendsOffer.discountPercentage}% ${t('packages.off', 'OFF')}`);
  }
  if (friendsOffer.giftText) {
    pieces.push(friendsOffer.giftText);
  }
  return pieces.join(' · ');
};

export const getOfferCountdownParts = (endDate, now) => {
  if (!endDate) return null;
  const endMs = new Date(`${endDate}T23:59:59`).getTime();
  if (!Number.isFinite(endMs)) return null;
  const diffMs = endMs - now;
  if (diffMs <= 0) {
    return { expired: true, days: 0, hours: 0, minutes: 0, seconds: 0 };
  }

  const totalSeconds = Math.floor(diffMs / 1000);
  return {
    expired: false,
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor((totalSeconds % 86400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60
  };
};

export function OfferCountdown({ endDate, now, t }) {
  const parts = getOfferCountdownParts(endDate, now);
  if (!parts) return null;
  if (parts.expired) {
    return <span className="offer-timer expired">{t('packages.ended', 'Ended')}</span>;
  }

  const units = [
    ['days', parts.days, t('packages.daysShort', 'D')],
    ['hours', parts.hours, t('packages.hoursShort', 'H')],
    ['minutes', parts.minutes, t('packages.minutesShort', 'M')],
    ['seconds', parts.seconds, t('packages.secondsShort', 'S')]
  ];

  return (
    <div className="offer-countdown" aria-label={t('packages.endsIn', 'Ends in')}>
      <span className="offer-countdown-label">{t('packages.endsIn', 'Ends in')}</span>
      <div className="offer-countdown-units">
        {units.map(([key, value, label]) => (
          <span className="offer-countdown-unit" key={key}>
            <strong>{String(value).padStart(2, '0')}</strong>
            <small>{label}</small>
          </span>
        ))}
      </div>
    </div>
  );
}

export function OfferSubscriberProgress({ promotion, t }) {
  if (!promotion?.maxSubscribers) return null;
  const claimed = Math.min(promotion.subscriberCount || 0, promotion.maxSubscribers);
  const remaining = Math.max(0, promotion.maxSubscribers - claimed);
  const percentage = promotion.maxSubscribers > 0 ? Math.round((claimed / promotion.maxSubscribers) * 100) : 0;

  return (
    <div className="offer-subscriber-progress" aria-label={`${claimed}/${promotion.maxSubscribers} ${t('packages.spotsClaimed', 'claimed')}`}>
      <div className="offer-subscriber-meter">
        <span style={{ width: `${percentage}%` }} />
      </div>
      <div className="offer-subscriber-meta">
        <span>{claimed}/{promotion.maxSubscribers} {t('packages.spotsClaimed', 'claimed')}</span>
        <span>{remaining} {t('packages.spotsRemaining', 'left')}</span>
      </div>
    </div>
  );
}

export const createPackageSnapshot = (pkg, overrides, t, language) => {
  const packageName = getPackageText(t, pkg.id, overrides, language).name;
  const originalPrice = getPackageOriginalPrice(pkg, overrides);
  const paidPrice = Number(getPackagePrice(pkg, overrides));
  const durationMonths = getPackageDurationMonths(pkg, overrides);
  const promotion = getActivePackagePromotion(pkg, overrides);
  const promotionCopy = getPromotionCopy(promotion, t, language);

  return {
    packageId: pkg.id,
    packageName,
    durationMonths,
    originalPrice,
    paidPrice,
    discountPercentage: getPackageDiscount(pkg, overrides),
    appliedOffer: promotion
      ? {
          type: 'promotion',
          discountPercentage: promotion.discountPercentage,
          label: promotionCopy?.details ? `${promotionCopy.title} — ${promotionCopy.details}` : promotionCopy?.title,
          startDate: promotion.startDate || null,
          endDate: promotion.endDate || null,
          maxSubscribers: promotion.maxSubscribers || null,
          subscriberCountAtPurchase: promotion.subscriberCount
        }
      : null
  };
};

export const uploadPackageOfferImage = async (file, packageId) => {
  if (!file) return '';
  if (!file.type?.startsWith('image/')) {
    throw new Error('Please upload an image file for the gift photo.');
  }
  const uploadPromise = uploadToCloudinary(file, 'image', `package-offers/${packageId}`);
  const timeoutPromise = new Promise((_, reject) => {
    window.setTimeout(() => reject(new Error('Gift photo upload timed out. Please try a smaller image or check your connection.')), 60000);
  });
  return Promise.race([uploadPromise, timeoutPromise]);
};

export const FOOD_CATEGORIES = ['meal', 'drink', 'snack', 'ingredient'];

export const toFiniteOrZero = (value) => {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : 0;
};

export const normalizeFoodDoc = (food = {}) => ({
  id: food.id || '',
  name: String(food.name || '').trim(),
  category: FOOD_CATEGORIES.includes(food.category) ? food.category : 'meal',
  isActive: food.isActive !== false,
  quantity: String(food.quantity ?? ''),
  unit: String(food.unit ?? ''),
  ingredients: String(food.ingredients ?? ''),
  calories: toFiniteOrZero(food.calories ?? food.k),
  protein: toFiniteOrZero(food.protein ?? food.p),
  carbs: toFiniteOrZero(food.carbs ?? food.c),
  fats: toFiniteOrZero(food.fats ?? food.f)
});

export const createEmptyPlanMeal = () => ({
  id: `meal-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
  title: '',
  type: 'meal',
  notes: '',
  items: []
});

export const createEmptyPlanItem = () => ({
  id: `item-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
  foodId: '',
  name: '',
  quantity: '',
  unit: '',
  calories: '',
  protein: '',
  carbs: '',
  fats: ''
});

export const normalizePlanItem = (item = {}) => ({
  id: item.id || `item-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
  foodId: item.foodId || '',
  estimated: item.estimated === true,
  name: String(item.name || ''),
  quantity: String(item.quantity ?? ''),
  unit: String(item.unit ?? ''),
  calories: item.calories === '' || item.calories == null ? '' : toFiniteOrZero(item.calories),
  protein: item.protein === '' || item.protein == null ? '' : toFiniteOrZero(item.protein),
  carbs: item.carbs === '' || item.carbs == null ? '' : toFiniteOrZero(item.carbs),
  fats: item.fats === '' || item.fats == null ? '' : toFiniteOrZero(item.fats)
});

export const normalizePlanMeal = (meal = {}) => ({
  id: meal.id || `meal-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
  title: String(meal.title || meal.name || ''),
  type: meal.type === 'drink' ? 'drink' : 'meal',
  notes: String(meal.notes || ''),
  items: Array.isArray(meal.items) ? meal.items.map(normalizePlanItem) : []
});

export const normalizePlanMeals = (meals) => (Array.isArray(meals) ? meals.map(normalizePlanMeal) : []);

// Local line parser (no AI, no network, deterministic).
// Format per line: name | calories | protein | carbs | fats
// Name alone is enough — values auto-fill from the food library when matched.
export const ARABIC_INDIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

export const parseLooseNumber = (value) => {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  const western = raw.replace(/[٠-٩]/g, (digit) => String(ARABIC_INDIC_DIGITS.indexOf(digit))).replace(/٫/g, '.');
  const match = western.match(/\d+(?:\.\d+)?/);
  if (!match) return null;
  const num = Number(match[0]);
  return Number.isFinite(num) && num >= 0 ? Math.round(num * 10) / 10 : null;
};

export const normalizeFoodNameKey = (name) => String(name || '').trim().replace(/\s+/g, ' ');

export function findLibraryMatch(name, foods) {
  const key = normalizeFoodNameKey(name);
  if (key.length < 2) return null;
  const pool = (foods || []).filter((food) => food && food.isActive !== false && normalizeFoodNameKey(food.name));
  const lower = key.toLocaleLowerCase('ar');
  const exact = pool.find((food) => normalizeFoodNameKey(food.name).toLocaleLowerCase('ar') === lower);
  if (exact) return exact;
  const starts = pool.find((food) => {
    const candidate = normalizeFoodNameKey(food.name).toLocaleLowerCase('ar');
    return candidate.startsWith(lower) || lower.startsWith(candidate);
  });
  if (starts) return starts;
  if (key.length < 3) return null;
  return (
    pool.find((food) => {
      const candidate = normalizeFoodNameKey(food.name).toLocaleLowerCase('ar');
      return candidate.includes(lower) || lower.includes(candidate);
    }) || null
  );
}

export function parseMealLines(text, foods) {
  const lines = String(text || '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  return lines
    .map((line) => {
      const parts = line.split('|').map((part) => part.trim());
      const name = parts[0] || '';
      const numAt = (index) => (index < parts.length ? parseLooseNumber(parts[index]) : null);
      let item = {
        foodId: '',
        name,
        quantity: '',
        unit: '',
        calories: numAt(1),
        protein: numAt(2),
        carbs: numAt(3),
        fats: numAt(4)
      };
      const hasMacros = [item.calories, item.protein, item.carbs, item.fats].some((value) => value != null);
      if (name && !hasMacros) {
        const match = findLibraryMatch(name, foods);
        if (match) {
          item = {
            ...item,
            foodId: match.id || '',
            quantity: String(match.quantity ?? ''),
            unit: String(match.unit ?? ''),
            calories: match.calories ?? '',
            protein: match.protein ?? '',
            carbs: match.carbs ?? '',
            fats: match.fats ?? ''
          };
        }
      }
      return item;
    })
    .filter((item) => item.name);
}

export const calcPlanItemTotals = (item = {}) => ({
  calories: toFiniteOrZero(item.calories),
  protein: toFiniteOrZero(item.protein),
  carbs: toFiniteOrZero(item.carbs),
  fats: toFiniteOrZero(item.fats)
});

export const calcPlanMealTotals = (meal = {}) => {
  const totals = { calories: 0, protein: 0, carbs: 0, fats: 0 };
  (meal.items || []).forEach((item) => {
    const itemTotals = calcPlanItemTotals(item);
    totals.calories += itemTotals.calories;
    totals.protein += itemTotals.protein;
    totals.carbs += itemTotals.carbs;
    totals.fats += itemTotals.fats;
  });
  return totals;
};

export const calcPlanDayTotals = (meals = []) => {
  const totals = { calories: 0, protein: 0, carbs: 0, fats: 0 };
  meals.forEach((meal) => {
    const mealTotals = calcPlanMealTotals(meal);
    totals.calories += mealTotals.calories;
    totals.protein += mealTotals.protein;
    totals.carbs += mealTotals.carbs;
    totals.fats += mealTotals.fats;
  });
  return totals;
};

export const metricPresets = [
  { id: 'weight', labelKey: 'admin.metricWeight', unit: 'kg', color: '#123c3a', direction: 'down' },
  { id: 'waist', labelKey: 'admin.metricWaist', unit: 'cm', color: '#4b314d', direction: 'down' },
  { id: 'bodyFat', labelKey: 'admin.metricBodyFat', unit: '%', color: '#9f3d3d', direction: 'down' },
  { id: 'calories', labelKey: 'admin.metricCalories', unit: 'kcal', color: '#a89254', direction: 'neutral' },
  { id: 'protein', labelKey: 'admin.metricProtein', unit: 'g', color: 'var(--moss)', direction: 'up' },
  { id: 'fat', labelKey: 'admin.metricFat', unit: 'g', color: '#8b5a3c', direction: 'neutral' },
  { id: 'carbs', labelKey: 'admin.metricCarbs', unit: 'g', color: '#7b6b2f', direction: 'neutral' },
  { id: 'steps', labelKey: 'admin.metricSteps', unit: 'steps', color: '#276b73', direction: 'up' },
  { id: 'sleep', labelKey: 'admin.metricSleep', unit: 'h', color: '#3f5d9a', direction: 'up' },
  { id: 'water', labelKey: 'admin.metricWater', unit: 'L', color: 'var(--tab-info)', direction: 'up' },
  { id: 'cardio', labelKey: 'admin.metricCardio', unit: 'min', color: '#8f4b63', direction: 'up' },
  { id: 'workout', labelKey: 'admin.metricWorkout', unit: '%', color: '#5b6f8d', direction: 'up' },
  { id: 'energy', labelKey: 'admin.metricEnergy', unit: '/10', color: '#7b5aa6', direction: 'up' }
];

export const DAILY_ANALYTICS_WINDOW_DAYS = 90;
export const DAILY_DERIVED_METRIC_TYPES = new Set([
  'weight',
  'calories',
  'protein',
  'fat',
  'carbs',
  'water',
  'steps',
  'sleep',
  'cardio',
  'workout'
]);
export const coachMetricPresets = metricPresets.filter((preset) => !DAILY_DERIVED_METRIC_TYPES.has(preset.id));


export const getMetricPreset = (id) => metricPresets.find((metric) => metric.id === id) || metricPresets[0];

export const createMetricFromPreset = (presetId, t) => {
  const preset = getMetricPreset(presetId);
  return {
    id: `${preset.id}-${Date.now()}`,
    type: preset.id,
    label: t(preset.labelKey, preset.id),
    unit: preset.unit,
    color: preset.color,
    direction: preset.direction,
    goal: '',
    points: []
  };
};

export const normalizeChartPoints = (points = []) =>
  points
    .map((point) => {
      const numericValue = Number.parseFloat(point.value);
      return {
        date: String(point.date || '').trim(),
        note: String(point.note || '').trim(),
        value: Number.isFinite(numericValue) ? numericValue : null
      };
    })
    .filter((point) => point.value != null);

export const normalizeChartMetric = (metric, index = 0, t = (path, fallback) => fallback || path) => {
  const preset = getMetricPreset(metric?.type || metric?.id || 'weight');
  const numericGoal = Number.parseFloat(metric?.goal);
  return {
    id: metric?.id || `${preset.id}-${index}`,
    type: metric?.type || preset.id,
    label: metric?.label || t(preset.labelKey, preset.id),
    unit: metric?.unit ?? preset.unit,
    color: metric?.color || preset.color,
    direction: metric?.direction || preset.direction,
    goal: Number.isFinite(numericGoal) ? numericGoal : '',
    points: normalizeChartPoints(metric?.points)
  };
};

export const normalizeProgressChart = (chart, t = (path, fallback) => fallback || path) => {
  if (!chart) return { title: '', metrics: [] };
  const metrics = Array.isArray(chart.metrics) && chart.metrics.length
    ? chart.metrics.map((metric, index) => normalizeChartMetric(metric, index, t)).filter((metric) => metric.points.length)
    : [
        normalizeChartMetric(
          {
            id: 'weight-legacy',
            type: 'weight',
            label: chart.label || t('admin.chartDefaultLabel'),
            points: chart.points || []
          },
          0,
          t
        )
      ].filter((metric) => metric.points.length);
  return {
    title: chart.title || chart.label || t('admin.chartDefaultTitle', t('dashboard.myChart')),
    metrics
  };
};


export const formatChartValue = (value, language = 'en') =>
  new Intl.NumberFormat(language === 'ar' ? 'ar-EG' : 'en-EG', {
    maximumFractionDigits: 1
  }).format(value);

export const formatMetricValue = (value, unit, language) => `${formatChartValue(value, language)}${unit ? ` ${unit}` : ''}`;

export const parseChartDate = (date) => {
  if (!date) return null;
  const parsed = new Date(`${date}T00:00:00`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

export const formatProjectedDate = (date, language = 'en') =>
  new Intl.DateTimeFormat(language === 'ar' ? 'ar-EG' : 'en-US', {
    month: 'long',
    year: 'numeric'
  }).format(date);

export const formatMonthEstimate = (months, language = 'en') => {
  const rounded = Math.max(1, Math.round(months));
  if (language === 'ar') {
    return rounded === 1 ? 'شهر تقريبا' : `${formatChartValue(rounded, language)} أشهر تقريبا`;
  }
  return rounded === 1 ? 'approximately 1 month' : `approximately ${formatChartValue(rounded, language)} months`;
};

export const getMetricProjection = (metric) => {
  if (metric.goal === '') return { state: 'no-goal' };

  const datedPoints = metric.points
    .map((point) => ({ ...point, parsedDate: parseChartDate(point.date) }))
    .filter((point) => point.parsedDate)
    .sort((a, b) => a.parsedDate - b.parsedDate);

  if (datedPoints.length < 2) return { state: 'insufficient' };

  const first = datedPoints[0];
  const latest = datedPoints[datedPoints.length - 1];
  const goal = Number(metric.goal);
  const current = latest.value;
  const targetDelta = goal - current;

  if (Math.abs(targetDelta) < 0.0001) return { state: 'reached' };

  const desiredSign = Math.sign(targetDelta);
  const elapsedDays = Math.max(1, (latest.parsedDate - first.parsedDate) / 86400000);
  if (elapsedDays < 7) return { state: 'insufficient' };

  const ratePerDay = (latest.value - first.value) / elapsedDays;
  const rateSign = Math.sign(ratePerDay);
  if (rateSign === 0) return { state: 'insufficient' };
  if (rateSign !== desiredSign) return { state: 'moving-away' };

  const segments = datedPoints.slice(1).map((point, index) => point.value - datedPoints[index].value);
  const meaningfulSegments = segments.filter((change) => Math.abs(change) > 0.0001);
  const towardSegments = meaningfulSegments.filter((change) => Math.sign(change) === desiredSign).length;
  const consistency = meaningfulSegments.length ? towardSegments / meaningfulSegments.length : 0;
  if (meaningfulSegments.length >= 3 && consistency < 0.55) return { state: 'inconsistent' };

  const daysToTarget = Math.abs(targetDelta / ratePerDay);
  if (!Number.isFinite(daysToTarget) || daysToTarget <= 0) return { state: 'insufficient' };

  const monthsToTarget = daysToTarget / 30.4375;
  if (monthsToTarget > 60) return { state: 'inconsistent' };

  const estimatedDate = new Date(latest.parsedDate);
  estimatedDate.setDate(estimatedDate.getDate() + Math.ceil(daysToTarget));

  return {
    state: 'estimate',
    current,
    goal,
    ratePerMonth: ratePerDay * 30.4375,
    monthsToTarget,
    estimatedDate,
    latestDate: latest.parsedDate,
    consistency
  };
};

export const getProjectionCopy = (projection, metric, language, t) => {
  if (projection.state === 'reached') return t('dashboard.projectionTargetReached', 'Target reached.');
  if (projection.state === 'moving-away') return t('dashboard.projectionMovingAway', 'Your recent trend is moving away from the target, so no projection is shown yet.');
  if (projection.state === 'inconsistent') return t('dashboard.projectionInconsistent', 'Your recent progress is inconsistent, so we need more data before estimating a reliable target date.');
  if (projection.state !== 'estimate') return t('dashboard.projectionKeepRecording', 'Keep recording your progress to generate a target projection.');

  const date = formatProjectedDate(projection.estimatedDate, language);
  const months = formatMonthEstimate(projection.monthsToTarget, language);
  const rate = formatMetricValue(Math.abs(projection.ratePerMonth), metric.unit, language);
  if (language === 'ar') {
    return `بناء على متوسط تقدمك الحالي، قد تصل إلى هدف ${metric.label} في ${months}. التاريخ التقديري: ${date}. متوسط التغير: ${rate} شهريا.`;
  }
  return `At your current average progress, you could reach your ${metric.label} target in ${months}. Estimated target date: ${date}. Average change: ${rate} per month.`;
};

export const chunkArray = (items, size) => {
  const chunks = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
};

export const buildDailyLogIds = (userId, startDate, endDate) => {
  const ids = [];
  const cursor = new Date(`${startDate}T12:00:00`);
  const end = new Date(`${endDate}T12:00:00`);
  while (cursor <= end) {
    ids.push(`${userId}_${formatLocalDate(cursor)}`);
    cursor.setDate(cursor.getDate() + 1);
  }
  return ids;
};

export const toFiniteNumber = (value) => {
  if (value == null || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

export const getDailyLogMetricValue = (log, type) => {
  if (!log) return null;
  const totals = log.totals || {};
  if (type === 'weight') {
    const value = toFiniteNumber(log.morningWeight);
    return value && value > 0 ? value : null;
  }
  if (type === 'calories') return toFiniteNumber(totals.actualCalories);
  if (type === 'protein') return toFiniteNumber(totals.actualProtein);
  if (type === 'fat') return toFiniteNumber(totals.actualFat);
  if (type === 'carbs') return toFiniteNumber(totals.actualCarbs);
  if (type === 'water') return toFiniteNumber(log.waterIntakeLiters);
  if (type === 'steps') return toFiniteNumber(log.steps);
  if (type === 'sleep') return toFiniteNumber(log.sleepHours);
  if (type === 'cardio') return toFiniteNumber(log.cardioMins);
  if (type === 'workout') return typeof log.workoutDone === 'boolean' ? (log.workoutDone ? 100 : 0) : null;
  return null;
};

export const getMetricGoal = (type, profile) => {
  if (type === 'weight') return toFiniteNumber(profile?.targetWeight) ?? '';
  if (type === 'protein') return toFiniteNumber(profile?.targetProteinMin) ?? '';
  if (type === 'water') return 3;
  return '';
};

export const createMetricFromDailyLogs = (type, dailyLogs, profile, t) => {
  const preset = getMetricPreset(type);
  const points = dailyLogs
    .map((log) => {
      const value = getDailyLogMetricValue(log, type);
      return value == null
        ? null
        : {
            date: log.date || '',
            note: '',
            value
          };
    })
    .filter(Boolean);

  return normalizeChartMetric(
    {
      id: `daily-${type}`,
      type,
      label: t(preset.labelKey, preset.id),
      unit: preset.unit,
      color: preset.color,
      direction: preset.direction,
      goal: getMetricGoal(type, profile),
      points
    },
    0,
    t
  );
};

export const createDailyAnalyticsChart = (dailyLogs, profile, t) => {
  const metrics = [...DAILY_DERIVED_METRIC_TYPES]
    .map((type) => createMetricFromDailyLogs(type, dailyLogs, profile, t))
    .filter((metric) => metric.points.length > 0);

  return {
    title: t('dashboard.progress.dailyAnalyticsTitle', 'Daily tracker analytics'),
    metrics
  };
};

export const getCoachAuthoredChart = (chart, dailyChart, t) => {
  const normalized = normalizeProgressChart(chart, t);
  const dailyTypesWithData = new Set((dailyChart?.metrics || []).map((metric) => metric.type));
  const metrics = normalized.metrics.filter(
    (metric) => !DAILY_DERIVED_METRIC_TYPES.has(metric.type) || !dailyTypesWithData.has(metric.type)
  );
  return metrics.length ? { ...normalized, metrics } : null;
};

export const averageMetric = (logs, type) => {
  const values = logs.map((log) => getDailyLogMetricValue(log, type)).filter((value) => value != null);
  if (!values.length) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
};

export const completionRate = (logs, predicate) => {
  if (!logs.length) return null;
  const completed = logs.filter(predicate).length;
  return Math.round((completed / logs.length) * 100);
};

export const formatPercent = (value, language) =>
  value == null ? '-' : `${formatChartValue(Math.max(0, Math.min(100, value)), language)}%`;

export const getWeightProgressPercent = (startWeight, currentWeight, targetWeight) => {
  if (startWeight == null || currentWeight == null || targetWeight == null || startWeight === targetWeight) return null;
  const totalDelta = targetWeight - startWeight;
  const currentDelta = currentWeight - startWeight;
  return (currentDelta / totalDelta) * 100;
};

export const createProgressSummary = (dailyLogs, profile) => {
  const weightPoints = dailyLogs
    .map((log) => ({ date: log.date, value: getDailyLogMetricValue(log, 'weight') }))
    .filter((point) => point.value != null);
  const startWeight = weightPoints[0]?.value ?? null;
  const currentWeight = weightPoints[weightPoints.length - 1]?.value ?? null;
  const targetWeight = toFiniteNumber(profile?.targetWeight);
  const proteinLogs = dailyLogs.filter((log) => getDailyLogMetricValue(log, 'protein') != null);
  const waterLogs = dailyLogs.filter((log) => getDailyLogMetricValue(log, 'water') != null);

  return {
    startWeight,
    currentWeight,
    targetWeight,
    weightProgress: getWeightProgressPercent(startWeight, currentWeight, targetWeight),
    averageCalories: averageMetric(dailyLogs, 'calories'),
    proteinAdherence: completionRate(
      proteinLogs,
      (log) => {
        const target = toFiniteNumber(log.totals?.plannedProtein) ?? toFiniteNumber(profile?.targetProteinMin);
        const protein = getDailyLogMetricValue(log, 'protein');
        return target == null || target <= 0 ? false : protein >= target;
      }
    ),
    waterCompletion: completionRate(
      waterLogs,
      (log) => getDailyLogMetricValue(log, 'water') >= (toFiniteNumber(log.waterGoalLiters) ?? 3)
    ),
    averageSteps: averageMetric(dailyLogs, 'steps'),
    workoutConsistency: completionRate(
      dailyLogs.filter((log) => typeof log.workoutDone === 'boolean'),
      (log) => log.workoutDone
    ),
    averageSleep: averageMetric(dailyLogs, 'sleep'),
    averageCardio: averageMetric(dailyLogs, 'cardio'),
    trends: {
      weight: getMetricTrend(dailyLogs, 'weight'),
      calories: getMetricTrend(dailyLogs, 'calories'),
      steps: getMetricTrend(dailyLogs, 'steps'),
      sleep: getMetricTrend(dailyLogs, 'sleep')
    },
    loggedDays: dailyLogs.length,
    latestDate: dailyLogs[dailyLogs.length - 1]?.date || ''
  };
};

export const getMetricTrend = (dailyLogs, type) => {
  const values = dailyLogs
    .map((log) => ({ date: log.date, value: getDailyLogMetricValue(log, type) }))
    .filter((point) => point.value != null);
  if (values.length < 4) return null;
  const recent = values.slice(-7);
  const previous = values.slice(Math.max(0, values.length - 14), values.length - recent.length);
  if (!recent.length || !previous.length) return null;
  const recentAvg = recent.reduce((sum, item) => sum + item.value, 0) / recent.length;
  const previousAvg = previous.reduce((sum, item) => sum + item.value, 0) / previous.length;
  return recentAvg - previousAvg;
};




export const postureOptions = [
  { id: 'normal', icon: '✨' },
  { id: 'forward_head', icon: '🗣️' },
  { id: 'rounded_shoulders', icon: '🧍' },
  { id: 'kyphosis', icon: '🧎' },
  { id: 'lordosis', icon: '🕺' },
  { id: 'anterior_pelvic_tilt', icon: '🚶' },
  { id: 'posterior_pelvic_tilt', icon: '🕴️' },
  { id: 'scoliosis', icon: '📐' },
  { id: 'flat_back', icon: '📏' },
  { id: 'uneven_shoulders', icon: '⚖️' },
  { id: 'knock_knees', icon: '🦵' },
  { id: 'bow_legs', icon: '🦵' }
];

export const calculateBmrTdee = (gender, age, ht, w, act) => {
  const numAge = Number(age) || 25;
  const numHt = Number(ht) || 170;
  const numW = Number(w) || 70;
  const numAct = Number(act) || 1.375;
  const bmr = 10 * numW + 6.25 * numHt - 5 * numAge + (gender === 'f' ? -161 : 5);
  const tdee = Math.round(bmr * numAct);
  return { bmr, tdee };
};
