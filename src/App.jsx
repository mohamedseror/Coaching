import React, { useEffect, useId, useRef, useState } from 'react';
import {
  Activity,
  Apple,
  ArrowLeft,
  ArrowRight,
  BadgePercent,
  BarChart3,
  Bot,
  Calendar,
  Check,
  ChevronRight,
  CircleDollarSign,
  Download,
  Droplets,
  Dumbbell,
  FileText,
  Flame,
  Gift,
  Globe2,
  Image as ImageIcon,
  ImageUp,
  Info,
  LayoutDashboard,
  Lock,
  LogIn,
  LogOut,
  Menu,
  MessageCircle,
  Mail,
  Moon,
  Pencil,
  Play,
  Plus,
  RotateCcw,
  Save,
  ScanFace,
  Send,
  Shield,
  Sparkles,
  Sun,
  Target,
  Trash2,
  Upload,
  UserRound,
  UserCheck,
  Utensils,
  Video,
  X,
  Minus,
  Smartphone,
  TrendingDown,
  TrendingUp
} from 'lucide-react';
import { useAuth } from './providers/AuthProvider.jsx';
import { useLanguage } from './providers/LanguageProvider.jsx';
import { basisWeight, calcTargets, targetsMoved } from './utils/nutritionEngine.js';
import {
  addDoc,
  askAiCoach,
  collection,
  db,
  deleteDoc,
  documentId,
  doc,
  getDoc,
  getDocs,
  hasFirebaseConfig,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where
} from './firebase';
import { uploadToCloudinary } from './cloudinary.js';
import thriveGuide from './assets/thrive.jpg';
import { contactInfo, fallbackTransformations, fallbackVideos, packages, paymentDetails, paymentMethods, stats } from './data/content.js';
import { useCMSContent, useFirestoreCollection, usePackageOverrides, usePublicResults, useStorageUrl } from './hooks/useFirestoreCollection.js';
import { useReveal } from './hooks/useReveal.js';
import { createNotification, useNotifications } from './hooks/useNotifications.js';
const coachPhoto = '/coach-hero.jpg';
import enTranslations from './i18n/en.json';
import arTranslations from './i18n/ar.json';
import { PhoneInput } from "react-international-phone";
import "react-international-phone/style.css";
import AnimatedBackground from './components/AnimatedBackground.jsx';
import { DailyTrackerComponent } from './components/DailyTrackerComponent.jsx';
import { NotificationBell } from './components/NotificationBell.jsx';
import { SaveButton } from './components/SaveButton.jsx';
import { addLocalDays, formatLocalDate, recentLocalDateRange } from './utils/dateUtils.js';

const formatEgp = (value, language) =>
  new Intl.NumberFormat(language === 'ar' ? 'ar-EG' : 'en-EG', {
    style: 'currency',
    currency: 'EGP',
    maximumFractionDigits: 0
  }).format(value);

const clampPercentage = (value) => {
  const val = Number(value);
  if (!Number.isFinite(val) || val < 0) return 0;
  if (val > 100) return 100;
  return Math.round(val);
};

const getPackageText = (t, id, overrides, language) => {
  const base = t(`packages.items.${id}`);
  const override = overrides?.[id];
  const overrideName = override?.translations?.[language]?.name;
  return overrideName ? { ...base, name: overrideName } : base;
};

// --- Minimal history router (no dependencies) ---
// React state stays the single source of truth; a sync effect mirrors it
// to the URL, and popstate feeds the URL back into state.
const ADMIN_TABS = ['overview', 'website', 'clients', 'subscriptions', 'nutrition', 'progress', 'videos', 'requests', 'notifications', 'settings'];
const DASHBOARD_TAB_SLUGS = {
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
const DASHBOARD_SLUG_TO_TAB = Object.fromEntries(Object.entries(DASHBOARD_TAB_SLUGS).map(([tab, slug]) => [slug, tab]));

const normalizeRoutePath = (pathname) => {
  const clean = String(pathname || '/').split('?')[0].split('#')[0].replace(/\/+$/, '');
  return clean === '' ? '/' : clean;
};

const parseRoute = (pathname) => {
  const path = normalizeRoutePath(pathname);
  if (path === '/') return { view: 'home', tab: null, notFound: false };
  const segments = path.slice(1).split('/');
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

const buildRoutePath = (view, tab) => {
  if (view === 'dashboard') return `/dashboard/${DASHBOARD_TAB_SLUGS[tab] || 'overview'}`;
  if (view === 'admin') return `/admin/${ADMIN_TABS.includes(tab) ? tab : 'overview'}`;
  return '/';
};

// --- Subscription expiry helpers ---
// purchasedAt + purchasedPackageDurationMonths (both stored on the user doc
// at confirm time) define the paid period. Past the end date → expired.
const timestampToMillis = (value) => {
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

const getSubscriptionEndMs = (userDoc) => {
  const start = timestampToMillis(userDoc?.purchasedAt);
  const months = Number(userDoc?.purchasedPackageDurationMonths);
  if (start == null || !Number.isFinite(months) || months <= 0) return null;
  const end = new Date(start);
  end.setMonth(end.getMonth() + Math.round(months));
  return end.getTime();
};

const isSubscriptionExpired = (userDoc, nowMs = Date.now()) => {
  const end = getSubscriptionEndMs(userDoc);
  return end != null && nowMs >= end;
};

const getPackagePrice = (pkg, overrides) => {
  const override = overrides?.[pkg.id];
  return override?.price != null ? override.price : pkg.price;
};

const getPackageDurationMonths = (pkg, overrides) => {
  const override = overrides?.[pkg.id];
  const months = Number(override?.durationMonths ?? pkg.durationMonths ?? 1);
  return Number.isFinite(months) && months > 0 ? Math.round(months) : 1;
};

const getPackageDurationText = (months, t) =>
  months === 1 ? t('packages.durationOne', '1 month') : `${months} ${t('packages.durationMonths', 'months')}`;

const isPackageActive = (pkg, overrides) => overrides?.[pkg.id]?.isActive !== false;

const getPackageOriginalPrice = (pkg, overrides) => {
  const override = overrides?.[pkg.id];
  if (override && Object.prototype.hasOwnProperty.call(override, 'originalPrice')) {
    return override.originalPrice != null && override.originalPrice !== '' ? Number(override.originalPrice) : null;
  }
  return pkg.originalPrice || null;
};

const calcPackageDiscount = (oldPrice, newPrice, isManual = false, manualDiscount = null) => {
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

const getPackageDiscount = (pkg, overrides) => {
  const override = overrides?.[pkg.id];
  const price = getPackagePrice(pkg, overrides);
  const originalPrice = getPackageOriginalPrice(pkg, overrides);
  if (override?.isManualDiscount) {
    return calcPackageDiscount(originalPrice, price, true, override.manualDiscount);
  }
  return calcPackageDiscount(originalPrice, price, false);
};

const getActivePackagePromotion = (pkg, overrides, today = formatLocalDate()) => {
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

const getPackageFriendsOffer = (pkg, overrides) => {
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

const formatOfferDate = (dateStr, language) => {
  if (!dateStr) return '';
  const date = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(date.getTime())) return dateStr;
  return date.toLocaleDateString(language === 'ar' ? 'ar-EG' : 'en-US', { month: 'long', day: 'numeric' });
};

const getPromotionCopy = (promotion, t, language) => {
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

const getFriendsOfferCopy = (friendsOffer, t) => {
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

const getOfferCountdownParts = (endDate, now) => {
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

function OfferCountdown({ endDate, now, t }) {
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

function OfferSubscriberProgress({ promotion, t }) {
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

const createPackageSnapshot = (pkg, overrides, t, language) => {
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

const uploadPackageOfferImage = async (file, packageId) => {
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

const FOOD_CATEGORIES = ['meal', 'drink', 'snack', 'ingredient'];

const toFiniteOrZero = (value) => {
  const number = Number(value);
  return Number.isFinite(number) && number >= 0 ? number : 0;
};

const normalizeFoodDoc = (food = {}) => ({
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

const createEmptyPlanMeal = () => ({
  id: `meal-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
  title: '',
  type: 'meal',
  notes: '',
  items: []
});

const createEmptyPlanItem = () => ({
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

const normalizePlanItem = (item = {}) => ({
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

const normalizePlanMeal = (meal = {}) => ({
  id: meal.id || `meal-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
  title: String(meal.title || meal.name || ''),
  type: meal.type === 'drink' ? 'drink' : 'meal',
  notes: String(meal.notes || ''),
  items: Array.isArray(meal.items) ? meal.items.map(normalizePlanItem) : []
});

const normalizePlanMeals = (meals) => (Array.isArray(meals) ? meals.map(normalizePlanMeal) : []);

// Local line parser (no AI, no network, deterministic).
// Format per line: name | calories | protein | carbs | fats
// Name alone is enough — values auto-fill from the food library when matched.
const ARABIC_INDIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';

const parseLooseNumber = (value) => {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  const western = raw.replace(/[٠-٩]/g, (digit) => String(ARABIC_INDIC_DIGITS.indexOf(digit))).replace(/٫/g, '.');
  const match = western.match(/\d+(?:\.\d+)?/);
  if (!match) return null;
  const num = Number(match[0]);
  return Number.isFinite(num) && num >= 0 ? Math.round(num * 10) / 10 : null;
};

const normalizeFoodNameKey = (name) => String(name || '').trim().replace(/\s+/g, ' ');

function findLibraryMatch(name, foods) {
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

function parseMealLines(text, foods) {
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

const calcPlanItemTotals = (item = {}) => ({
  calories: toFiniteOrZero(item.calories),
  protein: toFiniteOrZero(item.protein),
  carbs: toFiniteOrZero(item.carbs),
  fats: toFiniteOrZero(item.fats)
});

const calcPlanMealTotals = (meal = {}) => {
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

const calcPlanDayTotals = (meals = []) => {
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

const metricPresets = [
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

const DAILY_ANALYTICS_WINDOW_DAYS = 90;
const DAILY_DERIVED_METRIC_TYPES = new Set([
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
const coachMetricPresets = metricPresets.filter((preset) => !DAILY_DERIVED_METRIC_TYPES.has(preset.id));


const getMetricPreset = (id) => metricPresets.find((metric) => metric.id === id) || metricPresets[0];

const createMetricFromPreset = (presetId, t) => {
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

const normalizeChartPoints = (points = []) =>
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

const normalizeChartMetric = (metric, index = 0, t = (path, fallback) => fallback || path) => {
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

const normalizeProgressChart = (chart, t = (path, fallback) => fallback || path) => {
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


const formatChartValue = (value, language = 'en') =>
  new Intl.NumberFormat(language === 'ar' ? 'ar-EG' : 'en-EG', {
    maximumFractionDigits: 1
  }).format(value);

const formatMetricValue = (value, unit, language) => `${formatChartValue(value, language)}${unit ? ` ${unit}` : ''}`;

const parseChartDate = (date) => {
  if (!date) return null;
  const parsed = new Date(`${date}T00:00:00`);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
};

const formatProjectedDate = (date, language = 'en') =>
  new Intl.DateTimeFormat(language === 'ar' ? 'ar-EG' : 'en-US', {
    month: 'long',
    year: 'numeric'
  }).format(date);

const formatMonthEstimate = (months, language = 'en') => {
  const rounded = Math.max(1, Math.round(months));
  if (language === 'ar') {
    return rounded === 1 ? 'شهر تقريبا' : `${formatChartValue(rounded, language)} أشهر تقريبا`;
  }
  return rounded === 1 ? 'approximately 1 month' : `approximately ${formatChartValue(rounded, language)} months`;
};

const getMetricProjection = (metric) => {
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

const getProjectionCopy = (projection, metric, language, t) => {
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

const chunkArray = (items, size) => {
  const chunks = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
};

const buildDailyLogIds = (userId, startDate, endDate) => {
  const ids = [];
  const cursor = new Date(`${startDate}T12:00:00`);
  const end = new Date(`${endDate}T12:00:00`);
  while (cursor <= end) {
    ids.push(`${userId}_${formatLocalDate(cursor)}`);
    cursor.setDate(cursor.getDate() + 1);
  }
  return ids;
};

const toFiniteNumber = (value) => {
  if (value == null || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

const getDailyLogMetricValue = (log, type) => {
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

const getMetricGoal = (type, profile) => {
  if (type === 'weight') return toFiniteNumber(profile?.targetWeight) ?? '';
  if (type === 'protein') return toFiniteNumber(profile?.targetProteinMin) ?? '';
  if (type === 'water') return 3;
  return '';
};

const createMetricFromDailyLogs = (type, dailyLogs, profile, t) => {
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

const createDailyAnalyticsChart = (dailyLogs, profile, t) => {
  const metrics = [...DAILY_DERIVED_METRIC_TYPES]
    .map((type) => createMetricFromDailyLogs(type, dailyLogs, profile, t))
    .filter((metric) => metric.points.length > 0);

  return {
    title: t('dashboard.progress.dailyAnalyticsTitle', 'Daily tracker analytics'),
    metrics
  };
};

const getCoachAuthoredChart = (chart, dailyChart, t) => {
  const normalized = normalizeProgressChart(chart, t);
  const dailyTypesWithData = new Set((dailyChart?.metrics || []).map((metric) => metric.type));
  const metrics = normalized.metrics.filter(
    (metric) => !DAILY_DERIVED_METRIC_TYPES.has(metric.type) || !dailyTypesWithData.has(metric.type)
  );
  return metrics.length ? { ...normalized, metrics } : null;
};

const averageMetric = (logs, type) => {
  const values = logs.map((log) => getDailyLogMetricValue(log, type)).filter((value) => value != null);
  if (!values.length) return null;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
};

const completionRate = (logs, predicate) => {
  if (!logs.length) return null;
  const completed = logs.filter(predicate).length;
  return Math.round((completed / logs.length) * 100);
};

const formatPercent = (value, language) =>
  value == null ? '-' : `${formatChartValue(Math.max(0, Math.min(100, value)), language)}%`;

const getWeightProgressPercent = (startWeight, currentWeight, targetWeight) => {
  if (startWeight == null || currentWeight == null || targetWeight == null || startWeight === targetWeight) return null;
  const totalDelta = targetWeight - startWeight;
  const currentDelta = currentWeight - startWeight;
  return (currentDelta / totalDelta) * 100;
};

const createProgressSummary = (dailyLogs, profile) => {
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

const getMetricTrend = (dailyLogs, type) => {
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




const postureOptions = [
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

const calculateBmrTdee = (gender, age, ht, w, act) => {
  const numAge = Number(age) || 25;
  const numHt = Number(ht) || 170;
  const numW = Number(w) || 70;
  const numAct = Number(act) || 1.375;
  const bmr = 10 * numW + 6.25 * numHt - 5 * numAge + (gender === 'f' ? -161 : 5);
  const tdee = Math.round(bmr * numAct);
  return { bmr, tdee };
};



function App() {
  const { t, language, dir, setLanguage } = useLanguage();
  const { user, isAdmin, loading: authLoading, logout } = useAuth();
  const [view, setView] = useState(() => parseRoute(window.location.pathname).view);
  const [dashboardTab, setDashboardTab] = useState(() => {
    const route = parseRoute(window.location.pathname);
    return route.view === 'dashboard' ? route.tab : 'overview';
  });
  const [adminTab, setAdminTab] = useState(() => {
    const route = parseRoute(window.location.pathname);
    return route.view === 'admin' ? route.tab : 'overview';
  });
  const [routeNotFound, setRouteNotFound] = useState(() => parseRoute(window.location.pathname).notFound);
  const [theme, setTheme] = useState(() => {
    const stored = localStorage.getItem('elevate-theme');
    return stored === 'light' || stored === 'dark' ? stored : 'dark';
  });
  const [selectedPackage, setSelectedPackage] = useState('momentum');
  const [authOpen, setAuthOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [pendingCheckout, setPendingCheckout] = useState(null);
  const [activeSection, setActiveSection] = useState('home');
  const { overrides: packageOverrides, pricesLoading: packagePricesLoading } = usePackageOverrides();
  const { images: cmsImages } = useCMSContent();

  useEffect(() => {
    if (view !== 'home') return undefined;
    const sectionIds = ['home', 'about', 'packages', 'gallery'];
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio);
        if (visible[0]?.target?.id) {
          setActiveSection(visible[0].target.id);
        }
      },
      { rootMargin: '-20% 0px -55% 0px', threshold: [0, 0.25, 0.5] }
    );
    sectionIds.forEach((id) => {
      const node = document.getElementById(id);
      if (node) observer.observe(node);
    });
    return () => observer.disconnect();
  }, [view]);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    localStorage.setItem('elevate-theme', theme);
  }, [theme]);

  // Mirror view state to the URL (covers every tab switch, including
  // notification deep-links and inner tab bars, with no per-site changes).
  useEffect(() => {
    if (routeNotFound) return undefined;
    const path = buildRoutePath(view, view === 'dashboard' ? dashboardTab : view === 'admin' ? adminTab : null);
    if (window.location.pathname !== path) window.history.pushState(null, '', path);
    return undefined;
  }, [view, dashboardTab, adminTab, routeNotFound]);

  // Browser back/forward buttons feed the URL back into view state.
  useEffect(() => {
    const onPopState = () => {
      const route = parseRoute(window.location.pathname);
      setRouteNotFound(route.notFound);
      setView(route.view);
      if (route.view === 'dashboard') setDashboardTab(route.tab);
      if (route.view === 'admin') setAdminTab(route.tab);
      window.scrollTo(0, 0);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    document.title = routeNotFound
      ? 'Page not found · Elevate with Malek'
      : view === 'dashboard'
        ? 'Dashboard · Elevate with Malek'
        : view === 'admin'
          ? 'Admin · Elevate with Malek'
          : 'Elevate with Malek';
  }, [view, routeNotFound]);

  const goTo = (target) => {
    if (target === 'dashboard' && !user) {
      setAuthOpen(true);
      return;
    }
    setRouteNotFound(false);
    setView(target);
    if (target === 'home') window.setTimeout(() => document.getElementById('home')?.scrollIntoView({ behavior: 'smooth' }), 0);
    else window.scrollTo(0, 0);
  };

  const openAuth = () => setAuthOpen(true);

  const startCheckout = (packageId) => {
    setSelectedPackage(packageId);
    if (!user) {
      setAuthOpen(true);
      setPendingCheckout(packageId);
      return;
    }
    setCheckoutOpen(true);
  };

  return (
    <div className="app-shell" data-dir={dir}>
      <AnimatedBackground theme={theme} />
      <Nav
        activeSection={activeSection}
        isAdmin={isAdmin}
        language={language}
        onAuth={openAuth}
        onGo={goTo}
        onLanguage={setLanguage}
        onLogout={logout}
        onNavigate={(targetView, targetTab) => {
          goTo(targetView);
          if (targetView === 'dashboard' && targetTab) setDashboardTab(targetTab);
          if (targetView === 'admin' && targetTab) setAdminTab(targetTab);
        }}
        onTheme={() => setTheme((current) => (current === 'dark' ? 'light' : 'dark'))}
        t={t}
        theme={theme}
        user={user}
        view={view}
      />

      {routeNotFound ? (
        <main className="section">
          <div className="guard-panel">
            <h1>{t('notFound.title', 'Page not found')}</h1>
            <p>{t('notFound.body', "This page doesn't exist or was moved.")}</p>
            <button className="primary-action" type="button" onClick={() => { setRouteNotFound(false); goTo('home'); }}>
              {t('dashboard.backHome')}
            </button>
          </div>
        </main>
      ) : view === 'dashboard' ? (
        authLoading ? (
          <main className="section">
            <div className="guard-panel">
              <p>{t('admin.loading')}</p>
            </div>
          </main>
        ) : !user ? (
          <main className="section">
            <div className="guard-panel">
              <Shield size={30} />
              <h1>{t('auth.loginTitle', 'Log in to continue')}</h1>
              <p>{t('auth.loginBody', 'Please log in to access your dashboard.')}</p>
              <button className="primary-action" type="button" onClick={() => setAuthOpen(true)}>
                {t('auth.login')}
              </button>
            </div>
          </main>
        ) : (
          <Dashboard t={t} language={language} onGo={goTo} activeTab={dashboardTab} setActiveTab={setDashboardTab} />
        )
      ) : view === 'admin' ? (
        authLoading ? (
          <main className="section">
            <div className="guard-panel">
              <p>{t('admin.loading')}</p>
            </div>
          </main>
        ) : !isAdmin ? (
          <main className="section">
            <div className="guard-panel">
              <Shield size={30} />
              <h1>{t('admin.title')}</h1>
              <p>{t('admin.guard')}</p>
              <button className="primary-action" type="button" onClick={() => goTo('home')}>
                {t('dashboard.backHome')}
              </button>
            </div>
          </main>
        ) : (
          <AdminPanel cmsImages={cmsImages} t={t} language={language} onGo={goTo} onLanguage={setLanguage} onTheme={() => setTheme((current) => (current === 'dark' ? 'light' : 'dark'))} overrides={packageOverrides} activeTab={adminTab} setActiveTab={setAdminTab} theme={theme} />
        )
      ) : (
        <main>
          <Hero cmsImages={cmsImages} t={t} onCheckout={() => startCheckout('momentum')} />
          <About cmsImages={cmsImages} t={t} />
          <Packages t={t} language={language} onCheckout={startCheckout} overrides={packageOverrides} pricesLoading={packagePricesLoading} />
          <Gallery t={t} />
          <HowItWorks t={t} />
          <Faq t={t} />
        </main>
      )}

      {checkoutOpen && (
        <Modal onClose={() => setCheckoutOpen(false)} labelledBy="checkout-title">
          <Checkout
            t={t}
            language={language}
            selectedPackage={selectedPackage}
            setSelectedPackage={setSelectedPackage}
            onClose={() => setCheckoutOpen(false)}
            overrides={packageOverrides}
          />
        </Modal>
      )}

      {authOpen && !user && (
        <Modal onClose={() => setAuthOpen(false)} labelledBy="auth-title">
          <AuthSection
            t={t}
            setOpen={setAuthOpen}
            onDashboard={() => {
              if (pendingCheckout) {
                setCheckoutOpen(true);
                setPendingCheckout(null);
              } else {
                setView('dashboard');
              }
            }}
          />
        </Modal>
      )}

      <Footer t={t} />
      <WhatsAppButton t={t} />
    </div>
  );
}

function Modal({ children, labelledBy, onClose }) {
  useEffect(() => {
    const handleKey = (event) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', handleKey);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.body.style.overflow = '';
    };
  }, [onClose]);

  return (
    <div className="modal-backdrop" role="presentation" onClick={onClose}>
      <div
        className="modal-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        onClick={(event) => event.stopPropagation()}
      >
        <button className="modal-close" type="button" onClick={onClose} aria-label="Close">
          <X size={20} />
        </button>
        {children}
      </div>
    </div>
  );
}

function WhatsAppButton({ t }) {
  return (
    <a
      className="whatsapp-fab"
      href={contactInfo.whatsappLink}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={t('footer.whatsapp')}
      title={t('footer.whatsapp')}
    >
      <MessageCircle size={26} />
    </a>
  );
}

function EmMark() {
  return (
    <svg className="brand-symbol brand-logo" viewBox="126 120 394 320" aria-hidden="true" focusable="false">
      <path d="M0 0 C1.13 67.21 2.12 134.42 2.61 201.64 C2.63 204.41 2.65 207.18 2.67 209.96 C2.97 250.31 3.05 290.65 3 331 C-0.59 329.26 -3.77 327.14 -7 324.81 C-7.6 324.38 -8.2 323.95 -8.81 323.51 C-15.06 319 -21.22 314.36 -27.37 309.71 C-28.15 309.11 -28.94 308.52 -29.75 307.91 C-30.52 307.31 -31.28 306.72 -32.07 306.1 C-34.23 304.55 -36.23 303.28 -38.54 302.01 C-43.76 299.01 -48.2 296.42 -50.15 290.52 C-50.38 286.9 -50.37 283.49 -50.11 279.88 C-49.93 277.3 -49.83 274.72 -49.75 272.13 C-49.62 268.09 -49.45 264.05 -49.27 260 C-48.94 252.18 -48.84 244.36 -48.76 236.53 C-48.75 235.8 -48.74 235.08 -48.73 234.33 C-48.7 231.32 -48.67 228.31 -48.64 225.31 C-48.55 216.75 -48.42 208.19 -48.29 199.63 C-48.27 198.05 -48.24 196.46 -48.22 194.88 C-48.18 192.48 -48.15 190.09 -48.11 187.69 C-47.99 179.53 -47.87 171.36 -47.75 163.19 C-47.5 146.46 -47.25 129.73 -47 113 C-48.77 114.44 -50.53 115.88 -52.29 117.31 C-53.28 118.12 -54.26 118.92 -55.27 119.74 C-58.29 122.24 -61.15 124.82 -64 127.5 C-67.68 130.94 -71.44 134.23 -75.38 137.38 C-80.41 141.43 -85.1 145.77 -89.81 150.2 C-94.1 154.22 -98.56 157.95 -103.16 161.62 C-106.56 164.46 -109.78 167.46 -113 170.5 C-117.89 175.11 -122.91 179.43 -128.16 183.62 C-132.18 186.99 -135.97 190.59 -139.79 194.19 C-144.25 198.37 -148.87 202.25 -153.66 206.05 C-155.76 207.8 -157.59 209.61 -159.44 211.62 C-160.28 212.41 -161.13 213.19 -162 214 C-166.08 213.84 -169 210.94 -172.06 208.5 C-172.64 208.05 -173.21 207.6 -173.8 207.14 C-178.3 203.6 -182.73 199.97 -187.15 196.33 C-194.12 190.63 -201.25 185.13 -208.37 179.61 C-209.12 179.03 -209.87 178.45 -210.64 177.85 C-212.17 176.66 -213.7 175.48 -215.22 174.29 C-218.97 171.38 -222.69 168.46 -226.38 165.48 C-227.4 164.64 -227.4 164.64 -228.45 163.8 C-229.74 162.75 -231.03 161.7 -232.32 160.64 C-234.87 158.57 -236.85 157.05 -240 156 C-241.96 156.62 -241.96 156.62 -244 157.74 C-244.79 158.14 -245.59 158.54 -246.41 158.96 C-247.26 159.41 -248.12 159.85 -249 160.31 C-249.89 160.77 -250.79 161.23 -251.71 161.7 C-254.48 163.12 -257.24 164.56 -260 166 C-260.8 166.42 -261.6 166.84 -262.43 167.27 C-266.3 169.29 -270.16 171.32 -274.02 173.37 C-277.54 175.23 -281.07 177.08 -284.6 178.91 C-294.87 184.23 -305.08 189.62 -315.18 195.26 C-330.88 204 -330.88 204 -334 204 C-334 187.83 -334 171.66 -334 155 C-313.7 143.72 -313.7 143.72 -304.5 139 C-296.91 135.07 -289.39 131.05 -281.93 126.87 C-272.63 121.65 -263.24 116.59 -253.85 111.55 C-251.89 110.48 -249.94 109.39 -248.01 108.28 C-247.04 107.73 -246.08 107.18 -245.09 106.61 C-244.23 106.11 -243.37 105.61 -242.49 105.09 C-239.71 103.87 -238 103.62 -235 104 C-232.48 105.65 -230.21 107.3 -227.88 109.19 C-221.81 113.92 -215.63 118.39 -209.25 122.69 C-203.07 126.87 -197.04 131.15 -191.11 135.67 C-187.17 138.63 -183.15 141.47 -179.12 144.31 C-178.41 144.82 -177.7 145.32 -176.96 145.84 C-173.01 148.62 -169.03 151.34 -165 154 C-161.99 152.66 -160 151.2 -157.75 148.81 C-155.4 146.39 -153.02 144.11 -150.44 141.94 C-146.42 138.49 -142.72 134.76 -139 131 C-134.85 126.81 -130.69 122.77 -126.19 118.97 C-122.35 115.51 -118.77 111.79 -115.14 108.12 C-111.57 104.52 -107.93 101.11 -104.05 97.84 C-101.26 95.33 -98.64 92.67 -96 90 C-92.82 86.78 -89.65 83.61 -86.19 80.69 C-82.06 77.19 -78.3 73.34 -74.5 69.5 C-70.2 65.16 -65.9 60.94 -61.22 57 C-57.15 53.33 -53.35 49.37 -49.49 45.47 C-45.83 41.79 -42.12 38.28 -38.15 34.93 C-34.32 31.49 -30.76 27.78 -27.14 24.12 C-23.51 20.47 -19.81 16.98 -15.88 13.65 C-11.48 9.78 -7.35 5.53 -3.36 1.23 C-2 0 -2 0 0 0 Z " fill="#FBFBFC" transform="translate(517,122)" />
      <path d="M0 0 C0 15.51 0 31.02 0 47 C-10.94 52.76 -21.88 58.52 -32.88 64.19 C-34.1 64.82 -35.33 65.46 -36.56 66.09 C-41.01 68.39 -45.46 70.69 -49.92 72.99 C-68.36 82.5 -68.36 82.5 -86.75 92.12 C-89.83 93.75 -92.92 95.38 -96 97 C-97.58 97.83 -97.58 97.83 -99.19 98.68 C-102.65 100.5 -106.1 102.31 -109.56 104.12 C-110.66 104.71 -111.77 105.29 -112.9 105.89 C-113.93 106.42 -114.95 106.96 -116 107.51 C-116.92 107.99 -117.84 108.47 -118.78 108.97 C-121 110 -121 110 -123 110 C-123 151.58 -123 193.16 -123 236 C-117.06 232.7 -111.12 229.4 -105 226 C-101.61 224.21 -98.22 222.43 -94.8 220.7 C-93.94 220.25 -93.07 219.81 -92.18 219.35 C-89.41 217.94 -86.64 216.53 -83.88 215.12 C-81.92 214.13 -79.97 213.13 -78.01 212.14 C-59.38 202.64 -40.69 193.25 -21.95 183.98 C-20.57 183.29 -19.2 182.58 -17.83 181.87 C-17.13 181.5 -16.42 181.13 -15.69 180.75 C-15.05 180.42 -14.42 180.08 -13.76 179.74 C-12 179 -12 179 -9 179 C-9 193.85 -9 208.7 -9 224 C-15.31 227.22 -21.62 230.44 -28.12 233.75 C-40.12 239.88 -52.09 246.02 -63.88 252.54 C-72.07 257.07 -80.35 261.44 -88.62 265.81 C-99.26 271.43 -109.9 277.07 -120.5 282.75 C-121.62 283.35 -122.74 283.95 -123.89 284.56 C-129.12 287.37 -134.35 290.19 -139.57 293.03 C-142.01 294.35 -144.44 295.67 -146.88 296.99 C-148.59 297.92 -150.3 298.85 -152.01 299.79 C-153.03 300.34 -154.05 300.89 -155.1 301.46 C-156 301.96 -156.9 302.45 -157.83 302.95 C-160 304 -160 304 -162 304 C-162 230.08 -162 156.16 -162 80 C-150.93 74.17 -139.89 68.37 -128.69 62.81 C-127.41 62.18 -126.14 61.54 -124.87 60.91 C-120.25 58.61 -115.63 56.31 -111.01 54.01 C-106.44 51.74 -101.88 49.46 -97.31 47.19 C-96.68 46.87 -96.06 46.56 -95.41 46.24 C-86.88 41.99 -78.4 37.66 -70.02 33.14 C-65.86 30.91 -61.64 28.93 -57.32 27.04 C-53.25 25.22 -49.29 23.2 -45.32 21.19 C-44.43 20.74 -43.53 20.29 -42.61 19.83 C-38.83 17.93 -35.06 16.03 -31.28 14.13 C-3.21 0 -3.21 0 0 0 Z " fill="#FBFBFC" transform="translate(290,133)" />
      <path d="M0 0 C-4.09 3.69 -8.7 6.45 -14 8 C-16.28 7.61 -16.28 7.61 -18 7 C-15.94 5.82 -13.88 4.66 -11.81 3.5 C-10.66 2.85 -9.52 2.2 -8.33 1.53 C-5.15 0.07 -3.43 -0.36 0 0 Z " fill="#D5DDDE" transform="translate(282,226)" />
      <path d="M0 0 C0.66 0.33 1.32 0.66 2 1 C-0.12 3.3 -2.16 4.82 -4.94 6.25 C-5.61 6.61 -6.28 6.96 -6.96 7.33 C-9.38 8.13 -10.63 7.83 -13 7 C-10.88 5.8 -8.75 4.62 -6.62 3.44 C-6.02 3.1 -5.42 2.75 -4.8 2.4 C-3.23 1.54 -1.62 0.76 0 0 Z " fill="#234D4E" transform="translate(259,286)" />
      <path d="M0 0 C0.99 0.33 1.98 0.66 3 1 C0.33 4.21 -2.92 5.51 -6.69 7.19 C-7.87 7.72 -9.05 8.25 -10.26 8.79 C-11.17 9.19 -12.07 9.59 -13 10 C-13 9.34 -13 8.68 -13 8 C-11.38 7.16 -9.75 6.33 -8.12 5.5 C-6.77 4.8 -6.77 4.8 -5.38 4.09 C-3 3 -3 3 -1 3 C-0.67 2.01 -0.34 1.02 0 0 Z " fill="#EAEEEE" transform="translate(233,297)" />
      <path d="M0 0 C1.32 0.66 2.64 1.32 4 2 C-2.44 4.97 -2.44 4.97 -9 8 C-9 7.34 -9 6.68 -9 6 C-8.34 6 -7.68 6 -7 6 C-6.67 5.01 -6.34 4.02 -6 3 C-4.35 3 -2.7 3 -1 3 C-0.67 2.01 -0.34 1.02 0 0 Z " fill="#ECF0F0" transform="translate(235,377)" />
      <path d="M0 0 C0.99 0.33 1.98 0.66 3 1 C0.28 4.37 -3.07 5.44 -7 7 C-7 6.34 -7 5.68 -7 5 C-6.36 4.9 -5.72 4.79 -5.06 4.69 C-4.38 4.46 -3.7 4.23 -3 4 C-2.67 3.01 -2.34 2.02 -2 1 C-1.34 0.67 -0.68 0.34 0 0 Z " fill="#EAEDED" transform="translate(264,362)" />
      <path d="M0 0 C0 0.66 0 1.32 0 2 C-3.96 3.98 -3.96 3.98 -8 6 C-8.66 5.34 -9.32 4.68 -10 4 C-8.71 3.33 -7.42 2.66 -6.12 2 C-5.41 1.63 -4.69 1.26 -3.95 0.88 C-2 0 -2 0 0 0 Z " fill="#284F50" transform="translate(271,281)" />
      <path d="M0 0 C0 0.66 0 1.32 0 2 C-3.47 3.49 -3.47 3.49 -7 5 C-6.62 3.06 -6.62 3.06 -6 1 C-4 0 -4 0 0 0 Z " fill="#174546" transform="translate(255,237)" />
      <path d="M0 0 C1.32 0.66 2.64 1.32 4 2 C3.34 2.66 2.68 3.32 2 4 C1.6 5.99 1.26 7.99 1 10 C0.67 10 0.34 10 0 10 C-0.19 8.52 -0.38 7.04 -0.56 5.56 C-0.67 4.74 -0.77 3.92 -0.88 3.07 C-0.92 2.38 -0.96 1.7 -1 1 C-0.67 0.67 -0.34 0.34 0 0 Z " fill="#1A4A4A" transform="translate(169,242)" />
      <path d="M0 0 C-2.39 1.89 -4.07 3.02 -7 4 C-7 3.01 -7 2.02 -7 1 C-3.38 -1.12 -3.38 -1.12 0 0 Z " fill="#EFF2F1" transform="translate(275,359)" />
      <path d="M0 0 C-3.62 3 -3.62 3 -7 3 C-7 2.01 -7 1.02 -7 0 C-4.33 -1.33 -2.83 -0.67 0 0 Z " fill="#E7ECEB" transform="translate(191,322)" />
    </svg>
  );
}

function Nav({ activeSection, isAdmin, language, onAuth, onGo, onLanguage, onLogout, onNavigate, onTheme, t, theme, user, view }) {
  const navItems = [
    ['home', t('nav.home')],
    ['about', t('nav.about')],
    ['packages', t('nav.packages')],
    ['gallery', t('nav.gallery')]
  ];
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  const closeMenu = () => setMenuOpen(false);

  const handleAnchor = (id) => {
    closeMenu();
    onGo('home');
    window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' }), 20);
  };

  const handleMenuGo = (target) => {
    closeMenu();
    onGo(target);
  };

  // Close on Escape / outside tap + lock background scroll while open (same pattern as Modal)
  useEffect(() => {
    if (!menuOpen) return undefined;
    const handleKey = (event) => {
      if (event.key === 'Escape') closeMenu();
    };
    const handlePointer = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) closeMenu();
    };
    document.addEventListener('keydown', handleKey);
    document.addEventListener('mousedown', handlePointer);
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.removeEventListener('mousedown', handlePointer);
      document.body.style.overflow = '';
    };
  }, [menuOpen]);

  return (
    <header className="site-header">
      <button className="brand-mark" type="button" onClick={() => onGo('home')} aria-label="Elevate with Malek">
        <EmMark />
        <span>
          <strong>Elevate</strong>
          <small>with Malek</small>
        </span>
      </button>

      <nav className="main-nav" aria-label="Primary navigation">
        {navItems.map(([id, label]) => (
          <button
            type="button"
            key={id}
            onClick={() => handleAnchor(id)}
            className={view === 'home' && activeSection === id ? 'active' : ''}
            aria-current={view === 'home' && activeSection === id ? 'page' : undefined}
          >
            {label}
          </button>
        ))}
      </nav>

      <div className="nav-actions" ref={menuRef}>
        {user && (
          <NotificationBell
            isAdmin={isAdmin}
            language={language}
            onNavigate={onNavigate}
            t={t}
            user={user}
          />
        )}
        <button className={`theme-switch ${theme === 'dark' ? 'is-dark' : 'is-light'}`} type="button" onClick={onTheme} title={theme === 'dark' ? t('nav.lightMode', 'Light mode') : t('nav.darkMode', 'Dark mode')} aria-label={theme === 'dark' ? t('nav.lightMode', 'Light mode') : t('nav.darkMode', 'Dark mode')} aria-pressed={theme === 'dark'}>
          <span className="theme-switch-knob" aria-hidden="true" />
          <span className="theme-switch-icon sun" aria-hidden="true">
            <Sun size={15} />
          </span>
          <span className="theme-switch-icon moon" aria-hidden="true">
            <Moon size={15} />
          </span>
        </button>
        <button className="icon-button" type="button" onClick={() => onLanguage(language === 'ar' ? 'en' : 'ar')} title={t('nav.language', 'Language')} aria-label={t('nav.language', 'Language')}>
          <Globe2 size={18} />
          <span>{language === 'ar' ? 'EN' : 'AR'}</span>
        </button>
        {user && (
          <button className="icon-button" type="button" onClick={() => onGo('dashboard')}>
            <LayoutDashboard size={18} />
            <span>{t('nav.dashboard')}</span>
          </button>
        )}
        {isAdmin && (
          <button className="icon-button admin-link" type="button" onClick={() => onGo('admin')}>
            <Shield size={18} />
            <span>{t('nav.admin')}</span>
          </button>
        )}
        {user ? (
          <button className="text-button" type="button" onClick={onLogout}>
            <LogOut size={18} />
            {t('nav.signout')}
          </button>
        ) : (
          <button className="text-button dark auth-cta" type="button" onClick={onAuth}>
            <LogIn size={18} />
            {t('nav.signin')}
          </button>
        )}
        <button
          className="icon-button nav-menu-btn"
          type="button"
          onClick={() => setMenuOpen((prev) => !prev)}
          aria-label={t('nav.menu', 'Menu')}
          aria-expanded={menuOpen}
        >
          {menuOpen ? <X size={18} /> : <Menu size={18} />}
        </button>
        {menuOpen && (
          <div className="mobile-nav-panel" role="dialog" aria-label={t('nav.menu', 'Menu')}>
            {navItems.map(([id, label]) => (
              <button
                type="button"
                key={id}
                className={`text-button mobile-nav-item ${view === 'home' && activeSection === id ? 'active' : ''}`}
                onClick={() => handleAnchor(id)}
              >
                {label}
              </button>
            ))}
            {user && (
              <button className="text-button mobile-nav-item" type="button" onClick={() => handleMenuGo('dashboard')}>
                <LayoutDashboard size={18} />
                {t('nav.dashboard')}
              </button>
            )}
            {isAdmin && (
              <button className="text-button mobile-nav-item admin-link" type="button" onClick={() => handleMenuGo('admin')}>
                <Shield size={18} />
                {t('nav.admin')}
              </button>
            )}
            <button className="text-button mobile-nav-item" type="button" onClick={() => onLanguage(language === 'ar' ? 'en' : 'ar')}>
              <Globe2 size={18} />
              {language === 'ar' ? 'EN' : 'AR'}
            </button>
            {user && (
              <button
                className="text-button mobile-nav-item"
                type="button"
                onClick={() => {
                  closeMenu();
                  onLogout();
                }}
              >
                <LogOut size={18} />
                {t('nav.signout')}
              </button>
            )}
          </div>
        )}
      </div>
    </header>
  );
}

function Hero({ cmsImages, onCheckout, t }) {
  const markers = t('hero.markers', []);
  const systemItems = t('hero.systemItems', []);
  const stageRef = useRef(null);
  const [stageVisible, setStageVisible] = useState(false);
  const [heroFailed, setHeroFailed] = useState(false);
  const cmsHeroUrl = useStorageUrl(cmsImages?.heroImage);
  const heroDisplayImage = !heroFailed && cmsHeroUrl ? cmsHeroUrl : coachPhoto;

  useEffect(() => {
    const node = stageRef.current;
    if (!node) return undefined;
    if (!('IntersectionObserver' in window)) {
      setStageVisible(true);
      return undefined;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        setStageVisible(entry.isIntersecting);
      },
      { threshold: 0.38 }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <section id="home" className="hero-section">
      <Reveal className="hero-copy">
        <p className="eyebrow">{t('hero.eyebrow')}</p>
        <h1>{t('hero.title')}</h1>
        <p className="hero-body">{t('hero.body')}</p>
        <div className="hero-proof-strip" aria-label={t('hero.proofLabel', 'Coaching highlights')}>
          <span>{t('hero.proof1', '1:1 coaching')}</span>
          <span>{t('hero.proof2', 'Nutrition structure')}</span>
          <span>{t('hero.proof3', 'Private dashboard')}</span>
        </div>
        <div className="hero-actions">
          <button className="primary-action" type="button" onClick={onCheckout}>
            {t('hero.primary')}
            <ArrowRight className="logical-arrow" size={18} aria-hidden="true" />
          </button>
          <a className="quiet-link" href="#gallery">
            {t('hero.secondary')}
            <ChevronRight className="logical-chevron" size={18} aria-hidden="true" />
          </a>
        </div>
      </Reveal>

      <div className="elevation-visual" aria-label={t('hero.visualTitle')}>
        <div className={`hero-stage ${stageVisible ? 'is-visible' : ''}`} ref={stageRef}>
          <div className="coach-hero-frame">
            <img
              src={heroDisplayImage}
              srcSet={heroDisplayImage === coachPhoto ? '/coach-hero-sm.jpg 640w, /coach-hero.jpg 1050w' : undefined}
              sizes={heroDisplayImage === coachPhoto ? '(max-width: 760px) 94vw, 400px' : undefined}
              alt={t('about.coachLabel')}
              loading="eager"
              fetchPriority="high"
              decoding="async"
              onError={() => setHeroFailed(true)}
            />
          </div>
          <div className="weekly-system-card">
            <span>{t('hero.systemLabel', 'This week')}</span>
            <strong>{t('hero.systemTitle', 'Clear plan. Simple execution.')}</strong>
              <div className="system-items">
                {systemItems.map((item) => (
                  <div key={item} className="system-item">
                    <span className="system-dot" aria-hidden="true" />
                    <p>{item}</p>
                  </div>
                ))}
              </div>
          </div>
          <blockquote className="hero-quote">
            <p>{t('hero.pullQuote')}</p>
            <cite>{t('hero.pullName')} - {t('hero.pullRole')}</cite>
          </blockquote>
        </div>
        <div className="feature-card">
          <span className="feature-quote-mark">“</span>
          <p className="feature-quote">{t('hero.pullQuote')}</p>
          <div className="feature-attribution">
            <span className="feature-line" />
            <div>
              <strong>{t('hero.pullName')}</strong>
              <span>{t('hero.pullRole')}</span>
            </div>
          </div>
        </div>
        <div className="marker-row">
          {markers.map((marker) => (
            <span key={marker}>{marker}</span>
          ))}
        </div>
      </div>
    </section>
  );
}

function About({ cmsImages, t }) {
  const [portraitFailed, setPortraitFailed] = useState(false);
  const cmsAboutUrl = useStorageUrl(cmsImages?.aboutImage);
  const aboutDisplayImage = cmsAboutUrl || coachPhoto;

  return (
    <section id="about" className="section about-section" aria-labelledby="about-heading">
      <Reveal className="section-heading">
        <p className="eyebrow">{t('about.eyebrow')}</p>
        <h2 id="about-heading">{t('about.title')}</h2>
      </Reveal>
      <div className="about-grid">
        <figure className="coach-portrait">
          <div className="portrait-frame" data-label={t('about.coachLabel')}>
            {!portraitFailed ? (
              <img
                src={aboutDisplayImage}
                alt={t('about.coachLabel')}
                width="1050"
                height="1400"
                loading="lazy"
                decoding="async"
                onError={() => setPortraitFailed(true)}
              />
            ) : (
              <span className="portrait-fallback" aria-hidden="true">
                Malek
              </span>
            )}
            <figcaption>{t('about.coachLabel')}</figcaption>
          </div>
        </figure>
        <div className="about-content">
          <p className="about-lead">{t('about.body')}</p>
          <blockquote className="coach-quote">
            <p>{t('about.quote')}</p>
          </blockquote>
          <dl className="stats-grid">
            {stats.map((stat) => (
              <div className="stat-tile" key={stat.key}>
                <dt>{t(`about.stats.${stat.key}`)}</dt>
                <dd>{stat.value}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}

function Packages({ t, language, onCheckout, overrides, pricesLoading = false }) {
  const visiblePackages = packages.filter((pkg) => isPackageActive(pkg, overrides));
  const [now, setNow] = useState(() => Date.now());

  // Tick once per second only while a live countdown is actually displayed.
  // Otherwise the whole section would re-render every second for no reason.
  const needsTick = visiblePackages.some((pkg) => {
    const promoEnd = getActivePackagePromotion(pkg, overrides)?.endDate;
    if (promoEnd && new Date(promoEnd).getTime() > Date.now()) return true;
    const friendsEnd = getPackageFriendsOffer(pkg, overrides)?.endDate;
    return friendsEnd != null && new Date(friendsEnd).getTime() > Date.now();
  });

  useEffect(() => {
    if (!needsTick) return undefined;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [needsTick]);

  return (
    <section id="packages" className="section packages-section" aria-labelledby="packages-heading">
      <Reveal className="section-heading narrow">
        <p className="eyebrow">{t('packages.eyebrow')}</p>
        <h2 id="packages-heading">{t('packages.title')}</h2>
      </Reveal>
      <Reveal className="package-grid" role="list">
        {visiblePackages.map((pkg) => {
          const text = getPackageText(t, pkg.id, overrides, language);
          const price = getPackagePrice(pkg, overrides);
          const originalPrice = getPackageOriginalPrice(pkg, overrides);
          const discountPct = getPackageDiscount(pkg, overrides);
          const durationMonths = getPackageDurationMonths(pkg, overrides);
          const promotion = getActivePackagePromotion(pkg, overrides);
          const promotionCopy = getPromotionCopy(promotion, t, language);
          const friendsOffer = getPackageFriendsOffer(pkg, overrides);
          const friendsOfferCopy = getFriendsOfferCopy(friendsOffer, t);
          return (
            <article
              className={`package-card ${pkg.popular ? 'popular' : ''} ${pkg.accent}`}
              key={pkg.id}
              role="listitem"
              aria-label={text.name}
            >
              {pkg.popular && <span className="popular-badge">{t('packages.popular')}</span>}
              <header className="package-header">
                <h3>{text.name}</h3>
                <p>{text.tagline}</p>
                <span className="package-duration">
                  <Calendar size={15} aria-hidden="true" />
                  {getPackageDurationText(durationMonths, t)}
                </span>
              </header>
              <div className="price-line">
                {pricesLoading ? (
                  <span className="skeleton price-skeleton" role="status" aria-label={t('packages.loadingPrices', 'Loading prices…')} />
                ) : (
                  <>
                    {originalPrice && originalPrice > price && <del>{formatEgp(originalPrice, language)}</del>}
                    <strong>{formatEgp(price, language)}</strong>
                    <span>{t('packages.totalPrice', 'total')}</span>
                    {discountPct > 0 && (
                      <span
                        className="discount-badge"
                        aria-label={language === 'ar' ? `${t('packages.off', 'خصم')} ${discountPct}%` : `${discountPct}% ${t('packages.off', 'OFF')}`}
                      >
                        {language === 'ar' ? (
                          <>
                            <span className="discount-label">{t('packages.off', 'خصم')}</span>
                            <span className="discount-value">{discountPct}%</span>
                          </>
                        ) : (
                          <>
                            <span className="discount-value">{discountPct}%</span>
                            <span className="discount-label">{t('packages.off', 'OFF')}</span>
                          </>
                        )}
                      </span>
                    )}
                  </>
                )}
              </div>
              {(promotionCopy || friendsOfferCopy) && (
                <div className="package-offers">
                  {promotionCopy && (
                    <div className="package-offer-strip">
                      <span className="offer-icon-chip" aria-hidden="true">
                        <BadgePercent size={17} />
                      </span>
                      <div>
                        <span className="offer-eyebrow">{t('packages.limitedOffer', 'Limited offer')}</span>
                        <strong>{promotionCopy.title}</strong>
                        {promotionCopy.details && <span>{promotionCopy.details}</span>}
                        <OfferSubscriberProgress promotion={promotion} t={t} />
                        {promotion.endDate && <OfferCountdown endDate={promotion.endDate} now={now} t={t} />}
                      </div>
                    </div>
                  )}
                  {friendsOfferCopy && (
                    <div className="friends-offer-strip">
                      {friendsOffer.tshirtImageUrl && (
                        <figure className="friends-offer-image">
                          <img src={friendsOffer.tshirtImageUrl} alt={t('packages.tshirtGift', 'T-shirt gift')} loading="lazy" decoding="async" />
                        </figure>
                      )}
                      <div>
                        <div className="offer-head">
                          <span className="offer-icon-chip gift" aria-hidden="true">
                            <Gift size={17} />
                          </span>
                          <strong>{t('packages.friendsOffer', 'Friends offer')}</strong>
                        </div>
                        <span className="offer-eyebrow">{t('packages.specialOffer', 'Special offer')}</span>
                        <span>{friendsOfferCopy}</span>
                        {friendsOffer.endDate && <OfferCountdown endDate={friendsOffer.endDate} now={now} t={t} />}
                      </div>
                    </div>
                  )}
                </div>
              )}
              <ul className="package-features">
                {text.features.map((feature) => (
                  <li key={feature}>
                    <Check size={16} aria-hidden="true" />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
              <button className="package-action" type="button" onClick={() => onCheckout(pkg.id)}>
                {t('packages.cta')}
                <ArrowRight className="logical-arrow" size={18} aria-hidden="true" />
              </button>
            </article>
          );
        })}
      </Reveal>
    </section>
  );
}

function Gallery({ t }) {
  const results = usePublicResults(fallbackTransformations);
  return (
    <section id="gallery" className="section gallery-section" aria-labelledby="gallery-heading">
      <Reveal className="section-heading split">
        <div>
          <p className="eyebrow">{t('gallery.eyebrow')}</p>
          <h2 id="gallery-heading">{t('gallery.title')}</h2>
        </div>
        <p className="section-lead">{t('gallery.body')}</p>
      </Reveal>
      {results.length === 0 ? (
        <p className="empty-state">{t('gallery.empty', 'Results will appear here soon.')}</p>
      ) : (
        <Reveal className="transformation-slider-reveal">
          <TransformationSlider items={results} t={t} />
        </Reveal>
      )}
    </section>
  );
}

function TransformationCard({ item, t }) {
  const beforeUrl = useStorageUrl(item.beforePath || item.beforeUrl);
  const afterUrl = useStorageUrl(item.afterPath || item.afterUrl);
  return (
    <article className="transformation-card" role="listitem">
      <div className="before-after">
        <ImagePanel src={beforeUrl} label={t('gallery.before')} />
        <ImagePanel src={afterUrl} label={t('gallery.after')} after />
      </div>
      {item.caption && (
        <div className="transformation-copy">
          <p>{item.caption}</p>
        </div>
      )}
    </article>
  );
}

function TransformationSlider({ items, t }) {
  const viewportRef = useRef(null);
  const trackRef = useRef(null);
  const hoverRef = useRef(false);
  const offsetRef = useRef(0);
  const [half, setHalf] = useState(0);
  const [reducedMotion] = useState(
    () => typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );

  useEffect(() => {
    const measure = () => {
      const track = trackRef.current;
      if (track) setHalf(track.scrollWidth / 3);
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [items]);

  useEffect(() => {
    if (reducedMotion || half <= 0) return undefined;
    let raf = 0;
    let last = performance.now();
    let visible = true;
    let speed = 110;
    const BASE_SPEED = 110;
    const HOVER_SPEED = 25;
    const observer = new IntersectionObserver(
      (entries) => {
        visible = entries[0]?.isIntersecting !== false;
      },
      { threshold: 0 }
    );
    if (viewportRef.current) observer.observe(viewportRef.current);
    const tick = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const target = hoverRef.current ? HOVER_SPEED : BASE_SPEED;
      speed += (target - speed) * Math.min(1, dt * 4);
      if (visible && half > 0) {
        offsetRef.current -= speed * dt;
        offsetRef.current = -(((-offsetRef.current) % half + half) % half);
        if (trackRef.current) trackRef.current.style.transform = `translate3d(${offsetRef.current}px, 0, 0)`;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, [half, reducedMotion]);

  if (reducedMotion) {
    return (
      <div className="transformation-grid" role="list">
        {items.map((item) => (
          <TransformationCard item={item} key={item.id} t={t} />
        ))}
      </div>
    );
  }

  return (
    <div
      className="transformation-slider"
      ref={viewportRef}
      role="list"
      onMouseEnter={() => {
        hoverRef.current = true;
      }}
      onMouseLeave={() => {
        hoverRef.current = false;
      }}
    >
      <div className="slider-track" ref={trackRef}>
        {[0, 1, 2].map((copy) => (
          <React.Fragment key={copy}>
            {items.map((item) => (
              <div
                className="slider-slide"
                key={`${item.id}-c${copy}`}
                aria-hidden={copy > 0}
                role={copy > 0 ? undefined : 'listitem'}
              >
                <TransformationCard item={item} t={t} />
              </div>
            ))}
          </React.Fragment>
        ))}
      </div>
    </div>
  );
}

function ImagePanel({ after, label, src }) {
  return (
    <div className={`image-panel ${after ? 'after' : 'before'}`}>
      {src ? (
        <img src={src} alt={label} loading="lazy" decoding="async" />
      ) : (
        <span className="image-placeholder">{label}</span>
      )}
      {src ? (
        <span className={`ba-pill ${after ? 'after' : 'before'}`} aria-hidden="true">
          {label}
        </span>
      ) : null}
    </div>
  );
}

function Reveal({ as: Tag = 'div', className = '', children, ...rest }) {
  const [ref, visible] = useReveal();
  return (
    <Tag ref={ref} className={`${className} reveal${visible ? ' is-visible' : ''}`} {...rest}>
      {children}
    </Tag>
  );
}

const buildAiWelcomeMessage = (t) => ({
  role: 'assistant',
  text: t('dashboard.ai.welcomeMessage', "Hello! I am Coach Malek's AI Assistant. Ask me anything about your custom plan, food substitutions, or daily targets!")
});

function AssignedPlanMeals({ meals, t }) {
  const dayTotals = calcPlanDayTotals(meals);
  return (
    <div className="plan-meals-list">
      {meals.map((meal, index) => {
        const mealTotals = calcPlanMealTotals(meal);
        const mealTitle = meal.title || `${t('dashboard.nutrition.mealFallback', 'Meal')} ${index + 1}`;
        return (
          <article className="metric-editor" key={meal.id || index} style={{ '--metric-color': meal.type === 'drink' ? 'var(--tab-info)' : 'var(--moss)' }}>
            <div className="metric-editor-head">
              <strong>{mealTitle}</strong>
              <span className="subscription-pill active">{meal.type === 'drink' ? t('dashboard.nutrition.drinkLabel', 'Drink') : t('dashboard.nutrition.mealLabel', 'Meal')}</span>
            </div>
            {meal.notes && <p className="admin-hint">{meal.notes}</p>}
            {(meal.items || []).length === 0 ? (
              <p className="admin-hint">{t('dashboard.nutrition.emptyMeal', 'No items added to this meal yet.')}</p>
            ) : (
              <ul className="selected-extras-list">
                {(meal.items || []).map((item) => (
                  <li key={item.id} className="selected-extra-row">
                    <span>
                      <strong>{item.name || t('dashboard.nutrition.unnamedFood', 'Food item')}</strong>
                      {(item.quantity || item.unit) && (
                        <> — {[item.quantity, item.unit].filter(Boolean).join(' ')}</>
                      )}
                      <br />
                      <small>{toFiniteOrZero(item.calories)} kcal · {toFiniteOrZero(item.protein)}g P · {toFiniteOrZero(item.carbs)}g C · {toFiniteOrZero(item.fats)}g F</small>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <p className="admin-hint">
              {t('dashboard.nutrition.mealTotals', 'Meal totals')}: {Math.round(mealTotals.calories)} kcal · {Math.round(mealTotals.protein)}g P · {Math.round(mealTotals.carbs)}g C · {Math.round(mealTotals.fats)}g F
            </p>
          </article>
        );
      })}
      <div className="overview-summary-grid">
        <div className="summary-card">
          <div className="summary-card-icon"><Flame size={20} /></div>
          <div className="summary-card-content">
            <span className="summary-label">{t('dashboard.nutrition.dayTotals', 'Plan day totals')}</span>
            <strong>{Math.round(dayTotals.calories)} kcal</strong>
            <span className="summary-sub">{Math.round(dayTotals.protein)}g P · {Math.round(dayTotals.carbs)}g C · {Math.round(dayTotals.fats)}g F</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function DayActivityCard({ dateStr, isToday, log, meals, t, targets }) {
  const consumed = log?.consumed || {};
  const totals = log?.totals || {};
  const snap = log?.targetsSnapshot || {};
  const calTarget = snap.calories ?? targets.calories;
  const protTarget = snap.protein ?? targets.protein;
  const waterTarget = snap.waterCups ?? targets.water;
  const cal = Math.round(consumed.calories ?? totals.actualCalories ?? 0);
  const prot = Math.round(consumed.protein ?? totals.actualProtein ?? 0);
  const water = log?.waterCups ?? consumed.waterCups ?? 0;

  const completed = log?.completedItems && typeof log.completedItems === 'object' ? log.completedItems : {};
  let mealsDone = 0;
  let mealsTotal = 0;
  let drinksDone = 0;
  let drinksTotal = 0;
  (meals || []).forEach((meal) => {
    const isDrink = meal.type === 'drink';
    (meal.items || []).forEach((item) => {
      if (isDrink) drinksTotal += 1;
      else mealsTotal += 1;
      if (completed[`${meal.id}__${item.id}`]) {
        if (isDrink) drinksDone += 1;
        else mealsDone += 1;
      }
    });
  });

  const survey = log?.survey && typeof log.survey === 'object' ? log.survey : {};
  const surveyText = survey.energy != null || survey.mood || survey.hunger != null
    ? [
        survey.energy != null && survey.energy !== '' ? `${t('dashboard.tracking.surveyEnergy', 'Energy')}: ${survey.energy}/10` : null,
        survey.mood ? `${t('dashboard.tracking.surveyMood', 'Mood')}: ${t(`dashboard.tracking.moods.${survey.mood}`, survey.mood)}` : null,
        survey.hunger != null && survey.hunger !== '' ? `${t('dashboard.tracking.surveyHunger', 'Hunger')}: ${survey.hunger}/10` : null
      ].filter(Boolean).join(' · ')
    : '—';

  return (
    <article className="metric-editor">
      <div className="metric-editor-head">
        <strong>{dateStr}</strong>
        <span className="subscription-pill active">{isToday ? t('admin.dailyActivity.today', 'Today') : t('admin.dailyActivity.yesterday', 'Yesterday')}</span>
      </div>
      {!log ? (
        <p className="admin-hint">{t('admin.dailyActivity.noRecord', 'No record for this day.')}</p>
      ) : (
        <>
          <div className="overview-summary-grid">
            <div className="summary-card">
              <div className="summary-card-icon"><Flame size={20} /></div>
              <div className="summary-card-content">
                <span className="summary-label">{t('dashboard.tracking.caloriesLabel', 'Calories')}</span>
                <strong>{cal} / {Math.round(calTarget || 0)} kcal</strong>
              </div>
            </div>
            <div className="summary-card">
              <div className="summary-card-icon"><Utensils size={20} /></div>
              <div className="summary-card-content">
                <span className="summary-label">{t('dashboard.tracking.proteinLabel', 'Protein')}</span>
                <strong>{prot} / {Math.round(protTarget || 0)} g</strong>
              </div>
            </div>
            <div className="summary-card">
              <div className="summary-card-icon"><Droplets size={20} /></div>
              <div className="summary-card-content">
                <span className="summary-label">{t('dashboard.tracking.waterLabel', 'Water')}</span>
                <strong>{water} / {waterTarget} Cups</strong>
              </div>
            </div>
          </div>
          <ul className="selected-extras-list">
            <li className="selected-extra-row"><span>{t('admin.dailyActivity.mealsDone', 'Meals completed')}: {mealsDone}/{mealsTotal}</span></li>
            <li className="selected-extra-row"><span>{t('admin.dailyActivity.drinksDone', 'Drinks completed')}: {drinksDone}/{drinksTotal}</span></li>
            <li className="selected-extra-row"><span>{t('dashboard.tracking.workoutDoneLabel', 'Workout session completed today')}: {log.workoutDone ? t('admin.confirmed', 'Confirmed') : '—'}</span></li>
            <li className="selected-extra-row"><span>{t('dashboard.tracking.sleepDuration', 'Sleep duration (hours)')}: {log.sleepHours ?? '—'} · {t('dashboard.tracking.dailySteps', 'Daily steps')}: {log.steps ?? '—'} · {t('dashboard.tracking.cardioMinutes', 'Cardio session (minutes)')}: {log.cardioMins ?? '—'}</span></li>
            <li className="selected-extra-row"><span>{t('dashboard.tracking.surveyTitle', 'Daily survey')}: {surveyText}</span></li>
          </ul>
        </>
      )}
    </article>
  );
}

function TwoDayActivityView({ loading, meals, t, targets, today, todayStr, yesterday, yesterdayStr }) {
  if (loading) {
    return <p className="admin-hint">{t('dashboard.loading', 'Loading...')}</p>;
  }
  return (
    <div className="metric-editor-list">
      <DayActivityCard dateStr={todayStr} isToday log={today} meals={meals} t={t} targets={targets} />
      <DayActivityCard dateStr={yesterdayStr} isToday={false} log={yesterday} meals={meals} t={t} targets={targets} />
    </div>
  );
}

function HowItWorks({ t }) {
  const items = t('how.items', []);
  return (
    <section className="section how-section" aria-labelledby="how-heading">
      <Reveal className="section-heading narrow">
        <p className="eyebrow">{t('how.eyebrow')}</p>
        <h2 id="how-heading">{t('how.title')}</h2>
      </Reveal>
      <Reveal as="ol" className="rhythm-list">
        {items.map((item, index) => (
          <li key={item.title}>
            <span className="rhythm-dot">{index + 1}</span>
            <div>
              <h3>{item.title}</h3>
              <p>{item.body}</p>
            </div>
          </li>
        ))}
      </Reveal>
    </section>
  );
}

function Faq({ t }) {
  const items = t('faq.items', []);
  return (
    <section id="faq" className="section faq-section" aria-labelledby="faq-heading">
      <Reveal className="section-heading narrow">
        <p className="eyebrow">{t('faq.eyebrow')}</p>
        <h2 id="faq-heading">{t('faq.title')}</h2>
      </Reveal>
      <Reveal className="faq-panel">
        <div className="faq-list">
          {items.map((item, index) => (
            <details className="faq-item" key={item.q} open={index === 0}>
              <summary>
                <span className="faq-index">{String(index + 1).padStart(2, '0')}</span>
                <span className="faq-question">{item.q}</span>
              </summary>
              <p className="faq-answer">{item.a}</p>
            </details>
          ))}
        </div>
      </Reveal>
    </section>
  );
}

function FoodLibraryManager({ foods, foodForm, foodStatus, foodSaving, foodFailed, onFormChange, onSave, onCancel, onEdit, onDelete, onToggleActive, t }) {
  return (
    <section className="tool-panel wide">
      <div className="panel-title">
        <Utensils size={20} />
        <h2>{t('admin.nutritionLib.title', 'Food & meal library')}</h2>
      </div>
      <p className="admin-hint">{t('admin.nutritionLib.hint', 'Only admins manage this library. Add meals, drinks, and ingredients with quantities and macros, then reuse them inside client plans.')}</p>
      <form className="admin-form" onSubmit={onSave}>
        <div className="wizard-form-grid compact-grid">
          <label>
            {t('admin.nutritionLib.foodName', 'Food / meal name')}
            <input value={foodForm.name} onChange={(event) => onFormChange({ name: event.target.value })} placeholder={t('admin.nutritionLib.foodNamePlaceholder', 'e.g. Grilled chicken + rice')} required />
          </label>
          <label>
            {t('admin.nutritionLib.category', 'Category')}
            <select value={foodForm.category} onChange={(event) => onFormChange({ category: event.target.value })}>
              {FOOD_CATEGORIES.map((category) => (
                <option key={category} value={category}>{t(`admin.nutritionLib.categories.${category}`, category)}</option>
              ))}
            </select>
          </label>
          <label>
            {t('admin.nutritionLib.quantity', 'Quantity')}
            <input value={foodForm.quantity} onChange={(event) => onFormChange({ quantity: event.target.value })} placeholder="150" inputMode="decimal" />
          </label>
          <label>
            {t('admin.nutritionLib.unit', 'Unit')}
            <input value={foodForm.unit} onChange={(event) => onFormChange({ unit: event.target.value })} placeholder={t('admin.nutritionLib.unitPlaceholder', 'g / ml / cup')} />
          </label>
          <label>
            {t('admin.nutritionLib.calories', 'Calories (kcal)')}
            <input type="number" min="0" step="1" value={foodForm.calories} onChange={(event) => onFormChange({ calories: event.target.value })} />
          </label>
          <label>
            {t('admin.nutritionLib.protein', 'Protein (g)')}
            <input type="number" min="0" step="0.1" value={foodForm.protein} onChange={(event) => onFormChange({ protein: event.target.value })} />
          </label>
          <label>
            {t('admin.nutritionLib.carbs', 'Carbs (g)')}
            <input type="number" min="0" step="0.1" value={foodForm.carbs} onChange={(event) => onFormChange({ carbs: event.target.value })} />
          </label>
          <label>
            {t('admin.nutritionLib.fats', 'Fats (g)')}
            <input type="number" min="0" step="0.1" value={foodForm.fats} onChange={(event) => onFormChange({ fats: event.target.value })} />
          </label>
        </div>
        <label>
          {t('admin.nutritionLib.ingredients', 'Ingredients')}
          <textarea rows={2} value={foodForm.ingredients} onChange={(event) => onFormChange({ ingredients: event.target.value })} placeholder={t('admin.nutritionLib.ingredientsPlaceholder', 'e.g. 150g chicken breast, 200g cooked rice, salad')} />
        </label>
        <label className="checkbox-field-label" style={{ fontWeight: 600 }}>
          <input
            type="checkbox"
            checked={foodForm.isActive !== false}
            onChange={(event) => onFormChange({ isActive: event.target.checked })}
            style={{ width: 'auto', minHeight: 'auto' }}
          />
          <span>{t('admin.nutritionLib.isActive', 'Available for client plans')}</span>
        </label>
        <div className="result-slot-actions">
          <SaveButton
            saving={foodSaving}
            failed={foodFailed}
            idleText={foodForm.id ? t('admin.save', 'Save') : t('admin.nutritionLib.addFood', 'Add food')}
            savedText={t('admin.savedLabel', 'Saved')}
          />
          {foodForm.id && (
            <button className="switch-button" type="button" onClick={onCancel}>
              <X size={16} />
              {t('admin.cancel', 'Cancel')}
            </button>
          )}
        </div>
        {foodStatus && <p className="form-status">{foodStatus}</p>}
      </form>
      {foods.length === 0 ? (
        <p className="admin-hint">{t('admin.nutritionLib.empty', 'No foods yet. Add the first meal or drink above.')}</p>
      ) : (
        <div className="client-list">
          {foods.map((food) => (
            <div className="client-row" key={food.id}>
              <div>
                <strong>{food.name}</strong>
                <p className="client-email-sub">{food.category}{[food.quantity, food.unit].filter(Boolean).length > 0 ? ` · ${[food.quantity, food.unit].filter(Boolean).join(' ')}` : ''}</p>
                <span>{Math.round(food.calories)} kcal · {Math.round(food.protein)}g P · {Math.round(food.carbs)}g C · {Math.round(food.fats)}g F{food.isActive === false ? ` · ${t('admin.status.paused', 'Paused')}` : ''}</span>
                {food.ingredients && <p className="admin-hint">{food.ingredients}</p>}
              </div>
              <div className="reservation-actions">
                <button
                  className="switch-button"
                  type="button"
                  onClick={() => onToggleActive(food)}
                  title={food.isActive === false ? t('admin.nutritionLib.enableTitle', 'Enable for client plans') : t('admin.nutritionLib.disableTitle', 'Disable for client plans')}
                >
                  {food.isActive === false ? t('admin.nutritionLib.enable', 'Enable') : t('admin.nutritionLib.disable', 'Disable')}
                </button>
                <button className="switch-button" type="button" onClick={() => onEdit(food)}>{t('admin.edit', 'Edit')}</button>
                <button className="icon-button danger" type="button" onClick={() => onDelete(food)} title={t('admin.remove', 'Remove')}>
                  <Trash2 size={16} />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}

function MealLinesBox({ foods, mealId, t, onAddItems }) {
  const [text, setText] = useState('');
  const [status, setStatus] = useState('');

  function run() {
    const parsed = parseMealLines(text, foods);
    if (parsed.length === 0) {
      setStatus(t('admin.nutritionPlan.linesEmpty', 'Write at least one item first.'));
      return;
    }
    const count = onAddItems(mealId, parsed);
    if (count > 0) {
      setText('');
      setStatus(`${count} — ${t('admin.nutritionPlan.linesAdded', 'items added below. Review, then save the plan.')}`);
    } else {
      setStatus(t('admin.nutritionPlan.linesEmpty', 'Write at least one item first.'));
    }
  }

  return (
    <div className="meal-paste-box">
      <p className="admin-hint">{t('admin.nutritionPlan.mealLinesHint', 'One item per line: name | calories | protein | carbs | fats. Name alone is enough when the food is in the library — values fill in automatically.')}</p>
      <textarea
        rows={3}
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setStatus('');
        }}
        placeholder={t('admin.nutritionPlan.mealLinesPlaceholder', '2 بيضة مسلوقة | 140 | 12\n100 جم فول | 110 | 8 | 15 | 5\nموزة')}
      />
      <div className="result-slot-actions">
        <button className="switch-button" type="button" onClick={run}>
          <Plus size={16} />
          {t('admin.nutritionPlan.addLinesItems', 'Add lines as items')}
        </button>
      </div>
      {status && <p className="form-status">{status}</p>}
    </div>
  );
}

function PlanMealBuilder({ foods, meals, onAddMeal, onUpdateMeal, onRemoveMeal, onAddItem, onAddLibraryItem, onAddItemsFromLines, onUpdateItem, onRemoveItem, t }) {
  const dayTotals = calcPlanDayTotals(meals || []);
  return (
    <div className="metric-editor-list">
      <div className="result-slot-actions">
        <button className="switch-button" type="button" onClick={onAddMeal}>
          <Plus size={16} />
          {t('admin.nutritionPlan.addMeal', 'Add meal / drink')}
        </button>
        <span className="admin-hint">{t('admin.nutritionPlan.dayTotals', 'Day totals')}: {Math.round(dayTotals.calories)} kcal · {Math.round(dayTotals.protein)}g P · {Math.round(dayTotals.carbs)}g C · {Math.round(dayTotals.fats)}g F</span>
      </div>
      {(meals || []).length === 0 && (
        <p className="admin-hint">{t('admin.nutritionPlan.empty', 'No meals prepared yet. Add breakfast, lunch, dinner, snacks, and drinks in advance.')}</p>
      )}
      {(meals || []).map((meal, mealIndex) => (
        <article className="metric-editor" key={meal.id || mealIndex}>
          <div className="metric-editor-head">
            <strong>{meal.title || `${t('admin.nutritionPlan.mealFallback', 'Meal')} ${mealIndex + 1}`}</strong>
            <button className="icon-button danger" type="button" onClick={() => onRemoveMeal(meal.id)} title={t('admin.remove', 'Remove')}>
              <X size={16} />
            </button>
          </div>
          <div className="metric-editor-fields">
            <label>
              {t('admin.nutritionPlan.mealTitle', 'Meal title')}
              <input value={meal.title} onChange={(event) => onUpdateMeal(meal.id, { title: event.target.value })} placeholder={t('admin.nutritionPlan.mealTitlePlaceholder', 'e.g. Breakfast, Post-workout drink')} />
            </label>
            <label>
              {t('admin.nutritionPlan.mealType', 'Type')}
              <select value={meal.type} onChange={(event) => onUpdateMeal(meal.id, { type: event.target.value })}>
                <option value="meal">{t('dashboard.nutrition.mealLabel', 'Meal')}</option>
                <option value="drink">{t('dashboard.nutrition.drinkLabel', 'Drink')}</option>
              </select>
            </label>
            <label>
              {t('admin.nutritionPlan.mealNotes', 'Notes')}
              <input value={meal.notes} onChange={(event) => onUpdateMeal(meal.id, { notes: event.target.value })} placeholder={t('admin.nutritionPlan.mealNotesPlaceholder', 'Timing, preparation, alternatives')} />
            </label>
          </div>
          <MealLinesBox mealId={meal.id} foods={foods} t={t} onAddItems={onAddItemsFromLines} />
          <div className="chart-points">
            {(meal.items || []).map((item) => (
              <div className="chart-point-row multi" key={item.id}>
                <span className="chart-point-index">{(meal.items || []).indexOf(item) + 1}</span>
                {item.estimated ? (
                  <span className="ai-estimate-badge" title={t('admin.nutritionPlan.estimatedTitle', 'AI-estimated values — please review')}>AI</span>
                ) : null}
                <input aria-label={t('admin.nutritionLib.foodName', 'Food / meal name')} placeholder={t('admin.nutritionLib.foodName', 'Food / meal name')} value={item.name} onChange={(event) => onUpdateItem(meal.id, item.id, { name: event.target.value })} />
                <input aria-label={t('admin.nutritionLib.quantity', 'Quantity')} placeholder={t('admin.nutritionLib.quantity', 'Quantity')} value={item.quantity} onChange={(event) => onUpdateItem(meal.id, item.id, { quantity: event.target.value })} />
                <input aria-label={t('admin.nutritionLib.unit', 'Unit')} placeholder={t('admin.nutritionLib.unit', 'Unit')} value={item.unit} onChange={(event) => onUpdateItem(meal.id, item.id, { unit: event.target.value })} />
                <input aria-label={t('admin.nutritionLib.calories', 'Calories (kcal)')} placeholder="kcal" type="number" min="0" value={item.calories} onChange={(event) => onUpdateItem(meal.id, item.id, { calories: event.target.value })} />
                <input aria-label={t('admin.nutritionLib.protein', 'Protein (g)')} placeholder="P" type="number" min="0" value={item.protein} onChange={(event) => onUpdateItem(meal.id, item.id, { protein: event.target.value })} />
                <input aria-label={t('admin.nutritionLib.carbs', 'Carbs (g)')} placeholder="C" type="number" min="0" value={item.carbs} onChange={(event) => onUpdateItem(meal.id, item.id, { carbs: event.target.value })} />
                <input aria-label={t('admin.nutritionLib.fats', 'Fats (g)')} placeholder="F" type="number" min="0" value={item.fats} onChange={(event) => onUpdateItem(meal.id, item.id, { fats: event.target.value })} />
                <button className="icon-button danger" type="button" onClick={() => onRemoveItem(meal.id, item.id)}>
                  <X size={16} />
                </button>
              </div>
            ))}
            <div className="result-slot-actions">
              <button className="switch-button" type="button" onClick={() => onAddItem(meal.id)}>
                <Plus size={16} />
                {t('admin.nutritionPlan.addItem', 'Add custom item')}
              </button>
              {foods.length > 0 && (
                <label className="admin-hint">
                  {t('admin.nutritionPlan.addFromLibrary', 'Add from library')}
                  <select value="" onChange={(event) => { const selected = foods.find((food) => food.id === event.target.value); if (selected) onAddLibraryItem(meal.id, selected); event.target.value = ''; }}>
                    <option value="">{t('admin.selectFood', 'Select food...')}</option>
                    {foods.filter((food) => food.isActive !== false).map((food) => (
                      <option key={food.id} value={food.id}>{food.name} — {Math.round(food.calories)} kcal</option>
                    ))}
                  </select>
                </label>
              )}
            </div>
          </div>
        </article>
      ))}
    </div>
  );
}

function PackageEditor({ form, language, onPatch, onSave, onSelectPackage, overrides, packages, saveDisabled, saving, failed, status, t }) {
  return (
    <form className="admin-form" onSubmit={onSave}>
      <label>
        {t('admin.selectPackage')}
        <select value={form.id} onChange={(event) => onSelectPackage(event.target.value)}>
          {packages.map((pkg) => (
            <option key={pkg.id} value={pkg.id}>
              {getPackageText(t, pkg.id, overrides, language).name}
            </option>
          ))}
        </select>
      </label>
      <div className="admin-form-section">
        <h3>{t('admin.packageBasicsTitle', 'Package basics')}</h3>
        <div className="metric-editor-fields">
          <label>
            {t('admin.packageDurationMonthsLabel', 'Duration (months)')}
            <input
              type="number"
              min={1}
              value={form.durationMonths}
              onChange={(event) => onPatch({ durationMonths: event.target.value })}
            />
          </label>
          <label>
            {t('admin.nameEnLabel')}
            <input value={form.enName} onChange={(event) => onPatch({ enName: event.target.value })} />
          </label>
          <label>
            {t('admin.nameArLabel')}
            <input value={form.arName} onChange={(event) => onPatch({ arName: event.target.value })} />
          </label>
        </div>
        <label className="checkbox-field-label" style={{ fontWeight: 600 }}>
          <input
            type="checkbox"
            checked={form.isActive}
            onChange={(e) => onPatch({ isActive: e.target.checked })}
            style={{ width: 'auto', minHeight: 'auto' }}
          />
          <span>{t('admin.packageActiveLabel', 'Package is active and visible on the public website')}</span>
        </label>
      </div>

      <div className="admin-form-section">
        <h3>{t('admin.packagePricingTitle', 'Pricing and discount')}</h3>
        <div className="metric-editor-fields">
          <label>
            {t('admin.priceLabel')}
            <input type="number" value={form.price} onChange={(event) => onPatch({ price: event.target.value })} />
          </label>
          <label>
            {t('admin.originalPriceLabel')}
            <input type="number" value={form.originalPrice} onChange={(event) => onPatch({ originalPrice: event.target.value })} />
          </label>
        </div>

        <div className="discount-indicator-card">
          <div>
            <span style={{ fontSize: '0.82rem', color: 'var(--muted)', display: 'block' }}>
              {t('admin.packageDiscountLabel', 'Calculated Discount Percentage')}
            </span>
            <strong className="discount-value">{calcPackageDiscount(form.originalPrice, form.price, form.isManualDiscount, form.manualDiscount)}% OFF</strong>
          </div>
          <span className={`status-badge ${form.isManualDiscount ? 'manual' : 'auto'}`}>
            {form.isManualDiscount
              ? t('admin.manualOverride', 'Manual Override')
              : t('admin.automaticCalc', 'Automatic')}
          </span>
        </div>

        <label className="checkbox-field-label" style={{ fontWeight: 600 }}>
          <input
            type="checkbox"
            checked={form.isManualDiscount}
            onChange={(e) => onPatch({ isManualDiscount: e.target.checked })}
            style={{ width: 'auto', minHeight: 'auto' }}
          />
          <span>{t('admin.enableManualDiscount', 'Override calculated discount percentage manually')}</span>
        </label>

        {form.isManualDiscount && (
          <label>
            {t('admin.manualDiscountLabel', 'Custom Discount Percentage (0 - 100%)')}
            <input
              type="number"
              min={0}
              max={100}
              value={form.manualDiscount}
              onChange={(e) => onPatch({ manualDiscount: e.target.value })}
              placeholder="e.g. 25"
            />
          </label>
        )}
      </div>

      <details className="admin-disclosure">
        <summary>{t('admin.packagePromotionTitle', 'Promotional offer')}</summary>
        <label className="checkbox-field-label" style={{ fontWeight: 600 }}>
          <input
            type="checkbox"
            checked={form.promoActive}
            onChange={(e) => onPatch({ promoActive: e.target.checked })}
            style={{ width: 'auto', minHeight: 'auto' }}
          />
          <span>{t('admin.promoActiveLabel', 'Promotion is active')}</span>
        </label>
        <div className="metric-editor-fields">
          <label>
            {t('admin.promoDiscountLabel', 'Promotion discount (%)')}
            <input type="number" min={0} max={100} value={form.promoDiscount} onChange={(event) => onPatch({ promoDiscount: event.target.value })} />
          </label>
          <label>
            {t('admin.promoStartDateLabel', 'Start date (optional)')}
            <input type="date" value={form.promoStartDate} onChange={(event) => onPatch({ promoStartDate: event.target.value })} />
          </label>
          <label>
            {t('admin.promoEndDateLabel', 'End date (optional)')}
            <input type="date" value={form.promoEndDate} onChange={(event) => onPatch({ promoEndDate: event.target.value })} />
          </label>
          <label>
            {t('admin.promoMaxSubscribersLabel', 'Maximum subscribers (optional)')}
            <input type="number" min={1} value={form.promoMaxSubscribers} onChange={(event) => onPatch({ promoMaxSubscribers: event.target.value })} />
          </label>
          <label>
            {t('admin.promoSubscriberCountLabel', 'Confirmed subscribers')}
            <input type="number" min={0} value={form.promoSubscriberCount} onChange={(event) => onPatch({ promoSubscriberCount: event.target.value })} />
          </label>
        </div>
        <p className="admin-hint">{t('admin.promoLimitHint', 'If both an end date and subscriber limit are set, the offer stops when either one is reached.')}</p>
      </details>

      <details className="admin-disclosure">
        <summary>{t('admin.friendsOfferTitle', 'Friends offer')}</summary>
        <label className="checkbox-field-label" style={{ fontWeight: 600 }}>
          <input
            type="checkbox"
            checked={form.friendsOfferActive}
            onChange={(e) => onPatch({ friendsOfferActive: e.target.checked })}
            style={{ width: 'auto', minHeight: 'auto' }}
          />
          <span>{t('admin.friendsOfferActiveLabel', 'Friends offer is active')}</span>
        </label>
        <div className="metric-editor-fields">
          <label>
            {t('admin.friendsCountLabel', 'Friends subscribing together')}
            <input type="number" min={2} value={form.friendsCount} onChange={(event) => onPatch({ friendsCount: event.target.value })} />
          </label>
          <label>
            {t('admin.friendsDiscountLabel', 'Friends discount (%)')}
            <input type="number" min={0} max={100} value={form.friendsDiscount} onChange={(event) => onPatch({ friendsDiscount: event.target.value })} />
          </label>
          <label>
            {t('admin.friendsStartDateLabel', 'Friends offer start date (optional)')}
            <input type="date" value={form.friendsStartDate} onChange={(event) => onPatch({ friendsStartDate: event.target.value })} />
          </label>
          <label>
            {t('admin.friendsEndDateLabel', 'Friends offer end date (optional)')}
            <input type="date" value={form.friendsEndDate} onChange={(event) => onPatch({ friendsEndDate: event.target.value })} />
          </label>
          <label>
            {t('admin.friendsGiftLabel', 'Gift text')}
            <input value={form.friendsGiftText} onChange={(event) => onPatch({ friendsGiftText: event.target.value })} placeholder={t('admin.friendsGiftPlaceholder', 'e.g. T-shirt gift')} />
          </label>
          <label>
            {t('admin.tshirtImageLabel', 'T-shirt image')} ({t('admin.optionalLabel', 'optional')})
            <input
              key={form.friendsTshirtImageUrl || 'empty'}
              type="file"
              accept="image/*"
              onChange={(event) => onPatch({ friendsTshirtImageFile: event.target.files?.[0] || null })}
            />
          </label>
        </div>
        {form.friendsTshirtImageUrl && (
          <div className="offer-image-preview">
            <img src={form.friendsTshirtImageUrl} alt={t('admin.tshirtImageLabel', 'T-shirt image')} loading="lazy" decoding="async" />
            <span>{t('admin.currentTshirtImage', 'Current T-shirt image')}</span>
            <button
              className="icon-button danger"
              type="button"
              onClick={() => onPatch({ friendsTshirtImageUrl: '', friendsTshirtImageFile: null })}
              title={t('admin.removeTshirtImage', 'Remove image')}
            >
              <Trash2 size={16} />
            </button>
          </div>
        )}
      </details>

      <SaveButton
        saving={saving || Boolean(saveDisabled)}
        failed={failed}
        idleText={t('admin.save', 'Save')}
        savedText={t('admin.savedLabel', 'Saved')}
        disabled={Boolean(saveDisabled)}
      />
      {status && <p className="form-status">{status}</p>}
    </form>
  );
}

const CLIENT_FILE_MAX_MB = { image: 5, video: 50, pdf: 15 };

const detectClientFileKind = (file) => {
  const type = file?.type || '';
  if (type.startsWith('image/')) return 'image';
  if (type.startsWith('video/')) return 'video';
  if (type === 'application/pdf' || (file?.name || '').toLowerCase().endsWith('.pdf')) return 'pdf';
  return '';
};

const formatClientFileSize = (bytes) => {
  const size = Number(bytes) || 0;
  if (size <= 0) return '';
  if (size < 1024 * 1024) return `${Math.max(1, Math.round(size / 1024))} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
};

const formatClientFileDate = (value, language) => {
  try {
    const date = value?.seconds ? new Date(value.seconds * 1000) : value ? new Date(value) : null;
    if (!date || Number.isNaN(date.getTime())) return '';
    return new Intl.DateTimeFormat(language === 'ar' ? 'ar-EG' : 'en-US', { year: 'numeric', month: 'short', day: 'numeric' }).format(date);
  } catch {
    return '';
  }
};

function ClientFileIcon({ kind }) {
  if (kind === 'video') return <Video size={20} />;
  if (kind === 'pdf') return <FileText size={20} />;
  return <ImageIcon size={20} />;
}

function ClientFilesSection({ files, isAdmin, language, onDelete, onUpload, t, uploadError, uploading }) {
  const [pickedFile, setPickedFile] = useState(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [localError, setLocalError] = useState('');

  const pickFile = (file) => {
    setLocalError('');
    if (!file) {
      setPickedFile(null);
      return;
    }
    const kind = detectClientFileKind(file);
    if (!kind) {
      setPickedFile(null);
      setLocalError(t('admin.files.typeError', 'Only images, videos, and PDF files are supported.'));
      return;
    }
    const maxMb = CLIENT_FILE_MAX_MB[kind];
    if (file.size > maxMb * 1024 * 1024) {
      setPickedFile(null);
      setLocalError(t('admin.files.sizeError', `This file exceeds the ${maxMb} MB limit for its type.`));
      return;
    }
    setPickedFile(file);
  };

  const handleUpload = async (event) => {
    event.preventDefault();
    setLocalError('');
    if (!pickedFile || uploading) return;
    const kind = detectClientFileKind(pickedFile);
    if (!kind) {
      setLocalError(t('admin.files.typeError', 'Only images, videos, and PDF files are supported.'));
      return;
    }
    const ok = await onUpload(pickedFile, { kind, title: title.trim(), description: description.trim() });
    if (ok) {
      setPickedFile(null);
      setTitle('');
      setDescription('');
    }
  };

  return (
    <div className="metric-editor-list">
      {isAdmin && (
        <section className="tool-panel wide">
          <div className="panel-title">
            <Upload size={20} />
            <h2>{t('admin.files.uploadTitle', 'Upload a file for this client')}</h2>
          </div>
          <p className="admin-hint">{t('admin.files.typesHint', 'Supported: images (max 5 MB), videos (max 50 MB), PDFs (max 15 MB).')}</p>
          <form className="admin-form" onSubmit={handleUpload}>
            <label>
              {t('admin.files.chooseFile', 'Choose file')}
              <input type="file" accept="image/*,video/*,application/pdf,.pdf" onChange={(event) => pickFile(event.target.files?.[0] || null)} />
            </label>
            {pickedFile && (
              <p className="admin-hint">{pickedFile.name} · {formatClientFileSize(pickedFile.size)}</p>
            )}
            <div className="wizard-form-grid">
              <label>
                {t('admin.files.fileTitle', 'Title (optional)')}
                <input value={title} onChange={(event) => setTitle(event.target.value)} placeholder={t('admin.files.titlePlaceholder', 'e.g. Week 4 meal plan PDF')} />
              </label>
              <label>
                {t('admin.files.fileDescription', 'Description (optional)')}
                <input value={description} onChange={(event) => setDescription(event.target.value)} placeholder={t('admin.files.descriptionPlaceholder', 'Short note about this file')} />
              </label>
            </div>
            <div className="result-slot-actions">
              <SaveButton
                saving={uploading}
                failed={!!uploadError}
                idleText={t('admin.files.uploadCta', 'Upload file')}
                savedText={t('admin.savedLabel', 'Saved')}
                disabled={!pickedFile}
              />
              {pickedFile && !uploading && (
                <button className="switch-button" type="button" onClick={() => { setPickedFile(null); setLocalError(''); }}>
                  <X size={16} />
                  {t('admin.cancel', 'Cancel')}
                </button>
              )}
            </div>
            {(localError || uploadError) && <p className="form-status">{localError || uploadError}</p>}
          </form>
        </section>
      )}

      {(!files || files.length === 0) ? (
        <div className="empty-state-box">
          <FileText size={32} />
          <p>{t('admin.files.empty', 'No files shared yet.')}</p>
        </div>
      ) : (
        <div className="client-list">
          {files.map((file) => (
            <div className="client-row" key={file.id}>
              <div>
                <strong>{file.title || file.fileName || t('admin.files.untitled', 'Untitled file')}</strong>
                <p className="client-email-sub">
                  {t(`admin.files.kinds.${file.kind}`, file.kind)}{file.fileName ? ` · ${file.fileName}` : ''}{file.sizeBytes ? ` · ${formatClientFileSize(file.sizeBytes)}` : ''}{formatClientFileDate(file.createdAt, language) ? ` · ${formatClientFileDate(file.createdAt, language)}` : ''}
                </p>
                {file.description && <span>{file.description}</span>}
              </div>
              <div className="reservation-actions">
                {file.kind === 'image' && file.url ? (
                  <a className="icon-button" href={file.url} target="_blank" rel="noopener noreferrer" title={t('admin.files.open', 'Open')}>
                    <ImageIcon size={16} />
                  </a>
                ) : (
                  <a className="icon-button" href={file.url} target="_blank" rel="noopener noreferrer" title={t('admin.files.open', 'Open')}>
                    <ClientFileIcon kind={file.kind} />
                  </a>
                )}
                <a className="icon-button" href={file.url} download={file.fileName || true} target="_blank" rel="noopener noreferrer" title={t('admin.files.download', 'Download')}>
                  <Download size={16} />
                </a>
                {isAdmin && onDelete && (
                  <button className="icon-button danger" type="button" onClick={() => onDelete(file)} title={t('admin.remove', 'Remove')}>
                    <Trash2 size={16} />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Checkout({ language, onClose, overrides, selectedPackage, setSelectedPackage, t }) {
  const { profile, user } = useAuth();
  const [method, setMethod] = useState('instapay');
  const [notes, setNotes] = useState('');
  const [name, setName] = useState(profile?.displayName || '');
  const [phone, setPhone] = useState("");   
  const [receipt, setReceipt] = useState(null);
  const [status, setStatus] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const availablePackages = packages.filter((pkg) => isPackageActive(pkg, overrides));
  const checkoutPackages = availablePackages.length > 0 ? availablePackages : packages;
  const currentPackage = checkoutPackages.find((pkg) => pkg.id === selectedPackage) || checkoutPackages[0] || packages[1];
  const selectedPackageId = currentPackage.id;
  const text = getPackageText(t, currentPackage.id, overrides, language);
  const pricingSnapshot = createPackageSnapshot(currentPackage, overrides, t, language);
  const activePromotion = getActivePackagePromotion(currentPackage, overrides);
  const activeFriendsOffer = getPackageFriendsOffer(currentPackage, overrides);
  const promotionCopy = getPromotionCopy(activePromotion, t, language);
  const friendsOfferCopy = getFriendsOfferCopy(activeFriendsOffer, t);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  // Renewals: prefill the phone from the client's most recent reservation
  // so returning clients only pick a package and upload a new receipt.
  useEffect(() => {
    if (phone || !db || !user?.uid) return undefined;
    let active = true;
    (async () => {
      try {
        const snap = await getDocs(query(collection(db, 'checkoutReservations'), where('userId', '==', user.uid)));
        let latest = '';
        let latestTime = -1;
        snap.forEach((item) => {
          const data = item.data() || {};
          const created = timestampToMillis(data.createdAt);
          if (created != null && created > latestTime && data.contact) {
            latestTime = created;
            latest = String(data.contact).replace(/^\+/, '');
          }
        });
        if (active && latest && !phone) setPhone(latest);
      } catch {
        // Non-fatal: the client simply types the phone manually.
      }
    })();
    return () => {
      active = false;
    };
  }, [user?.uid, phone]);

  async function submitReservation(event) {
    event.preventDefault();
    setStatus('');
    setSubmitError('');

if (!phone || phone.replace(/\D/g, '').length < 11) {
      setSubmitError(t('checkout.phoneInvalid'));
      return;
    }
    if (!receipt) {
      setSubmitError(t('checkout.receiptRequired'));
      return;
    }

    setSubmitting(true);
    try {
      if (!db) throw new Error(t('checkout.notConfigured'));

      // Idempotency guard (rate limiting): one pending review at a time, checked
      // BEFORE the receipt upload so spam attempts cost nothing. Renewals pass
      // naturally because expired users have no pending reservation.
      if (user?.uid) {
        try {
          const existing = await getDocs(query(collection(db, 'checkoutReservations'), where('userId', '==', user.uid)));
          let hasPending = false;
          existing.forEach((item) => {
            if ((item.data() || {}).status === 'pending') hasPending = true;
          });
          if (hasPending) {
            setSubmitError(t('checkout.alreadyPending'));
            return;
          }
        } catch {
          // Non-fatal: if the check itself fails, let the submission proceed.
        }
      }

      const receiptPath = await uploadToCloudinary(receipt, 'image', 'receipts');
      const fullContact = `+${phone}`;

      const resRef = await addDoc(collection(db, 'checkoutReservations'), {
        name,
        contact: fullContact,
        userId: user?.uid || null,
        packageId: selectedPackageId,
        pricingSnapshot: {
          ...pricingSnapshot,
          subscriptionDate: serverTimestamp()
        },
        paymentMethod: method,
        notes,
        receiptPath,
        status: 'pending',
        isRenewal: Boolean(profile?.purchasedPackageId || profile?.purchaseSnapshot),
        createdAt: serverTimestamp()
      });

      await createNotification({
        id: `payment_${resRef.id}`,
        type: receipt ? 'receipt' : 'payment',
        title: receipt ? 'Payment Receipt Uploaded' : 'New Payment Reservation',
        body: receipt
          ? `${name} uploaded a payment receipt for ${selectedPackageId.toUpperCase()} package verification.`
          : `${name} submitted a new payment reservation for ${selectedPackageId.toUpperCase()}.`,
        recipientType: 'admin',
        actionType: 'nav_tab',
        actionTarget: 'subscriptions',
        createdBy: user?.uid || 'guest'
      });

      setStatus(t('checkout.success'));
      setSubmitted(true);
    } catch (err) {
      setSubmitError(err.message === t('checkout.notConfigured') ? err.message : t('checkout.submitError'));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="checkout-panel modal-content">
      <div>
        <p className="eyebrow">{t('checkout.eyebrow')}</p>
        <h2 id="checkout-title">{t('checkout.title')}</h2>
        <p>{t('checkout.body')}</p>
        <ol className="checkout-steps">
          <li>{t('checkout.step1')}</li>
          <li>{t('checkout.step2')}</li>
          <li>{t('checkout.step3')}</li>
        </ol>
        <div className="checkout-summary">
          <span>{t('checkout.selected')}</span>
          <strong>
            {text.name} · {getPackageDurationText(pricingSnapshot.durationMonths, t)} · {formatEgp(pricingSnapshot.paidPrice, language)}
          </strong>
          {pricingSnapshot.discountPercentage > 0 && (
            <span>{pricingSnapshot.discountPercentage}% {t('packages.off', 'OFF')}</span>
          )}
          {promotionCopy && (
            <span>{promotionCopy.details ? `${promotionCopy.title} — ${promotionCopy.details}` : promotionCopy.title}</span>
          )}
          {activePromotion?.maxSubscribers && <OfferSubscriberProgress promotion={activePromotion} t={t} />}
          {activePromotion?.endDate && <OfferCountdown endDate={activePromotion.endDate} now={now} t={t} />}
          {friendsOfferCopy && <span>{t('packages.friendsOffer', 'Friends offer')}: {friendsOfferCopy}</span>}
          {activeFriendsOffer?.endDate && <OfferCountdown endDate={activeFriendsOffer.endDate} now={now} t={t} />}
        </div>
      </div>

      {!submitted ? (
        <form className="checkout-form" onSubmit={submitReservation}>
          <label>
            {t('checkout.selected')}
            <select value={selectedPackageId} onChange={(event) => setSelectedPackage(event.target.value)}>
              {checkoutPackages.map((pkg) => (
                <option value={pkg.id} key={pkg.id}>
                  {getPackageText(t, pkg.id, overrides, language).name} · {getPackageDurationText(getPackageDurationMonths(pkg, overrides), t)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t('checkout.name')}
            <input value={name} onChange={(event) => setName(event.target.value)} required />
          </label>
          <label>
            {t('checkout.contact')}
            <PhoneInput
              defaultCountry="eg"
              value={phone}
              onChange={setPhone}
              enableSearch
              inputProps={{
                required: true,
                name: "phone",
              }}
            />
            <span className="field-hint">{t('checkout.phoneHint')}</span>
          </label>
          <fieldset>
            <legend>{t('checkout.method')}</legend>
            <div className="payment-grid">
              {paymentMethods.map((item) => (
                <button className={method === item ? 'selected' : ''} type="button" key={item} onClick={() => setMethod(item)}>
                  <CircleDollarSign size={18} />
                  <span>{t(`checkout.methods.${item}`)}</span>
                </button>
              ))}
            </div>
            {paymentDetails[method] && (
              <div className="payment-detail-box">
                <span>{t('checkout.sendTo')}</span>
                {method !== 'instapay' && (
                  <strong>{paymentDetails[method].label}: {paymentDetails[method].value}</strong>
                )}
                {paymentDetails[method].qr && (
                  <img className="payment-qr" src={paymentDetails[method].qr} alt={`${paymentDetails[method].label} QR code`} width="140" height="140" loading="lazy" decoding="async" />
                )}
              </div>
            )}
          </fieldset>
          <label>
            {t('checkout.receipt')}
            <input type="file" accept="image/*" onChange={(event) => setReceipt(event.target.files?.[0] || null)} />
          </label>
          <label>
            {t('checkout.notes')}
            <textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder={t('checkout.notesPlaceholder')} />
          </label>
          <button className="send-btn" type="submit" disabled={submitting}>
            <span className="svg-wrapper-1">
              <span className="svg-wrapper">
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="22" height="22">
                  <path fill="none" d="M0 0h24v24H0z"></path>
                  <path
                    fill="currentColor"
                    d="M1.946 9.315c-.522-.174-.527-.455.01-.634l19.087-6.362c.529-.176.832.12.684.638l-5.454 19.086c-.15.529-.455.547-.679.045L12 14l6-8-8 6-8.054-2.685z"
                  ></path>
                </svg>
              </span>
            </span>
            <span>{submitting ? t('checkout.processing') : t('checkout.submit')}</span>
          </button>
          {submitError && <p className="form-error">{submitError}</p>}
        </form>
      ) : (
        <div className="checkout-success">
          <p className="form-status">{status}</p>
          <p className="checkout-followup">{t('checkout.followUp')}</p>
          <button className="switch-button" type="button" onClick={onClose}>
            {t('checkout.close')}
          </button>
        </div>
      )}
    </div>
  );
}

const authErrorMap = {
  'auth/invalid-credential': 'invalidCredential',
  'auth/wrong-password': 'invalidCredential',
  'auth/user-not-found': 'invalidCredential',
  'auth/invalid-email': 'invalidEmail',
  'auth/email-already-in-use': 'emailInUse',
  'auth/weak-password': 'weakPassword',
  'auth/too-many-requests': 'tooManyRequests',
  'auth/unauthorized-domain': 'unauthorizedDomain',
  'auth/popup-closed-by-user': 'popupClosed',
  'auth/network-request-failed': 'network',
  'auth/invalid-phone-number': 'invalidPhone',
  'auth/invalid-verification-code': 'invalidCode',
  'auth/code-expired': 'codeExpired',
  'auth/operation-not-allowed': 'providerDisabled',
  'auth/quota-exceeded': 'smsQuota'
};

function friendlyAuthError(error, t) {
  const key = authErrorMap[error?.code] || 'generic';
  return t(`auth.errors.${key}`);
}

function GoogleMark({ size = 18 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false">
      <path
        d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
        fill="#4285F4"
      />
      <path
        d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.16v2.84C3.99 20.53 7.7 23 12 23z"
        fill="#34A853"
      />
      <path
        d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.16C1.43 8.55 1 10.22 1 12s.43 3.45 1.16 4.93l3.68-2.84z"
        fill="#FBBC05"
      />
      <path
        d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.16 7.07l3.68 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
        fill="#EA4335"
      />
    </svg>
  );
}

function AuthSection({ onDashboard, setOpen, t }) {
  const auth = useAuth();
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', password: '', confirm: '' });
  const [error, setError] = useState('');
  const [resetStatus, setResetStatus] = useState('');
  const [phone, setPhone] = useState('');
  const [phoneName, setPhoneName] = useState('');
  const [phoneStep, setPhoneStep] = useState('number');
  const [code, setCode] = useState('');
  const [confirmation, setConfirmation] = useState(null);
  const [sending, setSending] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [codeAttempts, setCodeAttempts] = useState(0);
  const verifierRef = useRef(null);

  // Simple client-side rate limit for account creation. The public API key lets
  // anyone call signup directly, so this cannot stop a determined script (that
  // is what App Check is for); it does stop the accidental tap-spam / retry
  // storms that had created a dozen duplicate accounts in one burst.
  const SIGNUP_COOLDOWN_MS = 60000;
  const SIGNUP_THROTTLE_KEY = 'elevate.auth.lastSignupAttempt';
  const withinSignupCooldown = () => {
    try {
      const last = Number(window.localStorage.getItem(SIGNUP_THROTTLE_KEY) || 0);
      return Boolean(last) && Date.now() - last < SIGNUP_COOLDOWN_MS;
    } catch {
      return false;
    }
  };
  const markSignupAttempt = () => {
    try {
      window.localStorage.setItem(SIGNUP_THROTTLE_KEY, String(Date.now()));
    } catch {
      /* storage unavailable (private mode) — the submit lock still applies */
    }
  };

  useEffect(() => {
    if (auth.user) {
      setOpen(false);
      onDashboard();
    }
  }, [auth.user, onDashboard, setOpen]);

  useEffect(() => () => {
    try {
      verifierRef.current?.clear();
    } catch {
      /* already cleared */
    }
    verifierRef.current = null;
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const id = setTimeout(() => setCooldown((left) => left - 1), 1000);
    return () => clearTimeout(id);
  }, [cooldown]);

  async function handleSubmit(event) {
    event.preventDefault();
    if (submitting) return;
    setError('');
    if (mode === 'signup') {
      if (withinSignupCooldown()) {
        setError(t('auth.tooManyAttempts'));
        return;
      }
      markSignupAttempt();
    }
    setSubmitting(true);
    try {
      if (!auth.configured) throw new Error(t('auth.configMissing'));
      if (mode === 'login') await auth.login(form.email, form.password);
      else {
        if (form.password !== form.confirm) {
          setError(t('auth.passwordMismatch'));
          return;
        }
        await auth.signup(form.name, form.email, form.password);
      }
    } catch (err) {
      setError(err.code ? friendlyAuthError(err, t) : err.message);
    } finally {
      setSubmitting(false);
    }
  }
  async function handleForgotPassword() {
    setError('');
    setResetStatus('');
    if (!form.email) {
      setError(t('auth.emailNeededForReset'));
      return;
    }
    try {
      if (!auth.configured) throw new Error(t('auth.configMissing'));
      await auth.resetPassword(form.email);
      setResetStatus(t('auth.resetSent'));
    } catch (err) {
      setError(err.code ? friendlyAuthError(err, t) : err.message);
    }
  }
  async function handleGoogle() {
    if (submitting) return;
    setError('');
    if (withinSignupCooldown()) {
      setError(t('auth.tooManyAttempts'));
      return;
    }
    markSignupAttempt();
    setSubmitting(true);
    try {
      if (!auth.configured) throw new Error(t('auth.configMissing'));
      await auth.loginWithGoogle();
    } catch (err) {
      setError(err.code ? friendlyAuthError(err, t) : err.message);
    } finally {
      setSubmitting(false);
    }
  }

  async function handleSendCode() {
    if (sending || cooldown > 0) return;
    setError('');
    setResetStatus('');
    setSending(true);
    try {
      if (!auth.configured) throw new Error(t('auth.configMissing'));
      if (!phone || phone.replace(/\D/g, '').length < 8) throw { code: 'auth/invalid-phone-number' };
      // Reuse a single verifier: rendering a new widget on every retry throws
      // "reCAPTCHA has already been rendered in this element".
      if (!verifierRef.current) {
        verifierRef.current = auth.createPhoneVerifier('auth-recaptcha');
      }
      const conf = await auth.sendPhoneCode(phone, verifierRef.current);
      setConfirmation(conf);
      setPhoneStep('code');
      setCodeAttempts(0);
      setCooldown(60);
      setResetStatus(t('auth.codeSent'));
    } catch (err) {
      setError(err.code ? friendlyAuthError(err, t) : err.message);
    } finally {
      setSending(false);
    }
  }

  async function handleVerifyCode() {
    if (verifying) return;
    setError('');
    setVerifying(true);
    try {
      if (!confirmation) throw { code: 'auth/code-expired' };
      await auth.confirmPhoneCode(confirmation, code.trim(), phoneName);
    } catch (err) {
      const nextAttempts = codeAttempts + 1;
      setCodeAttempts(nextAttempts);
      if (nextAttempts >= 5) {
        // Too many wrong codes: force a fresh code instead of hammering.
        try {
          verifierRef.current?.clear();
        } catch {
          /* already cleared */
        }
        verifierRef.current = null;
        setConfirmation(null);
        setCode('');
        setCodeAttempts(0);
        setPhoneStep('number');
        setCooldown(60);
      }
      setError(err.code ? friendlyAuthError(err, t) : err.message);
    } finally {
      setVerifying(false);
    }
  }

  return (
    <div className="auth-split">
      <div className="auth-brand">
        <div className="auth-brand-mark">
          <EmMark />
        </div>
        <p className="auth-brand-name">Elevate with Malek</p>
        <p className="auth-brand-tagline">{t('auth.brand.tagline')}</p>
        <ul className="auth-brand-points">
          <li>
            <Check size={16} />
            <span>{t('auth.brand.p1')}</span>
          </li>
          <li>
            <Check size={16} />
            <span>{t('auth.brand.p2')}</span>
          </li>
          <li>
            <Check size={16} />
            <span>{t('auth.brand.p3')}</span>
          </li>
        </ul>
      </div>
      <div className="auth-panel modal-content">
        <div>
          <p className="eyebrow">{t('nav.signin')}</p>
          <h2 id="auth-title">{t('auth.title')}</h2>
          <p>{t('auth.subtitle')}</p>
          {!hasFirebaseConfig && <p className="config-note">{t('auth.configMissing')}</p>}
        </div>
      {mode === 'phone' ? (
        <div className="auth-form">
          {phoneStep === 'number' ? (
            <>
              <label className="auth-field">
                <span className="auth-field-label">{t('auth.name')}</span>
                <span className="auth-field-wrap">
                  <UserRound size={18} />
                  <input value={phoneName} onChange={(event) => setPhoneName(event.target.value)} required autoComplete="name" />
                </span>
              </label>
              <label className="auth-field">
                <span className="auth-field-label">{t('auth.phoneNumber')}</span>
                <PhoneInput
                  defaultCountry="eg"
                  value={phone}
                  onChange={setPhone}
                  enableSearch
                  inputProps={{ required: true, name: 'phone' }}
                />
              </label>
              <div id="auth-recaptcha" />
              <button className="primary-action" type="button" onClick={handleSendCode} disabled={sending || cooldown > 0}>
                <MessageCircle size={18} />
                {sending
                  ? t('auth.sendingCode', 'Sending…')
                  : cooldown > 0
                    ? t('auth.resendIn', 'Resend code in {s}s').replace('{s}', String(cooldown))
                    : confirmation
                      ? t('auth.resendCode', 'Resend code')
                      : t('auth.sendCode')}
              </button>
            </>
          ) : (
            <>
              <label className="auth-field">
                <span className="auth-field-label">{t('auth.codeLabel')}</span>
                <span className="auth-field-wrap">
                  <MessageCircle size={18} />
                  <input
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    value={code}
                    onChange={(event) => setCode(event.target.value)}
                    required
                  />
                </span>
              </label>
              <button className="primary-action" type="button" onClick={handleVerifyCode} disabled={verifying}>
                <Check size={18} />
                {t('auth.verifyCode')}
              </button>
              <button className="switch-button" type="button" onClick={() => { setPhoneStep('number'); setError(''); }}>
                {t('auth.wrongNumber')}
              </button>
            </>
          )}
          {resetStatus && <p className="form-status">{resetStatus}</p>}
          <button className="switch-button" type="button" onClick={() => { setMode('login'); setError(''); }}>
            {t('auth.backToEmail')}
          </button>
          {(error || auth.authError) && <p className="form-error">{error || auth.authError}</p>}
        </div>
      ) : (
      <form onSubmit={handleSubmit} className="auth-form">
        {mode === 'signup' && (
          <label className="auth-field">
            <span className="auth-field-label">{t('auth.name')}</span>
            <span className="auth-field-wrap">
              <UserRound size={18} />
              <input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required autoComplete="name" />
            </span>
          </label>
        )}
        <label className="auth-field">
          <span className="auth-field-label">{t('auth.email')}</span>
          <span className="auth-field-wrap">
            <Mail size={18} />
            <input type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required autoComplete="email" />
          </span>
        </label>
        <label className="auth-field">
          <span className="auth-field-label">{t('auth.password')}</span>
          <span className="auth-field-wrap">
            <Lock size={18} />
            <input type="password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} required minLength={6} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} />
          </span>
        </label>
        {mode === 'signup' && (
          <label className="auth-field">
            <span className="auth-field-label">{t('auth.confirmPassword')}</span>
            <span className="auth-field-wrap">
              <Lock size={18} />
              <input type="password" value={form.confirm} onChange={(event) => setForm({ ...form, confirm: event.target.value })} required minLength={6} autoComplete="new-password" />
            </span>
          </label>
        )}
        {mode === 'login' && (
          <button className="forgot-password-link" type="button" onClick={handleForgotPassword}>
            {t('auth.forgotPassword')}
          </button>
        )}
        {resetStatus && <p className="form-status">{resetStatus}</p>}
        <button className="primary-action" type="submit" disabled={submitting}>
          <LogIn size={18} />
          {mode === 'login' ? t('auth.login') : t('auth.signup')}
        </button>
        <div className="social-row">
          <button className="google-button" type="button" onClick={handleGoogle} disabled={submitting}>
            <GoogleMark />
            {t('auth.google')}
          </button>
          <button className="phone-button" type="button" onClick={() => { setMode('phone'); setPhoneStep('number'); setError(''); setResetStatus(''); }}>
            <Smartphone size={18} />
            {t('auth.usePhone')}
          </button>
        </div>
        <button className="switch-button" type="button" onClick={() => { setMode(mode === 'login' ? 'signup' : 'login'); setForm((current) => ({ ...current, confirm: '' })); }}>
          {mode === 'login' ? t('auth.switchToSignup') : t('auth.switchToLogin')}
        </button>
        {(error || auth.authError) && <p className="form-error">{error || auth.authError}</p>}
      </form>
      )}
      </div>
    </div>
  );
}

function Dashboard({ activeTab: propActiveTab, language, onGo, setActiveTab: propSetActiveTab, t }) {
  const { user, profile, hasActiveSubscription, isAdmin, resendVerification, refreshProfile } = useAuth();
  const subscriptionExpired = !isAdmin && isSubscriptionExpired(profile);
  const hadPriorSubscription = Boolean(profile?.purchasedPackageId || profile?.purchaseSnapshot);
  const { items: allVideos } = useFirestoreCollection('videos', fallbackVideos, 24);
  const videos = isAdmin ? allVideos : allVideos.filter((video) => !video.packageId || video.packageId === profile?.packageId);
  const [internalTab, setInternalTab] = useState('overview');
  const activeTab = propActiveTab !== undefined ? propActiveTab : internalTab;
  const setActiveTab = propSetActiveTab !== undefined ? propSetActiveTab : setInternalTab;
  const [resendStatus, setResendStatus] = useState('');

  // Active Assigned Nutrition Plan & Proposed Plan State
  const [assignedPlan, setAssignedPlan] = useState('');
  const [assignedMeals, setAssignedMeals] = useState([]);
  const [loadingPlan, setLoadingPlan] = useState(false);
  const [proposedText, setProposedText] = useState('');
  const [proposedStatus, setProposedStatus] = useState('');
  const [submittingProposed, setSubmittingProposed] = useState(false);

  // AI Nutrition Coach State
  const [aiPrompt, setAiPrompt] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiMessages, setAiMessages] = useState([
    {
      role: 'assistant',
      text: t('dashboard.ai.welcomeMessage', "Hello! I am Coach Malek's AI Assistant. Ask me anything about your custom plan, food substitutions, or daily targets!")
    }
  ]);
  const [aiUsage, setAiUsage] = useState({ remaining: 10, dailyLimit: 10 });

  // Real chat: conversation list + per-conversation messages (scoped reads only).
  // Gemini context stays limited to the latest 2 days of the CURRENT conversation.
  const [aiChats, setAiChats] = useState([]);
  const [activeChatId, setActiveChatId] = useState(null);

  const aiChatStorageKey = user?.uid ? `elevate-ai-chat:${user.uid}` : null;

  useEffect(() => {
    if (!db || !user?.uid) return undefined;
    const chatsQuery = query(
      collection(db, 'aiChats'),
      where('userId', '==', user.uid),
      orderBy('updatedAt', 'desc'),
      limit(25)
    );
    const unsubscribe = onSnapshot(
      chatsQuery,
      (snapshot) => {
        const rows = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
        setAiChats(rows);
        const stored = (() => {
          try {
            return window.localStorage.getItem(`elevate-ai-chat:${user.uid}`);
          } catch {
            return null;
          }
        })();
        setActiveChatId((current) => {
          if (current && rows.some((row) => row.id === current)) return current;
          if (stored && rows.some((row) => row.id === stored)) return stored;
          return rows.length > 0 ? rows[0].id : null;
        });
      },
      (err) => {
        console.warn('Error loading AI conversations:', err);
      }
    );
    return () => unsubscribe();
  }, [user?.uid]);

  // Persistent chat history per conversation: latest 2 days only (older stays stored, never loaded or sent)
  useEffect(() => {
    if (!db || !user?.uid) return undefined;
    if (!activeChatId) {
      setAiMessages([buildAiWelcomeMessage(t)]);
      return undefined;
    }
    let active = true;
    async function loadChatHistory() {
      try {
        const cutoffStr = formatLocalDate(addLocalDays(new Date(), -1));
        const historyQuery = query(
          collection(db, 'aiChatMessages'),
          where('chatId', '==', activeChatId),
          orderBy('createdAt', 'desc'),
          limit(60)
        );
        const snapshot = await getDocs(historyQuery);
        if (!active) return;
        const rows = snapshot.docs
          .map((item) => ({ id: item.id, ...item.data() }))
          .filter((item) => item.userId === user.uid && (item.role === 'user' || item.role === 'assistant') && typeof item.text === 'string' && item.text && (item.date || '') >= cutoffStr)
          .sort((a, b) => {
            const aTime = a.createdAt?.seconds || 0;
            const bTime = b.createdAt?.seconds || 0;
            return aTime - bTime;
          })
          .slice(-40)
          .map((item) => ({ role: item.role, text: item.text }));
        setAiMessages(rows.length > 0 ? rows : [buildAiWelcomeMessage(t)]);
      } catch (err) {
        console.warn('Error loading AI chat history:', err);
      }
    }
    loadChatHistory();
    return () => { active = false; };
  }, [user?.uid, activeChatId, t]);

  const startNewAiChat = () => {
    setActiveChatId(null);
    setAiMessages([buildAiWelcomeMessage(t)]);
    try {
      if (aiChatStorageKey) window.localStorage.removeItem(aiChatStorageKey);
    } catch {
      // Non-fatal: conversation selection simply resets for this session.
    }
  };

  // Progress & Client Transformations State
  const [chartData, setChartData] = useState(null);
  const [clientTransformation, setClientTransformation] = useState(null);
  const [dailyLogs, setDailyLogs] = useState([]);
  const [loadingProgress, setLoadingProgress] = useState(false);

  // Files shared by the coach (client sees only their own via rules)
  const [sharedFiles, setSharedFiles] = useState([]);
  const [loadingFiles, setLoadingFiles] = useState(false);

  const isPasswordAccount = user?.providerData?.[0]?.providerId === 'password';
  const needsVerification = !isAdmin && isPasswordAccount && !user?.emailVerified;

  const todayStr = formatLocalDate();

  // Load User Nutrition Plan & Proposed Plans (live so admin-prepared plans appear immediately after approval)
  useEffect(() => {
    if (!db || !user?.uid) return undefined;
    setLoadingPlan(true);
    const planRef = doc(db, 'nutritionPlans', user.uid);
    const unsubscribe = onSnapshot(
      planRef,
      (planSnap) => {
        if (planSnap.exists()) {
          const data = planSnap.data();
          setAssignedPlan(data.body || '');
          setAssignedMeals(normalizePlanMeals(data.meals));
        } else {
          setAssignedPlan('');
          setAssignedMeals([]);
        }
        setLoadingPlan(false);
      },
      (err) => {
        console.warn('Error loading nutrition plan:', err);
        setLoadingPlan(false);
      }
    );
    return () => unsubscribe();
  }, [user?.uid]);

  // Live-sync files the coach shares with this client (rules restrict to own clientId).
  useEffect(() => {
    if (!db || !user?.uid) {
      setSharedFiles([]);
      setLoadingFiles(false);
      return undefined;
    }
    setLoadingFiles(true);
    const filesQuery = query(collection(db, 'clientFiles'), where('clientId', '==', user.uid));
    const unsubscribe = onSnapshot(
      filesQuery,
      (snapshot) => {
        const rows = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
        rows.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
        setSharedFiles(rows);
        setLoadingFiles(false);
      },
      (err) => {
        console.warn('Error loading shared files:', err);
        setLoadingFiles(false);
      }
    );
    return () => unsubscribe();
  }, [user?.uid]);

  // Own payment/subscription requests (owner-readable) for the pre-approval payment step.
  const [myReservations, setMyReservations] = useState([]);
  useEffect(() => {
    if (!db || !user?.uid) {
      setMyReservations([]);
      return undefined;
    }
    const reservationsQuery = query(collection(db, 'checkoutReservations'), where('userId', '==', user.uid));
    const unsubscribe = onSnapshot(
      reservationsQuery,
      (snapshot) => {
        const rows = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
        rows.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
        setMyReservations(rows);
      },
      (err) => {
        console.warn('Error loading own reservations:', err);
      }
    );
    return () => unsubscribe();
  }, [user?.uid]);

  // Live-sync Progress Charts, Client Transformations, & recent Daily Logs.
  useEffect(() => {
    if (!db || !user?.uid) {
      setLoadingProgress(false);
      return undefined;
    }

    setLoadingProgress(true);
    const unsubscribes = [];
    const { startDate, endDate } = recentLocalDateRange(DAILY_ANALYTICS_WINDOW_DAYS);

    unsubscribes.push(
      onSnapshot(
        doc(db, 'progressCharts', user.uid),
        (snapshot) => setChartData(snapshot.exists() ? snapshot.data() : null),
        (err) => console.warn('Error loading progress chart:', err)
      )
    );

    unsubscribes.push(
      onSnapshot(
        doc(db, 'clientTransformations', user.uid),
        (snapshot) => setClientTransformation(snapshot.exists() ? snapshot.data() : null),
        (err) => console.warn('Error loading client transformations:', err)
      )
    );

    const logIds = buildDailyLogIds(user.uid, startDate, endDate);
    const logChunks = chunkArray(logIds, 30);
    const chunkRows = new Map();

    logChunks.forEach((ids, index) => {
      const logsQuery = query(collection(db, 'dailyLogs'), where(documentId(), 'in', ids));
      unsubscribes.push(
        onSnapshot(
          logsQuery,
          (snapshot) => {
            chunkRows.set(
              index,
              snapshot.docs
                .map((item) => ({ id: item.id, ...item.data() }))
                .filter((item) => item.userId === user.uid && item.date >= startDate && item.date <= endDate)
            );
            const merged = [...chunkRows.values()]
              .flat()
              .sort((a, b) => String(a.date || '').localeCompare(String(b.date || '')));
            setDailyLogs(merged);
            setLoadingProgress(false);
          },
          (err) => {
            console.warn('Error loading daily logs for progress:', err);
            setLoadingProgress(false);
          }
        )
      );
    });

    if (!logChunks.length) setLoadingProgress(false);

    return () => {
      unsubscribes.forEach((unsubscribe) => unsubscribe());
    };
  }, [user?.uid]);

  const weightLogs = dailyLogs
    .filter((log) => getDailyLogMetricValue(log, 'weight') != null)
    .map((log) => ({ date: log.date, w: Number(log.morningWeight) }));
  const rollingBasisWeight = basisWeight(weightLogs, todayStr);
  const currentTargets = profile ? calcTargets({
    sex: profile.gender || 'm',
    age: profile.age || 25,
    ht: profile.height || 170,
    w: rollingBasisWeight || profile.weight || 70,
    act: profile.activityLevel || 1.375,
    gw: profile.targetWeight || 70
  }) : null;

  const savedTargets = { klo: profile?.targetCaloriesMin || 0, khi: profile?.targetCaloriesMax || 0 };
  const isTargetStale = currentTargets && targetsMoved(currentTargets, savedTargets);
  const dailyAnalyticsChart = createDailyAnalyticsChart(dailyLogs, profile, t);
  const coachAuthoredChart = getCoachAuthoredChart(chartData, dailyAnalyticsChart, t);
  const progressSummary = createProgressSummary(dailyLogs, profile);

  // Handle Submit Proposed Nutrition Plan
  async function handleSubmitProposedPlan(e) {
    e.preventDefault();
    if (!db || !user?.uid || !proposedText.trim()) return;
    setSubmittingProposed(true);
    setProposedStatus('');
    try {
      const planDoc = await addDoc(collection(db, 'proposedPlans'), {
        userId: user.uid,
        userName: profile?.displayName || user.email || 'Client',
        body: proposedText.trim(),
        status: 'pending',
        createdAt: serverTimestamp()
      });

      await createNotification({
        id: `proposed_plan_${planDoc.id}`,
        type: 'nutrition',
        title: 'New Meal Plan Request',
        body: `${profile?.displayName || user.email || 'Client'} submitted a proposed meal-plan variation.`,
        recipientType: 'admin',
        actionType: 'nav_tab',
        actionTarget: 'requests',
        createdBy: user.uid
      });

      setProposedStatus(t('dashboard.nutrition.proposedSuccess', 'Meal plan proposed! Coach Malek will review and activate it soon.'));
      setProposedText('');
    } catch (err) {
      console.error('Error proposing plan:', err);
      setProposedStatus(t('admin.saveError', 'Failed to submit plan proposal.'));
    } finally {
      setSubmittingProposed(false);
    }
  }

  // Handle Send AI Coach Prompt
  async function handleSendAiPrompt(e) {
    e.preventDefault();
    if (!aiPrompt.trim() || aiLoading) return;
    const userMsg = aiPrompt.trim();
    setAiPrompt('');
    setAiMessages((prev) => [...prev, { role: 'user', text: userMsg }]);
    setAiLoading(true);

    try {
      const response = await askAiCoach({ prompt: userMsg, chatId: activeChatId });
      const replyText = response?.reply || response?.data?.reply;
      const remainingVal = typeof response?.remaining === 'number' ? response.remaining : response?.data?.remaining;
      const limitVal = response?.dailyLimit || response?.data?.dailyLimit || 10;
      const returnedChatId = response?.chatId || response?.data?.chatId || null;

      if (returnedChatId && returnedChatId !== activeChatId) {
        setActiveChatId(returnedChatId);
        try {
          if (aiChatStorageKey) window.localStorage.setItem(aiChatStorageKey, returnedChatId);
        } catch {
          // Non-fatal: conversation selection simply resets next session.
        }
      }

      if (replyText) {
        setAiMessages((prev) => [...prev, { role: 'assistant', text: replyText }]);
        if (typeof remainingVal === 'number') {
          setAiUsage({ remaining: remainingVal, dailyLimit: limitVal });
        }
      } else {
        setAiMessages((prev) => [...prev, { role: 'assistant', text: t('dashboard.ai.errorReply', 'Sorry, I could not process your request right now.') }]);
      }
    } catch (err) {
      console.error('AI Coach invocation error:', err);
      setAiMessages((prev) => [
        ...prev,
        { role: 'assistant', text: err?.message || t('dashboard.ai.errorReply', 'AI Coach is temporarily unavailable.') }
      ]);
    } finally {
      setAiLoading(false);
    }
  }

  async function handleResend() {
    setResendStatus('');
    try {
      await resendVerification();
      setResendStatus(t('dashboard.verificationSent'));
    } catch {
      setResendStatus(t('auth.errors.generic'));
    }
  }

  const tabsConfig = [
    ['overview', t('dashboard.tabs.overview', 'Overview'), <LayoutDashboard key="ov" size={16} />, 'var(--brass)'],
    ['tracking', t('dashboard.tabs.tracking', 'Today'), <Calendar key="tr" size={16} />, 'var(--moss)'],
    ['nutrition', t('dashboard.tabs.nutrition', 'My Plan'), <Apple key="nu" size={16} />, 'var(--plum)'],
    ['progress', t('dashboard.tabs.progress', 'Progress'), <BarChart3 key="pr" size={16} />, 'var(--tab-info)'],
    ['training', t('dashboard.tabs.training', 'Training'), <Dumbbell key="tg" size={16} />, 'var(--danger)'],
    ['ai', t('dashboard.tabs.ai', 'Coach / AI'), <Sparkles key="ai" size={16} />, 'var(--brass)'],
    ['transformations', t('dashboard.tabs.transformations', 'Photos'), <ImageIcon key="tf" size={16} />, 'var(--moss)'],
    ['files', t('dashboard.tabs.files', 'Files'), <FileText key="fl" size={16} />, 'var(--plum)'],
    ['profile', t('dashboard.tabs.profile', 'Profile'), <UserRound key="pf" size={16} />, 'var(--tab-info)']
  ];

  return (
    <main className="section dashboard-view">
      <button className="back-link" type="button" onClick={() => onGo('home')}>
        <ArrowLeft size={16} />
        {t('dashboard.backHome')}
      </button>
      <div className="dashboard-heading">
        <div>
          <p className="eyebrow">{profile?.displayName || t('dashboard.fallbackName')}</p>
          <h1>{t('dashboard.title')}</h1>
          <p>{t('dashboard.subtitle')}</p>
        </div>
        <span className={`subscription-pill ${hasActiveSubscription ? 'active' : ''}`}>
          {hasActiveSubscription
            ? profile?.packageId
              ? `${t('dashboard.active')} · ${getPackageText(t, profile.packageId, {}, language).name}`
              : t('dashboard.active')
            : t('dashboard.inactive')}
        </span>
      </div>

      {needsVerification ? (
        <div className="verify-panel">
          <Lock size={26} />
          <h2>{t('dashboard.verifyTitle')}</h2>
          <p>{t('dashboard.verifyBody')}</p>
          <p style={{ color: 'red' }}>{t('dashboard.verifySpamNote')}</p>
          <button className="primary-action compact" type="button" onClick={handleResend}>
            {t('dashboard.resendVerification')}
          </button>
          {resendStatus && <p className="form-status">{resendStatus}</p>}
        </div>
      ) : !isAdmin && profile?.accountApproved === false ? (
        <div className="verify-panel">
          <Lock size={26} />
          <h2>{t('dashboard.accountPendingTitle', 'Account pending approval')}</h2>
          <p>{t('dashboard.accountPendingBody', 'Your account is under review. Once the coach approves it, you will be able to choose a package and submit payment.')}</p>
          <button
            className="switch-button"
            type="button"
            onClick={async () => {
              setResendStatus('');
              try {
                await refreshProfile();
              } catch {
                setResendStatus(t('auth.errors.generic'));
              }
            }}
          >
            {t('dashboard.pendingRecheck', 'Check approval status')}
          </button>
          {resendStatus && <p className="form-status">{resendStatus}</p>}
        </div>
      ) : !isAdmin && (!hasActiveSubscription || subscriptionExpired) ? (
        <div className="verify-panel">
          <Lock size={26} />
          <h2>{hadPriorSubscription ? t('dashboard.expiredTitle', 'Subscription ended') : t('dashboard.pendingTitle')}</h2>
          <p>{hadPriorSubscription ? t('dashboard.expiredBody', 'Your coaching period has ended. Pick a package below to renew — your details are saved, just upload the new receipt.') : t('dashboard.pendingBody')}</p>
          {myReservations.length > 0 && myReservations[0].status === 'pending' ? (
            <p className="admin-hint">{t('dashboard.paymentUnderReview', 'Your payment was received and is under review. Your dashboard unlocks as soon as the coach approves it.')}</p>
          ) : (
            <button
              className="primary-action compact"
              type="button"
              onClick={() => {
                onGo('home');
                window.setTimeout(() => document.getElementById('packages')?.scrollIntoView({ behavior: 'smooth' }), 20);
              }}
            >
              {t('dashboard.pendingCta')}
            </button>
          )}
          <button
            className="switch-button"
            type="button"
            onClick={async () => {
              setResendStatus('');
              try {
                await refreshProfile();
              } catch {
                setResendStatus(t('auth.errors.generic'));
              }
            }}
          >
            {t('dashboard.pendingRecheck', 'Check approval status')}
          </button>
          {resendStatus && <p className="form-status">{resendStatus}</p>}
        </div>
      ) : !profile?.onboardingCompleted ? (
        <OnboardingWizard
          language={language}
          profile={profile}
          t={t}
          userId={user?.uid}
          onComplete={async (updates) => {
            if (db && user) {
              await setDoc(doc(db, 'users', user.uid), updates, { merge: true });
              await refreshProfile();
            }
          }}
        />
      ) : (
      <div className="tabbed-dashboard-container">
        <nav className="dashboard-tabs-bar discrete-tabs" aria-label="Dashboard Tabs">
          {tabsConfig.map(([key, label, icon, accent]) => {
            const isActive = activeTab === key;
            return (
              <button
                key={key}
                type="button"
                className={`tab-btn ${isActive ? 'active' : ''}`}
                style={{ '--tab-accent': accent }}
                onClick={() => setActiveTab(key)}
              >
                {icon}
                <span className="tab-label">
                  {label}
                  {isActive && <span className="tab-shine" aria-hidden="true" />}
                </span>
              </button>
            );
          })}
        </nav>

        <div className="tab-content-wrapper">
          {/* OVERVIEW TAB */}
          {activeTab === 'overview' && (
            <div className="dashboard-grid">
              <section className="tool-panel wide guide-header-panel">
                <div className="panel-title">
                  <Sparkles size={20} className="text-accent" />
                  <h2>{t('dashboard.overview.welcomeTitle', 'Welcome to Your Elevate Coaching Portal')}</h2>
                </div>
                <p className="guide-body">
                  {t('dashboard.overview.welcomeBody', 'Here is your central command center for training, nutrition, progress metrics, and AI coaching. Use the tabs above to navigate your personalized plan.')}
                </p>
              </section>

              <div className="overview-summary-grid">
                <div className="summary-card">
                  <div className="summary-card-icon"><Flame size={20} /></div>
                  <div className="summary-card-content">
                    <span className="summary-label">{t('onboarding.calorieTargetLabel', 'Daily Calorie Target')}</span>
                    <strong>{profile?.targetCaloriesMin || 1800} - {profile?.targetCaloriesMax || 2200} kcal</strong>
                    <span className="summary-sub">{t('dashboard.overview.tdeeLabel', 'TDEE')}: {profile?.calculatedTdee || 2400} kcal/day</span>
                  </div>
                </div>

                <div className="summary-card">
                  <div className="summary-card-icon"><Utensils size={20} /></div>
                  <div className="summary-card-content">
                    <span className="summary-label">{t('onboarding.proteinTargetLabel', 'Protein Goal')}</span>
                    <strong>{profile?.targetProteinMin || 140} - {profile?.targetProteinMax || 180} g</strong>
                    <span className="summary-sub">{t('dashboard.overview.proteinInfo', '1.8 - 2.2g per kg bodyweight')}</span>
                  </div>
                </div>

                <div className="summary-card">
                  <div className="summary-card-icon"><Dumbbell size={20} /></div>
                  <div className="summary-card-content">
                    <span className="summary-label">{t('onboarding.workoutDays', 'Workout Frequency')}</span>
                    <strong>{profile?.boostTrialAssessment?.workoutDaysPerWeek || 4} {t('dashboard.overview.daysPerWeek', 'Days / Week')}</strong>
                    <span className="summary-sub">{t('onboarding.goal', 'Goal')}: {profile?.mainGoal || 'lose_fat'}</span>
                  </div>
                </div>

                <div className="summary-card">
                  <div className="summary-card-icon"><Shield size={20} /></div>
                  <div className="summary-card-content">
                    <span className="summary-label">{t('dashboard.overview.coachingStatus', 'Coaching Status')}</span>
                    <strong className="status-badge active">{t('dashboard.active', 'Active Client')}</strong>
                    <span className="summary-sub">{profile?.packageId ? profile.packageId.toUpperCase() : 'MOMENTUM'}</span>
                  </div>
                </div>
              </div>

              <section className="tool-panel wide quick-actions-panel">
                <div className="panel-title">
                  <Target size={20} />
                  <h2>{t('dashboard.overview.quickActionsTitle', 'Quick Navigation & Next Steps')}</h2>
                </div>
                <div className="quick-actions-grid">
                  <button type="button" className="action-tile" onClick={() => setActiveTab('tracking')}>
                    <Calendar size={24} />
                    <strong>{t('dashboard.overview.logToday', "Log Today")}</strong>
                    <p>{t('dashboard.overview.logTodayDesc', 'Track water, actual intake, and adherence.')}</p>
                  </button>
                  <button type="button" className="action-tile" onClick={() => setActiveTab('nutrition')}>
                    <Apple size={24} />
                    <strong>{t('dashboard.overview.viewPlan', 'View My Plan')}</strong>
                    <p>{t('dashboard.overview.viewPlanDesc', 'Check your assigned nutrition and macros.')}</p>
                  </button>
                  <button type="button" className="action-tile" onClick={() => setActiveTab('training')}>
                    <Dumbbell size={24} />
                    <strong>{t('dashboard.overview.watchVideos', 'Watch Workouts')}</strong>
                    <p>{t('dashboard.overview.watchVideosDesc', 'Access video execution library.')}</p>
                  </button>
                  <button type="button" className="action-tile" onClick={() => setActiveTab('progress')}>
                    <BarChart3 size={24} />
                    <strong>{t('dashboard.overview.checkProgress', 'Check Progress')}</strong>
                    <p>{t('dashboard.overview.checkProgressDesc', 'See trends from your daily tracking.')}</p>
                  </button>
                </div>
              </section>
            </div>
          )}

          {/* NUTRITION & MEAL PLAN TAB */}
          {activeTab === 'nutrition' && (
            <div className="dashboard-grid">
              <section className="tool-panel wide explanatory-card">
                <div className="panel-title">
                  <Info size={20} className="text-accent" />
                  <h2>{t('dashboard.nutrition.guideTitle', 'My Plan')}</h2>
                </div>
                <div className="guide-box">
                  <p><strong>{t('dashboard.nutrition.planStepTitle', 'Coach plan')}</strong> {t('dashboard.nutrition.planStepBody', 'Your assigned nutrition plan reference lives here.')}</p>
                  <p><strong>{t('dashboard.nutrition.todayStepTitle', 'Daily action')}</strong> {t('dashboard.nutrition.todayStepBody', 'Use Daily Loops to check off what you actually ate and drank — targets, consumed, and remaining live there.')}{' '}<button className="quiet-link" type="button" onClick={() => setActiveTab('tracking')}>{t('dashboard.overview.logToday', 'Log Today')}</button></p>
                  <p><strong>{t('dashboard.nutrition.progressStepTitle', 'Progress')}</strong> {t('dashboard.nutrition.progressStepBody', 'Your logs become trends in Progress automatically.')}</p>
                </div>
              </section>

              <section className="tool-panel wide">
                <div className="panel-title">
                  <Apple size={20} />
                  <h2>{t('dashboard.nutrition.assignedPlanTitle', 'Coach-assigned meal plan')}</h2>
                </div>
                {loadingPlan ? (
                  <p className="admin-hint">{t('dashboard.loading', 'Loading plan...')}</p>
                ) : assignedMeals.length > 0 || assignedPlan ? (
                  <div className="assigned-plan-display">
                    {assignedMeals.length > 0 && (
                      <AssignedPlanMeals meals={assignedMeals} t={t} />
                    )}
                    {assignedPlan && (
                      <pre className="markdown-plan-text">{assignedPlan}</pre>
                    )}
                  </div>
                ) : (
                  <div className="empty-state-box">
                    <Apple size={32} />
                    <p>{t('dashboard.nutrition.noPlanAssigned', 'No active meal plan assigned yet. Coach Malek will publish your custom plan shortly!')}</p>
                  </div>
                )}
              </section>

              <section className="tool-panel wide">
                <div className="panel-title flex-between">
                  <div className="flex-title">
                    <Send size={20} />
                    <h2>{t('dashboard.nutrition.proposeTitle', 'Request a plan change')}</h2>
                  </div>
                  <button className="switch-button" type="button" onClick={() => setActiveTab('tracking')}>
                    <Calendar size={16} />
                    {t('dashboard.overview.logToday', 'Log Today')}
                  </button>
                </div>
                <form onSubmit={handleSubmitProposedPlan} className="proposal-form">
                  <p className="admin-hint">{t('dashboard.nutrition.proposeHint', 'Ask for swaps, schedule changes, or foods you need replaced. Coach Malek reviews this before changing your active plan.')}</p>
                  <textarea
                    rows={4}
                    value={proposedText}
                    onChange={(e) => setProposedText(e.target.value)}
                    placeholder={t('dashboard.nutrition.proposePlaceholder', 'e.g. Swap 150g Chicken Breast for 180g White Fish in Meal 2...')}
                    required
                  />
                  <div className="wizard-actions">
                    <span />
                    <button className="primary-action compact" type="submit" disabled={submittingProposed}>
                      <Send size={16} />
                      {submittingProposed ? t('admin.uploading', 'Submitting...') : t('dashboard.nutrition.submitProposal', 'Send Request')}
                    </button>
                  </div>
                  {proposedStatus && <p className="form-status" style={{ marginTop: '0.75rem' }}>{proposedStatus}</p>}
                </form>
              </section>
            </div>
          )}

          {/* AI NUTRITION COACH TAB */}
          {activeTab === 'ai' && (
            <div className="dashboard-grid">
              <section className="tool-panel wide explanatory-card">
                <div className="panel-title">
                  <Bot size={20} className="text-accent" />
                  <h2>{t('dashboard.ai.guideTitle', 'AI Nutrition & Food Assistant')}</h2>
                </div>
                <div className="guide-box">
                  <p><strong>{t('dashboard.ai.whatIsThisTitle', 'What is this?')}</strong> {t('dashboard.ai.whatIsThisBody', "Your 24/7 AI Nutrition Assistant, directly synced with your active meal plan and today's food log.")}</p>
                  <p><strong>{t('dashboard.ai.whyUsefulTitle', 'Why is it useful?')}</strong> {t('dashboard.ai.whyUsefulBody', 'Get immediate answers when dining out, replacing ingredients, or calculating macros without waiting for manual replies.')}</p>
                </div>
              </section>

              <section className="tool-panel wide ai-chat-panel">
                <div className="panel-title flex-between">
                  <div className="flex-title">
                    <Sparkles size={20} />
                    <h2>{t('dashboard.ai.chatTitle', "Chat with Coach Malek's AI Assistant")}</h2>
                  </div>
                  <span className="quota-badge">
                    {t('dashboard.ai.quotaLabel', 'Daily Quota')}: {aiUsage.remaining} / {aiUsage.dailyLimit} {t('dashboard.ai.left', 'left')}
                  </span>
                </div>

                <div className="result-slot-actions">
                  {aiChats.length > 0 && (
                    <label className="admin-hint">
                      {t('dashboard.ai.conversationLabel', 'Conversation')}
                      <select
                        value={activeChatId || ''}
                        onChange={(event) => {
                          const nextId = event.target.value || null;
                          setActiveChatId(nextId);
                          try {
                            if (aiChatStorageKey && nextId) window.localStorage.setItem(aiChatStorageKey, nextId);
                            if (aiChatStorageKey && !nextId) window.localStorage.removeItem(aiChatStorageKey);
                          } catch {
                            // Non-fatal: conversation selection simply resets next session.
                          }
                        }}
                      >
                        {!activeChatId && <option value="">{t('dashboard.ai.newChatOption', 'New chat')}</option>}
                        {aiChats.map((chat) => (
                          <option key={chat.id} value={chat.id}>
                            {(chat.title || t('dashboard.ai.untitledChat', 'Chat')).slice(0, 40)}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}
                  <button className="switch-button" type="button" onClick={startNewAiChat}>
                    <Plus size={16} />
                    {t('dashboard.ai.newChat', 'New Chat')}
                  </button>
                </div>

                <div className="ai-messages-container">
                  {aiMessages.map((msg, index) => (
                    <div key={index} className={`ai-message-bubble ${msg.role}`}>
                      <div className="msg-avatar">
                        {msg.role === 'assistant' ? <Bot size={18} /> : <UserRound size={18} />}
                      </div>
                      <div className="msg-content">
                        <p>{msg.text}</p>
                      </div>
                    </div>
                  ))}
                  {aiLoading && (
                    <div className="ai-message-bubble assistant loading">
                      <div className="msg-avatar"><Bot size={18} /></div>
                      <div className="msg-content"><p className="pulse">{t('dashboard.ai.thinking', 'AI Coach is calculating response...')}</p></div>
                    </div>
                  )}
                </div>

                <form onSubmit={handleSendAiPrompt} className="ai-input-bar">
                  <input
                    type="text"
                    value={aiPrompt}
                    onChange={(e) => setAiPrompt(e.target.value)}
                    placeholder={t('dashboard.ai.inputPlaceholder', 'e.g. I run out of rice today, what can I substitute for 150g cooked rice?')}
                    disabled={aiLoading || aiUsage.remaining <= 0}
                  />
                  <button className="primary-action compact" type="submit" disabled={aiLoading || !aiPrompt.trim() || aiUsage.remaining <= 0}>
                    <Send size={16} />
                  </button>
                </form>
              </section>
            </div>
          )}

          {/* DAILY TRACKING TAB — Daily Loops: the single daily nutrition/tracking experience */}
          {activeTab === 'tracking' && (
            <DailyTrackerComponent assignedMeals={assignedMeals} db={db} profile={profile} t={t} user={user} />
          )}

          {/* PROGRESS & METRICS TAB */}
          {activeTab === 'progress' && (
            <div className="dashboard-grid">
              <section className="tool-panel wide explanatory-card">
                <div className="panel-title">
                  <BarChart3 size={20} className="text-accent" />
                  <h2>{t('dashboard.progress.guideTitle', 'Body Metrics & Progress Analytics')}</h2>
                </div>
                <div className="guide-box">
                  <p><strong>{t('dashboard.progress.whatIsThisTitle', 'What is this?')}</strong> {t('dashboard.progress.whatIsThisBody', 'Interactive charts and body measurement histories monitored by Coach Malek.')}</p>
                  <p><strong>{t('dashboard.progress.whyUsefulTitle', 'Why is it useful?')}</strong> {t('dashboard.progress.whyUsefulBody', 'Visualizing trend lines confirms weight loss trajectory and body composition improvements over time.')}</p>
                </div>
              </section>

              {/* 14-Day Rolling Average Basis Weight Card */}
              <section className="tool-panel wide">
                <div className="panel-title">
                  <Activity size={20} />
                  <h2>{t('dashboard.progress.analyticsSummary', 'Progress summary')}</h2>
                </div>
                <ProgressSummaryCards
                  language={language}
                  rollingBasisWeight={rollingBasisWeight}
                  summary={progressSummary}
                  t={t}
                />
                <div className="overview-summary-grid">
                  <div className="summary-card">
                    <div className="summary-card-icon"><Target size={20} /></div>
                    <div className="summary-card-content">
                      <span className="summary-label">14-Day Rolling Average</span>
                      <strong>{rollingBasisWeight ? `${rollingBasisWeight.toFixed(1)} kg` : 'Need more morning weigh-ins'}</strong>
                      <span className="summary-sub">Averages last 14 days to smooth out water weight fluctuations</span>
                    </div>
                  </div>
                  <div className="summary-card">
                    <div className="summary-card-icon"><Flame size={20} /></div>
                    <div className="summary-card-content">
                      <span className="summary-label">Target Recalculation Status</span>
                      <strong className={`status-badge ${isTargetStale ? 'inactive' : 'active'}`}>
                        {isTargetStale ? 'Target Adjustment Recommended' : 'Current Target Active'}
                      </strong>
                      <span className="summary-sub">
                        {isTargetStale && currentTargets
                          ? `Suggested Target: ${currentTargets.klo} - ${currentTargets.khi} kcal (${currentTargets.plo} - ${currentTargets.phi}g Protein)`
                          : 'Target is aligned with current 14-day basis weight'}
                      </span>
                    </div>
                  </div>
                </div>
              </section>

              <section className="tool-panel wide">
                <div className="panel-title">
                  <BarChart3 size={20} />
                  <h2>{t('dashboard.progress.dailyAnalyticsTitle', 'Daily tracker analytics')}</h2>
                </div>
                {loadingProgress ? (
                  <p className="admin-hint">{t('dashboard.loading', 'Loading charts...')}</p>
                ) : dailyAnalyticsChart.metrics.length ? (
                  <ProgressChart chart={dailyAnalyticsChart} label={dailyAnalyticsChart.title} language={language} t={t} />
                ) : (
                  <div className="empty-state-box">
                    <BarChart3 size={32} />
                    <p>{t('dashboard.progress.noDailyDataYet', 'No daily tracker data yet. Log meals, water, weight, or activity to build your analytics.')}</p>
                  </div>
                )}
              </section>

              {coachAuthoredChart && (
                <section className="tool-panel wide">
                  <div className="panel-title">
                    <Target size={20} />
                    <h2>{t('dashboard.progress.coachMetricsTitle', 'Coach-authored metrics')}</h2>
                  </div>
                  <ProgressChart chart={coachAuthoredChart} label={coachAuthoredChart.title || t('dashboard.progressChart')} language={language} t={t} />
                </section>
              )}
            </div>
          )}

          {/* BEFORE & AFTER TAB */}
          {activeTab === 'transformations' && (
            <div className="dashboard-grid">
              <section className="tool-panel wide explanatory-card">
                <div className="panel-title">
                  <ImageIcon size={20} className="text-accent" />
                  <h2>{t('dashboard.transformations.guideTitle', 'Personal Transformation Photos')}</h2>
                </div>
                <div className="guide-box">
                  <p><strong>{t('dashboard.transformations.whatIsThisTitle', 'What is this?')}</strong> {t('dashboard.transformations.whatIsThisBody', 'Your side-by-side visual physique progression uploaded during check-ins.')}</p>
                  <p><strong>{t('dashboard.transformations.whyUsefulTitle', 'Why is it useful?')}</strong> {t('dashboard.transformations.whyUsefulBody', 'Photos reveal muscle definition and posture correction that standard bathroom scales miss.')}</p>
                </div>
              </section>

              <section className="tool-panel wide">
                <div className="panel-title">
                  <ImageIcon size={20} />
                  <h2>{t('dashboard.transformations.myPhotosTitle', 'My Physique Progression')}</h2>
                </div>
                {loadingProgress ? (
                  <p className="admin-hint">{t('dashboard.loading', 'Loading photos...')}</p>
                ) : clientTransformation && (clientTransformation.beforeUrl || clientTransformation.afterUrl) ? (
                  <div className="personal-transformation-view">
                    <TransformationCard
                      item={{
                        id: 'my-trans',
                        caption: clientTransformation.caption || t('dashboard.transformations.myProgressCaption', 'Client Physique Progress'),
                        beforeUrl: clientTransformation.beforeUrl,
                        afterUrl: clientTransformation.afterUrl
                      }}
                      t={t}
                    />
                  </div>
                ) : (
                  <div className="empty-state-box">
                    <ImageIcon size={32} />
                    <p>{t('dashboard.transformations.noPhotosYet', 'No transformation photos uploaded yet. Progress photos will be updated during your periodic review.')}</p>
                  </div>
                )}
              </section>
            </div>
          )}

          {/* FILES SHARED BY COACH TAB */}
          {activeTab === 'files' && (
            <div className="dashboard-grid">
              <section className="tool-panel wide explanatory-card">
                <div className="panel-title">
                  <FileText size={20} className="text-accent" />
                  <h2>{t('dashboard.files.guideTitle', 'Files from your coach')}</h2>
                </div>
                <div className="guide-box">
                  <p><strong>{t('dashboard.files.whatIsThisTitle', 'What is this?')}</strong> {t('dashboard.files.whatIsThisBody', 'Images, PDFs, and videos your coach shares specifically with you.')}</p>
                </div>
              </section>

              <section className="tool-panel wide">
                <div className="panel-title">
                  <FileText size={20} />
                  <h2>{t('dashboard.files.title', 'My files')}</h2>
                </div>
                {loadingFiles ? (
                  <p className="admin-hint">{t('dashboard.loading', 'Loading...')}</p>
                ) : (
                  <ClientFilesSection files={sharedFiles} isAdmin={false} language={language} t={t} />
                )}
              </section>
            </div>
          )}

          {/* TRAINING & VIDEOS TAB */}
          {activeTab === 'training' && (
            <div className="dashboard-grid">
              <section className="tool-panel wide explanatory-card">
                <div className="panel-title">
                  <Dumbbell size={20} className="text-accent" />
                  <h2>{t('dashboard.training.guideTitle', 'Workout Video Library')}</h2>
                </div>
                <div className="guide-box">
                  <p><strong>{t('dashboard.training.whatIsThisTitle', 'What is this?')}</strong> {t('dashboard.training.whatIsThisBody', 'High-definition exercise execution tutorials and technique instruction for your package tier.')}</p>
                  <p><strong>{t('dashboard.training.whyUsefulTitle', 'Why is it useful?')}</strong> {t('dashboard.training.whyUsefulBody', 'Mastering correct form prevents injury, maximizes target muscle activation, and protects posture.')}</p>
                </div>
              </section>

              <section className="tool-panel wide">
                <div className="panel-title">
                  <Video size={20} />
                  <h2>{t('dashboard.videos')}</h2>
                </div>
                {!isAdmin && !hasActiveSubscription ? (
                  <div className="locked-state">
                    <Lock size={24} />
                    <p>{t('dashboard.locked')}</p>
                  </div>
                ) : videos.length === 0 ? (
                  <div className="empty-state-box">
                    <Video size={32} />
                    <p>{t('dashboard.training.noVideos', 'No exercise videos published for this tier yet.')}</p>
                  </div>
                ) : (
                  <div className="video-list">
                    {videos.map((video) => (
                      <VideoRow key={video.id} video={video} language={language} watermark={profile?.displayName || user?.email || ''} />
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}

          {/* PROFILE & ASSESSMENT TAB */}
          {activeTab === 'profile' && (
            <div className="dashboard-grid">
              <section className="tool-panel wide">
                <div className="panel-title">
                  <UserRound size={20} />
                  <h2>{t('onboarding.step1Title', 'Physical Profile & Goals')}</h2>
                </div>
                <div className="wizard-form-grid">
                  <p><strong>{t('onboarding.age')}:</strong> {profile?.age}</p>
                  <p><strong>{t('onboarding.gender')}:</strong> {profile?.gender === 'm' ? t('onboarding.male') : t('onboarding.female')}</p>
                  <p><strong>{t('onboarding.height')}:</strong> {profile?.height} cm</p>
                  <p><strong>{t('onboarding.weight')}:</strong> {profile?.weight} kg</p>
                  <p><strong>{t('onboarding.targetWeight')}:</strong> {profile?.targetWeight} kg</p>
                  <p><strong>{t('onboarding.goal')}:</strong> {profile?.mainGoal}</p>
                  <p><strong>TDEE:</strong> {profile?.calculatedTdee} kcal/day</p>
                  <p><strong>{t('onboarding.calorieTargetLabel')}:</strong> {profile?.targetCaloriesMin} - {profile?.targetCaloriesMax} kcal</p>
                  <p><strong>{t('onboarding.proteinTargetLabel')}:</strong> {profile?.targetProteinMin} - {profile?.targetProteinMax} g</p>
                </div>

                {Array.isArray(profile?.postureConditions) && profile.postureConditions.length > 0 && (
                  <div className="posture-summary-box" style={{ marginTop: '1.5rem' }}>
                    <strong>{t('onboarding.postureSummary', 'Selected Posture Conditions')}</strong>
                    <div className="posture-chip-list">
                      {profile.postureConditions.map((cond) => (
                        <span key={cond} className="posture-chip">{t(`onboarding.postures.${cond}`, cond)}</span>
                      ))}
                    </div>
                  </div>
                )}

                <button
                  type="button"
                  className="switch-button"
                  style={{ marginTop: '1.5rem' }}
                  onClick={async () => {
                    if (db && user) {
                      await setDoc(doc(db, 'users', user.uid), { onboardingCompleted: false }, { merge: true });
                      await refreshProfile();
                    }
                  }}
                >
                  <RotateCcw size={16} />
                  {t('onboarding.editProfile', 'Edit Profile & Re-run Assessment Wizard')}
                </button>
              </section>
            </div>
          )}
        </div>
      </div>
      )}
    </main>
  );
}

function VideoRow({ language, video, watermark }) {
  const url = useStorageUrl(video.storagePath || video.videoPath);
  const [playing, setPlaying] = useState(false);

  return (
    <article className="video-row-wrap">
      <button className="video-row" type="button" onClick={() => setPlaying((current) => !current)} disabled={!url}>
        <div className="play-token">
          <Play size={18} />
        </div>
        <div>
          <strong>{video.title}</strong>
          <span>
            {video.category} · {video.duration}
          </span>
        </div>
        {url ? (
          playing ? (
            <ArrowLeft size={18} style={{ transform: 'rotate(-90deg)' }} />
          ) : language === 'ar' ? (
            <ArrowLeft size={18} />
          ) : (
            <ArrowRight size={18} />
          )
        ) : (
          <Lock size={18} />
        )}
      </button>
      {playing && url && (
        <div className="video-player-wrap" onContextMenu={(event) => event.preventDefault()}>
          <video
            src={url}
            controls
            controlsList="nodownload noremoteplayback"
            disablePictureInPicture
            playsInline
            autoPlay
          />
          {watermark && <span className="video-watermark">{watermark}</span>}
        </div>
      )}
    </article>
  );
}

function ReservationRow({ language, reservation, t, onConfirm, onDelete, onReject }) {
  const receiptUrl = useStorageUrl(reservation.receiptPath);
  const snapshot = reservation.pricingSnapshot;
  const [customizing, setCustomizing] = useState(false);
  const [customAmount, setCustomAmount] = useState('');
  const [customNote, setCustomNote] = useState('');
  return (
    <article className="client-row reservation-row">
      <div>
        <strong>{reservation.name || t('admin.unknownClient')}</strong>
        <span>
          {reservation.packageId} · {t(`checkout.methods.${reservation.paymentMethod}`, reservation.paymentMethod)}
        </span>
        {snapshot && (
          <span className="reservation-price-snapshot">
            {snapshot.packageName || reservation.packageId} · {getPackageDurationText(snapshot.durationMonths || 1, t)} · {formatEgp(snapshot.paidPrice || 0, language)}
            {snapshot.discountPercentage != null ? ` · ${snapshot.discountPercentage}% ${t('packages.off', 'OFF')}` : ''}
          </span>
        )}
        {snapshot?.appliedOffer?.label && <span className="reservation-offer-note">{snapshot.appliedOffer.label}</span>}
        {reservation.isRenewal ? <span className="status-badge manual">{t('admin.renewalBadge', 'Renewal')}</span> : null}
        {reservation.notes && <p className="reservation-notes">{reservation.notes}</p>}
        {receiptUrl ? (
          <a href={receiptUrl} target="_blank" rel="noopener noreferrer" className="receipt-thumb-link">
            <img src={receiptUrl} alt={t('admin.receipt')} className="receipt-thumb" loading="lazy" decoding="async" />
            <span>{t('admin.viewReceipt')}</span>
          </a>
        ) : (
          <span className="no-receipt">{t('admin.noReceipt')}</span>
        )}
        {!reservation.userId && <span className="no-account-hint">{t('admin.noAccountLinked')}</span>}
      </div>
      <div className="reservation-actions">
        <span className={`subscription-pill ${reservation.status === 'confirmed' ? 'active' : reservation.status === 'rejected' ? 'rejected' : ''}`}>
          {reservation.status === 'confirmed'
            ? t('admin.confirmed')
            : reservation.status === 'rejected'
            ? t('admin.rejected')
            : t('admin.pending')}
        </span>
        {reservation.contact && (
          <a
            className="icon-button"
            href={`https://wa.me/${reservation.contact.replace(/\D/g, '')}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <MessageCircle size={16} />
          </a>
        )}
        {reservation.status !== 'confirmed' && (
          <button className="icon-button" type="button" onClick={() => { setCustomAmount(snapshot?.paidPrice ?? ''); setCustomNote(''); setCustomizing((open) => !open); }} title={t('admin.customAmountTitle', 'Set custom amount')}>
            <Pencil size={16} />
          </button>
        )}
        {reservation.status !== 'confirmed' && (
          <button type="button" onClick={() => onConfirm(reservation)} title={t('admin.confirm')}>
            <Check size={16} />
          </button>
        )}
        {reservation.status !== 'rejected' && (
          <button className="icon-button danger" type="button" onClick={() => onReject(reservation)} title={t('admin.reject')}>
            <X size={16} />
          </button>
        )}
        <button className="icon-button danger" type="button" onClick={() => onDelete(reservation)} title={t('admin.deleteReservation')}>
          <Trash2 size={16} />
        </button>
      </div>
      {customizing && reservation.status !== 'confirmed' && (
        <div className="admin-form reservation-custom">
          <label>
            {t('admin.customAmountLabel', 'Custom amount (EGP)')}
            <input type="number" min={0} value={customAmount} onChange={(event) => setCustomAmount(event.target.value)} placeholder={snapshot?.paidPrice != null ? String(snapshot.paidPrice) : ''} />
          </label>
          <label>
            {t('admin.customNoteLabel', 'Note (optional)')}
            <input value={customNote} onChange={(event) => setCustomNote(event.target.value)} placeholder={t('admin.customNotePlaceholder', 'e.g. Renewal offer')} />
          </label>
          <p className="admin-hint">{t('admin.customAmountHint', 'Leave empty to confirm with the package price.')}</p>
          <div className="result-slot-actions">
            <button className="primary-action compact" type="button" onClick={() => { onConfirm(reservation, { customAmount, customNote }); setCustomizing(false); }}>
              {t('admin.confirmCustom', 'Confirm with this amount')}
            </button>
            <button className="text-button" type="button" onClick={() => setCustomizing(false)}>
              {t('admin.cancel', 'Cancel')}
            </button>
          </div>
        </div>
      )}
    </article>
  );
}

function ProgressChart({ chart, label, language = 'en', metrics, points, t }) {
  const normalized = normalizeProgressChart(chart || { title: label, metrics, points }, t);
  const visibleMetrics = normalized.metrics;
  if (visibleMetrics.length === 0) {
    return <p className="nutrition-copy">{t ? t('dashboard.noChartData') : ''}</p>;
  }
  const latestRows = visibleMetrics
    .map((metric) => {
      const latest = metric.points[metric.points.length - 1];
      const first = metric.points[0];
      return latest ? { metric, latest, first } : null;
    })
    .filter(Boolean);

  return (
    <div className="progress-suite">
      <div className="progress-suite-head">
        <div>
          <p className="progress-chart-title">{normalized.title || t('dashboard.myChart')}</p>
          <p className="progress-chart-subtitle">{t('dashboard.chartOverview', 'Coaching metrics overview')}</p>
        </div>
        <span className="metric-count">{visibleMetrics.length} {t('dashboard.chartMetrics', 'metrics')}</span>
      </div>
      <div className="metric-summary-grid">
        {latestRows.map(({ metric, latest, first }) => (
          <div className="metric-summary" key={metric.id}>
            <span style={{ '--metric-color': metric.color }}>{metric.label}</span>
            <strong>{formatMetricValue(latest.value, metric.unit, language)}</strong>
            <small>
              {latest.date || t('dashboard.chartLatest', 'Latest')} · {latest.value > first.value ? '+' : ''}
              {formatMetricValue(latest.value - first.value, metric.unit, language)}
            </small>
          </div>
        ))}
      </div>
      <div className="metric-card-grid">
        {visibleMetrics.map((metric) => (
          <ProgressMetricCard key={metric.id} language={language} metric={metric} t={t} />
        ))}
      </div>
    </div>
  );
}

function ProgressSummaryCards({ language, rollingBasisWeight, summary, t }) {
  const formatTrendCopy = (value, unit) => {
    if (value == null || Math.abs(value) < 0.05) return t('dashboard.progress.trendStable', 'Recent trend stable');
    const signed = value > 0 ? '+' : '';
    return `${t('dashboard.progress.recentTrend', 'Recent trend')}: ${signed}${formatMetricValue(value, unit, language)}`;
  };

  const startWeight = summary.startWeight != null ? formatMetricValue(summary.startWeight, 'kg', language) : '-';
  const currentWeight = summary.currentWeight != null ? formatMetricValue(summary.currentWeight, 'kg', language) : '-';
  const targetWeight = summary.targetWeight != null ? formatMetricValue(summary.targetWeight, 'kg', language) : '-';
  const weightProgress = formatPercent(summary.weightProgress, language);
  const calories = summary.averageCalories != null ? formatMetricValue(summary.averageCalories, 'kcal', language) : '-';
  const proteinAdherence = formatPercent(summary.proteinAdherence, language);
  const waterCompletion = formatPercent(summary.waterCompletion, language);
  const steps = summary.averageSteps != null ? formatMetricValue(summary.averageSteps, t('dashboard.stepsUnit', 'steps'), language) : '-';
  const workoutConsistency = formatPercent(summary.workoutConsistency, language);
  const sleep = summary.averageSleep != null ? formatMetricValue(summary.averageSleep, 'h', language) : '-';
  const cardio = summary.averageCardio != null ? formatMetricValue(summary.averageCardio, 'min', language) : '-';

  const cards = [
    {
      icon: <Target size={20} />,
      label: t('dashboard.progress.weightJourney', 'Weight journey'),
      value: currentWeight,
      sub: `${t('dashboard.chartStart', 'Start')}: ${startWeight} · ${t('dashboard.chartGoal', 'Goal')}: ${targetWeight}`
    },
    {
      icon: <BarChart3 size={20} />,
      label: t('dashboard.progress.weightProgress', 'Weight progress'),
      value: weightProgress,
      sub: rollingBasisWeight
        ? `${t('dashboard.progress.rollingBasis', '14-day average')}: ${formatMetricValue(rollingBasisWeight, 'kg', language)}`
        : t('dashboard.progress.needWeightData', 'Need more morning weigh-ins')
    },
    {
      icon: <Flame size={20} />,
      label: t('dashboard.progress.avgCalories', 'Average calories'),
      value: calories,
      sub: formatTrendCopy(summary.trends?.calories, 'kcal')
    },
    {
      icon: <Utensils size={20} />,
      label: t('dashboard.progress.proteinAdherence', 'Protein adherence'),
      value: proteinAdherence,
      sub: t('dashboard.progress.daysAtTarget', 'Days at or above target')
    },
    {
      icon: <Droplets size={20} />,
      label: t('dashboard.progress.waterCompletion', 'Water completion'),
      value: waterCompletion,
      sub: t('dashboard.progress.daysAtWaterGoal', 'Days at water goal')
    },
    {
      icon: <Activity size={20} />,
      label: t('dashboard.progress.avgSteps', 'Average steps'),
      value: steps,
      sub: formatTrendCopy(summary.trends?.steps, t('dashboard.stepsUnit', 'steps'))
    },
    {
      icon: <Dumbbell size={20} />,
      label: t('dashboard.progress.workoutConsistency', 'Workout consistency'),
      value: workoutConsistency,
      sub: t('dashboard.progress.loggedWorkoutDays', 'Completed logged workout days')
    },
    {
      icon: <Moon size={20} />,
      label: t('dashboard.progress.avgSleep', 'Average sleep'),
      value: sleep,
      sub: `${formatTrendCopy(summary.trends?.sleep, 'h')} · ${t('dashboard.progress.avgCardio', 'Average cardio')}: ${cardio}`
    }
  ];

  return (
    <>
      <div className="progress-freshness">
        <span>{summary.loggedDays} {t('dashboard.progress.loggedDays', 'logged days')}</span>
        <span>{summary.latestDate ? `${t('dashboard.chartLatest', 'Latest')}: ${summary.latestDate}` : t('dashboard.progress.noRecentLogs', 'No recent logs')}</span>
      </div>
      <div className="overview-summary-grid progress-summary-grid">
        {cards.map((card) => (
          <div className="summary-card" key={card.label}>
            <div className="summary-card-icon">{card.icon}</div>
            <div className="summary-card-content">
              <span className="summary-label">{card.label}</span>
              <strong>{card.value}</strong>
              <span className="summary-sub">{card.sub}</span>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function ProgressMetricCard({ language, metric, t }) {
  const chartId = useId().replace(/:/g, '');
  const validPoints = metric.points;
  const projection = getMetricProjection(metric);
  const values = [
    ...validPoints.map((point) => point.value),
    ...(metric.goal !== '' ? [metric.goal] : [])
  ];
  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const actualMaxX = projection.state === 'estimate' ? 72 : 100;
  const stepX = validPoints.length > 1 ? actualMaxX / (validPoints.length - 1) : 0;
  const valueToY = (value) => 88 - ((value - min) / range) * 76;
  const coords = validPoints.map((point, i) => {
    const x = validPoints.length > 1 ? i * stepX : 50;
    const y = valueToY(point.value);
    return { x, y };
  });
  const projectedStart = coords[coords.length - 1];
  const projectedEnd = projection.state === 'estimate' ? { x: 100, y: valueToY(metric.goal) } : null;
  const polyline = coords.map((c) => `${c.x},${c.y}`).join(' ');
  const projectionLine = projectedEnd && projectedStart ? `${projectedStart.x},${projectedStart.y} ${projectedEnd.x},${projectedEnd.y}` : '';
  const areaPath =
    coords.length > 1
      ? `M ${coords[0].x} ${coords[0].y} L ${coords.slice(1).map((c) => `${c.x} ${c.y}`).join(' L ')} L ${coords[coords.length - 1].x} 96 L ${coords[0].x} 96 Z`
      : '';
  const start = validPoints[0].value;
  const latest = validPoints[validPoints.length - 1].value;
  const change = latest - start;
  const reachedGoal = projection.state === 'reached';
  const positiveDirection =
    metric.direction === 'neutral' ? change === 0 : metric.direction === 'down' ? change <= 0 : change >= 0;
  const changeClass = positiveDirection ? 'positive' : 'negative';
  const goalY = metric.goal !== '' ? valueToY(metric.goal) : null;

  return (
    <div className="progress-chart" style={{ '--metric-color': metric.color }}>
      <div className="progress-chart-head">
        <div>
          <p className="progress-chart-title">{metric.label}</p>
          <p className="progress-chart-subtitle">
            {validPoints.length} {t ? t('dashboard.chartPoints', 'points') : 'points'}
            {metric.unit ? ` · ${metric.unit}` : ''}
          </p>
        </div>
        <div className={`progress-change ${changeClass}`}>
          {change > 0 ? '+' : ''}
          {formatMetricValue(change, metric.unit, language)}
        </div>
      </div>
      <div className="progress-chart-stats">
        <div className="progress-stat">
          <span>{t ? t('dashboard.chartStart', 'Start') : 'Start'}</span>
          <strong>{formatMetricValue(start, metric.unit, language)}</strong>
        </div>
        <div className="progress-stat">
          <span>{t ? t('dashboard.chartLatest', 'Latest') : 'Latest'}</span>
          <strong>{formatMetricValue(latest, metric.unit, language)}</strong>
        </div>
        <div className="progress-stat">
          <span>{t ? t('dashboard.chartGoal', 'Goal') : 'Goal'}</span>
          <strong>{metric.goal === '' ? t('dashboard.noGoal', 'Open') : formatMetricValue(metric.goal, metric.unit, language)}</strong>
        </div>
      </div>
      {metric.goal !== '' && (
        <div className={`goal-pill ${reachedGoal ? 'hit' : ''}`}>
          {reachedGoal ? t('dashboard.goalReached', 'Goal reached') : t('dashboard.goalInProgress', 'Goal in progress')}
        </div>
      )}
      <div className={`projection-card ${projection.state}`}>
        <span>{t('dashboard.projectionLabel', 'Target projection')}</span>
        <p>{getProjectionCopy(projection, metric, language, t)}</p>
      </div>
      <div className="chart-legend" aria-hidden="true">
        <span><i className="legend-line actual" />{t('dashboard.legendActual', 'Actual')}</span>
        {projection.state === 'estimate' && <span><i className="legend-line projected" />{t('dashboard.legendProjected', 'Projected')}</span>}
        {metric.goal !== '' && <span><i className="legend-line target" />{t('dashboard.legendTarget', 'Target')}</span>}
      </div>
      <div className="progress-chart-visual" aria-hidden="true">
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="progress-chart-svg">
          <defs>
            <linearGradient id={`chartArea-${chartId}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" stopColor="var(--metric-color)" stopOpacity="0.24" />
              <stop offset="100%" stopColor="var(--metric-color)" stopOpacity="0.03" />
            </linearGradient>
          </defs>
          {[12, 31, 50, 69, 88].map((y) => (
            <line key={y} x1="0" x2="100" y1={y} y2={y} className="chart-grid-line" vectorEffect="non-scaling-stroke" />
          ))}
          {goalY != null && goalY >= 0 && goalY <= 100 && (
            <line x1="0" x2="100" y1={goalY} y2={goalY} className="chart-goal-line" vectorEffect="non-scaling-stroke" />
          )}
          {areaPath && <path d={areaPath} fill={`url(#chartArea-${chartId})`} />}
          <polyline points={polyline} fill="none" className="progress-chart-line" vectorEffect="non-scaling-stroke" />
          {projectionLine && <polyline points={projectionLine} fill="none" className="projected-chart-line" vectorEffect="non-scaling-stroke" />}
          {projectedEnd && <circle cx={projectedEnd.x} cy={projectedEnd.y} r="2.8" className="projected-chart-dot" vectorEffect="non-scaling-stroke" />}
          {coords.map((c, i) => (
            <circle key={i} cx={c.x} cy={c.y} r="2.4" className="progress-chart-dot" vectorEffect="non-scaling-stroke" />
          ))}
        </svg>
      </div>
      <div className="progress-chart-table-wrap">
        <table className="progress-chart-table">
          <thead>
            <tr>
              <th>{t ? t('admin.chartDate', 'Date') : 'Date'}</th>
              <th>{t ? t('admin.chartValue', 'Value') : 'Value'}</th>
              <th>{t ? t('admin.chartNote', 'Note') : 'Note'}</th>
            </tr>
          </thead>
          <tbody>
            {validPoints.map((point, i) => (
              <tr key={`${point.date || 'point'}-${i}`}>
                <td>{point.date || `${t ? t('dashboard.chartPoint', 'Point') : 'Point'} ${i + 1}`}</td>
                <td>{formatMetricValue(point.value, metric.unit, language)}</td>
                <td>{point.note || '-'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function FaceCoverRing({ svgRef }) {
  const arcId = useId();
  return (
    <svg
      ref={svgRef}
      className="facecover-ring-svg"
      xmlns="http://www.w3.org/2000/svg"
      width="200"
      height="200"
      viewBox="0 0 200 200"
      role="img"
      aria-hidden="true"
    >
      <circle cx="100" cy="100" r="94" fill="none" stroke="#c9a227" strokeWidth="6" />
      <circle cx="100" cy="100" r="82" fill="none" stroke="#c9a227" strokeWidth="1.5" opacity="0.8" />
      <defs>
        <path id={arcId} d="M100,100 m-68,0 a68,68 0 1,1 136,0 a68,68 0 1,1 -136,0" fill="none" />
      </defs>
      <text fontFamily="Georgia, 'Times New Roman', serif" fontWeight="bold" fontSize="13" letterSpacing="2" fill="#c9a227">
        <textPath href={`#${arcId}`}>ELEVATE • WITH MALEK • ELEVATE • WITH MALEK •</textPath>
      </text>
    </svg>
  );
}

function loadSvgImage(svgText) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' }));
    const img = new Image();
    img.onload = () => resolve({ img, url });
    img.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('badge'));
    };
    img.src = url;
  });
}

function FaceCoverTool({ onApply, t }) {
  const [photoUrl, setPhotoUrl] = useState(null);
  const [pos, setPos] = useState({ x: 0.5, y: 0.3 });
  const [size, setSize] = useState(0.34);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState('');
  const frameRef = useRef(null);
  const markRef = useRef(null);
  const logoWrapRef = useRef(null);
  const imgRef = useRef(null);
  const draggingRef = useRef(false);
  const fileInputRef = useRef(null);

  useEffect(() => () => {
    if (photoUrl) URL.revokeObjectURL(photoUrl);
  }, [photoUrl]);

  function handleFile(file) {
    if (!file) return;
    if (photoUrl) URL.revokeObjectURL(photoUrl);
    const url = URL.createObjectURL(file);
    const loader = new Image();
    loader.onload = () => {
      imgRef.current = loader;
      setPhotoUrl(url);
      setPos({ x: 0.5, y: 0.3 });
      setStatus('');
    };
    loader.src = url;
  }

  function posFromEvent(event) {
    const rect = frameRef.current?.getBoundingClientRect();
    if (!rect) return null;
    const x = Math.min(0.98, Math.max(0.02, (event.clientX - rect.left) / rect.width));
    const y = Math.min(0.98, Math.max(0.02, (event.clientY - rect.top) / rect.height));
    return { x, y };
  }

  function bake(slot) {
    const img = imgRef.current;
    if (!img || busy) {
      setStatus(t('admin.faceCover.needPhoto', 'Load a photo first.'));
      return;
    }
    setBusy(true);
    setStatus(t('admin.faceCover.working', 'Processing…'));
    const fail = (err) => {
      setBusy(false);
      setStatus(`${t('admin.saveFailed', 'Save failed.')} ${err?.message || ''}`.trim());
    };
    let badgeSvg;
    let logoSvg;
    try {
      if (!markRef.current) throw new Error('badge');
      badgeSvg = new XMLSerializer().serializeToString(markRef.current);
      const logoNode = logoWrapRef.current?.querySelector('svg')?.cloneNode(true);
      if (!logoNode) throw new Error('logo');
      logoNode.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
      logoNode.setAttribute('width', '394');
      logoNode.setAttribute('height', '320');
      logoSvg = new XMLSerializer().serializeToString(logoNode);
    } catch (err) {
      fail(err);
      return;
    }
    Promise.all([loadSvgImage(badgeSvg), loadSvgImage(logoSvg)])
      .then(([badge, logo]) => {
        try {
          const MAX = 1600;
          const scale = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
          const W = Math.round(img.naturalWidth * scale);
          const H = Math.round(img.naturalHeight * scale);
          const canvas = document.createElement('canvas');
          canvas.width = W;
          canvas.height = H;
          const ctx = canvas.getContext('2d');
          ctx.drawImage(img, 0, 0, W, H);
          const cx = pos.x * W;
          const cy = pos.y * H;
          // Solid brand-teal disc: fully opaque, hides the face completely.
          const d = size * W;
          const r = d / 2;
          ctx.save();
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.fillStyle = '#123c3a';
          ctx.fill();
          ctx.restore();
          // Brand ring + real logo on top.
          ctx.drawImage(badge.img, cx - r, cy - r, d, d);
          const lw = d * 0.52;
          const lh = (lw * 320) / 394;
          ctx.drawImage(logo.img, cx - lw / 2, cy - lh / 2, lw, lh);
          canvas.toBlob(
            (blob) => {
              URL.revokeObjectURL(badge.url);
              URL.revokeObjectURL(logo.url);
              setBusy(false);
              if (!blob) {
                setStatus(t('admin.saveFailed', 'Save failed.'));
                return;
              }
              onApply(slot, new File([blob], `elevate-facecover-${Date.now()}.jpg`, { type: 'image/jpeg' }));
              setStatus(t('admin.faceCover.applied', 'Cover applied — press Save on this result slot.'));
            },
            'image/jpeg',
            0.9
          );
        } catch (err) {
          URL.revokeObjectURL(badge.url);
          URL.revokeObjectURL(logo.url);
          fail(err);
        }
      })
      .catch(fail);
  }

  return (
    <div className="facecover-tool">
      <p className="admin-hint">{t('admin.faceCover.hint')}</p>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="visually-hidden"
        onChange={(event) => handleFile(event.target.files?.[0] || null)}
      />
      {!photoUrl ? (
        <button className="switch-button" type="button" onClick={() => fileInputRef.current?.click()}>
          <Upload size={16} />
          {t('admin.faceCover.upload', 'Load a photo')}
        </button>
      ) : (
        <>
          <div
            ref={frameRef}
            className="facecover-frame"
            onPointerDown={(event) => {
              draggingRef.current = true;
              event.currentTarget.setPointerCapture?.(event.pointerId);
              const next = posFromEvent(event);
              if (next) setPos(next);
            }}
            onPointerMove={(event) => {
              if (!draggingRef.current) return;
              const next = posFromEvent(event);
              if (next) setPos(next);
            }}
            onPointerUp={() => {
              draggingRef.current = false;
            }}
            onPointerCancel={() => {
              draggingRef.current = false;
            }}
          >
            <img src={photoUrl} alt="" draggable={false} />
            <div
              className="facecover-mark"
              style={{ left: `${pos.x * 100}%`, top: `${pos.y * 100}%`, width: `${size * 100}%` }}
            >
              <div className="facecover-disc" />
              <FaceCoverRing svgRef={markRef} />
              <div className="facecover-logo">
                <EmMark />
              </div>
            </div>
          </div>
          <div ref={logoWrapRef} style={{ display: 'none' }} aria-hidden="true">
            <EmMark />
          </div>
          <p className="admin-hint">{t('admin.faceCover.dragHint', 'Drag the badge onto the face. It fully covers it.')}</p>
          <label className="facecover-size">
            {t('admin.faceCover.size', 'Badge size')}
            <input
              type="range"
              min="0.15"
              max="0.6"
              step="0.01"
              value={size}
              onChange={(event) => setSize(Number(event.target.value))}
            />
          </label>
          <div className="facecover-row">
            <button className="switch-button" type="button" disabled={busy} onClick={() => bake('before')}>
              {t('admin.faceCover.useBefore', 'Use as before photo')}
            </button>
            <button className="switch-button" type="button" disabled={busy} onClick={() => bake('after')}>
              {t('admin.faceCover.useAfter', 'Use as after photo')}
            </button>
            <button
              className="icon-button"
              type="button"
              title={t('admin.faceCover.changePhoto', 'Change photo')}
              onClick={() => fileInputRef.current?.click()}
            >
              <RotateCcw size={16} />
            </button>
          </div>
          {status ? <p className="admin-hint">{status}</p> : null}
        </>
      )}
    </div>
  );
}

function TrendBadge({ current, previous, t }) {
  const label = t('admin.overview.vsPrior30d', 'vs prior 30 days');
  if (!previous) {
    if (!current) return null;
    return (
      <span className="trend-badge trend-up" title={label}>
        <TrendingUp size={14} />+{current} {t('admin.overview.trendNew', 'new')}
      </span>
    );
  }
  const pct = Math.round(((current - previous) / previous) * 100);
  if (pct === 0) {
    return (
      <span className="trend-badge trend-flat" title={label}>
        <Minus size={14} />
        0%
      </span>
    );
  }
  const up = pct > 0;
  return (
    <span className={`trend-badge ${up ? 'trend-up' : 'trend-down'}`} title={label}>
      {up ? <TrendingUp size={14} /> : <TrendingDown size={14} />}
      {up ? '+' : ''}
      {pct}%
    </span>
  );
}

function ResultSlotEditor({ form, index, live, onChange, onClear, onSave, t, uploading }) {
  const beforeUrl = useStorageUrl(live?.beforePath || live?.beforeUrl);
  const afterUrl = useStorageUrl(live?.afterPath || live?.afterUrl);

  return (
    <div className="result-slot">
      <p className="result-slot-title">
        {t('admin.resultSlot')} {index + 1}
      </p>
      <div className="result-slot-previews">
        <div className="result-slot-preview">
          {beforeUrl ? <img src={beforeUrl} alt={t('gallery.before')} loading="lazy" decoding="async" /> : <span>{t('gallery.before')}</span>}
        </div>
        <div className="result-slot-preview">
          {afterUrl ? <img src={afterUrl} alt={t('gallery.after')} loading="lazy" decoding="async" /> : <span>{t('gallery.after')}</span>}
        </div>
      </div>
      <label>
        {t('admin.before')}
        <input type="file" accept="image/*" onChange={(event) => onChange({ before: event.target.files?.[0] || null })} />
      </label>
      <label>
        {t('admin.after')}
        <input type="file" accept="image/*" onChange={(event) => onChange({ after: event.target.files?.[0] || null })} />
      </label>
      <label>
        {t('admin.caption')}
        <textarea
          placeholder={t('admin.captionPlaceholder')}
          value={form.caption}
          onChange={(event) => onChange({ caption: event.target.value })}
        />
      </label>
      <details className="facecover-details">
        <summary>
          <ScanFace size={16} />
          {t('admin.faceCover.title', 'Elevate face cover')}
        </summary>
        <FaceCoverTool t={t} onApply={(slot, file) => onChange({ [slot]: file })} />
      </details>
      <div className="result-slot-actions">
        <button className="primary-action compact" type="button" onClick={onSave} disabled={uploading}>
          <Upload size={18} />
          {uploading ? t('admin.uploading') : t('admin.save')}
        </button>
        <button className="icon-button danger" type="button" onClick={onClear} title={t('admin.clearSlot')}>
          <Trash2 size={16} />
        </button>
      </div>
    </div>
  );
}

function ClientSubscriptionDetailSection({ clientObj, db, language, overrides, setClients, t, user }) {
  const currentPackageId = clientObj.packageId || 'momentum';
  const [selectedNewPackage, setSelectedNewPackage] = useState(currentPackageId);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [updating, setUpdating] = useState(false);
  const [updateStatus, setUpdateStatus] = useState('');

  const purchaseSnapshot = clientObj.purchaseSnapshot || null;
  const purchasedPkgId = purchaseSnapshot?.packageId || clientObj.purchasedPackageId || currentPackageId;
  const purchasedBasePkg = packages.find((pkg) => pkg.id === purchasedPkgId) || packages[1];
  const purchasedPkgText = purchaseSnapshot?.packageName
    ? { name: purchaseSnapshot.packageName }
    : clientObj.purchasedPackageName
    ? { name: clientObj.purchasedPackageName }
    : getPackageText(t, purchasedPkgId, {}, language);
  const purchasedDurationMonths =
    purchaseSnapshot?.durationMonths || clientObj.purchasedPackageDurationMonths || purchasedBasePkg.durationMonths || 1;
  const purchasedOriginalPrice = purchaseSnapshot?.originalPrice ?? clientObj.purchasedOriginalPrice;
  const purchasedPaidPrice = purchaseSnapshot?.paidPrice ?? clientObj.paidAmount;
  const purchasedDiscount = purchaseSnapshot?.discountPercentage ?? clientObj.purchaseDiscount;
  const appliedOffer = purchaseSnapshot?.appliedOffer || clientObj.appliedOffer || null;
  const activePkgText = getPackageText(t, currentPackageId, overrides, language);
  const targetPkgText = getPackageText(t, selectedNewPackage, overrides, language);
  const subscriptionDateValue = purchaseSnapshot?.subscriptionDate || clientObj.purchasedAt || clientObj.createdAt;

  const purchasedDateStr = subscriptionDateValue?.seconds
    ? new Date(subscriptionDateValue.seconds * 1000).toLocaleDateString(language === 'ar' ? 'ar-EG' : 'en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      })
    : typeof subscriptionDateValue === 'string'
    ? new Date(`${subscriptionDateValue}T00:00:00`).toLocaleDateString(language === 'ar' ? 'ar-EG' : 'en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      })
    : null;

  async function handleApplyPackageChange() {
    if (!db || !clientObj.id || updating) return;
    setUpdating(true);
    setUpdateStatus('');
    try {
      const userRef = doc(db, 'users', clientObj.id);
      const updates = {
        packageId: selectedNewPackage,
        packageChangedAt: serverTimestamp(),
        packageChangedBy: user?.uid || 'admin',
        updatedAt: serverTimestamp()
      };

      await updateDoc(userRef, updates);
      setClients((prev) =>
        prev.map((c) => (c.id === clientObj.id ? { ...c, ...updates, packageId: selectedNewPackage } : c))
      );
      setUpdateStatus(t('admin.clientMgmt.packageChangeSuccess', 'Active package successfully changed.'));
      setShowConfirmModal(false);
    } catch (err) {
      console.error('Failed to change active package:', err);
      setUpdateStatus(`${t('admin.saveFailed')} ${err?.message || ''}`.trim());
    } finally {
      setUpdating(false);
    }
  }

  return (
    <div className="subscription-detail-wrapper" style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
      {/* 1. Historical Purchase Snapshot Panel */}
      <section className="tool-panel wide">
        <div className="panel-title">
          <CircleDollarSign size={20} />
          <h2>{t('admin.clientMgmt.historicalSnapshotTitle', '1. Historical Purchase Snapshot')}</h2>
        </div>
        <p className="admin-hint">
          {t(
            'admin.clientMgmt.historicalSnapshotHint',
            'Immutable financial and purchase history record. Never modified retroactively.'
          )}
        </p>
        <div className="overview-summary-grid">
          <div className="summary-card">
            <span className="summary-label">{t('admin.clientMgmt.purchasedPackage', 'Purchased Package')}</span>
            <strong>{purchasedPkgText.name}</strong>
            <span className="summary-sub">ID: {purchasedPkgId.toUpperCase()}</span>
          </div>
          <div className="summary-card">
            <span className="summary-label">{t('admin.clientMgmt.purchaseDuration', 'Purchased Duration')}</span>
            <strong>{getPackageDurationText(purchasedDurationMonths, t)}</strong>
            <span className="summary-sub">{t('admin.clientMgmt.immutableNotice', 'Immutable Record')}</span>
          </div>
          <div className="summary-card">
            <span className="summary-label">{t('admin.clientMgmt.originalPrice', 'Original Price')}</span>
            <strong>{purchasedOriginalPrice != null ? formatEgp(purchasedOriginalPrice, language) : t('admin.clientMgmt.notRecorded', 'N/A')}</strong>
            <span className="summary-sub">{purchasedDateStr ? `${t('admin.clientMgmt.purchaseDate', 'Date')}: ${purchasedDateStr}` : ''}</span>
          </div>
          <div className="summary-card">
            <span className="summary-label">{t('admin.clientMgmt.paidAmount', 'Amount Paid')}</span>
            <strong>{purchasedPaidPrice != null ? formatEgp(purchasedPaidPrice, language) : t('admin.clientMgmt.notRecorded', 'N/A')}</strong>
            <span className="summary-sub">{purchasedDateStr ? `${t('admin.clientMgmt.purchaseDate', 'Date')}: ${purchasedDateStr}` : ''}</span>
          </div>
          <div className="summary-card">
            <span className="summary-label">{t('admin.clientMgmt.purchaseDiscount', 'Purchase Discount')}</span>
            <strong>{purchasedDiscount != null ? `${purchasedDiscount}% ${t('packages.off', 'OFF')}` : t('admin.clientMgmt.notRecorded', 'N/A')}</strong>
            <span className="summary-sub">{t('admin.clientMgmt.immutableNotice', 'Immutable Record')}</span>
          </div>
          <div className="summary-card">
            <span className="summary-label">{t('admin.clientMgmt.appliedOffer', 'Applied Offer')}</span>
            <strong>{appliedOffer?.label || t('admin.clientMgmt.notRecorded', 'N/A')}</strong>
            <span className="summary-sub">{t('admin.clientMgmt.immutableNotice', 'Immutable Record')}</span>
          </div>
        </div>
      </section>

      {/* 2. Active Package Assignment Panel */}
      <section className="tool-panel wide">
        <div className="panel-title">
          <Shield size={20} />
          <h2>{t('admin.clientMgmt.activeAssignmentTitle', '2. Active Package Assignment')}</h2>
        </div>
        <p className="admin-hint">
          {t(
            'admin.clientMgmt.activeAssignmentHint',
            'Admin-controlled current state assignment. Determines client dashboard access, package gating, videos, and feature limits.'
          )}
        </p>
        <div className="overview-summary-grid">
          <div className="summary-card">
            <span className="summary-label">{t('admin.clientMgmt.currentActivePackage', 'Current Active Package')}</span>
            <strong>{activePkgText.name}</strong>
            <span className="summary-sub">{currentPackageId.toUpperCase()}</span>
          </div>
          <div className="summary-card">
            <span className="summary-label">{t('admin.clientMgmt.subscriptionStatus', 'Subscription Status')}</span>
            <strong className={`status-badge ${clientObj.subscriptionStatus === 'active' ? 'active' : 'inactive'}`}>
              {t(`admin.status.${clientObj.subscriptionStatus || 'pending'}`)}
            </strong>
            <span className="summary-sub">
              {clientObj.packageChangedAt?.seconds
                ? `${t('admin.clientMgmt.lastChanged', 'Changed')}: ${new Date(clientObj.packageChangedAt.seconds * 1000).toLocaleDateString()}`
                : ''}
            </span>
          </div>
        </div>

        <form
          className="admin-form"
          style={{ marginTop: '1.5rem' }}
          onSubmit={(e) => {
            e.preventDefault();
            if (selectedNewPackage === currentPackageId) return;
            setShowConfirmModal(true);
          }}
        >
          <label>
            {t('admin.clientMgmt.changeActivePackageLabel', 'Change Active Package')}
            <select
              value={selectedNewPackage}
              onChange={(e) => setSelectedNewPackage(e.target.value)}
            >
              {packages.map((pkg) => (
                <option key={pkg.id} value={pkg.id}>
                  {getPackageText(t, pkg.id, overrides, language).name} ({pkg.id.toUpperCase()})
                </option>
              ))}
            </select>
          </label>

          <button
            className="primary-action compact"
            type="submit"
            disabled={selectedNewPackage === currentPackageId}
          >
            <Shield size={18} /> {t('admin.clientMgmt.changeActivePackageBtn', 'Change Active Package')}
          </button>
          {updateStatus && <p className="form-status" style={{ marginTop: '0.75rem' }}>{updateStatus}</p>}
        </form>
      </section>

      {/* Confirmation Modal */}
      {showConfirmModal && (
        <Modal onClose={() => setShowConfirmModal(false)} labelledBy="confirm-pkg-change-title">
          <div className="modal-content" style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            <div>
              <p className="eyebrow">{t('admin.clientMgmt.confirmPackageChangeEyebrow', 'Admin Action Confirmation')}</p>
              <h2 id="confirm-pkg-change-title">{t('admin.clientMgmt.confirmPackageChangeTitle', 'Confirm Active Package Change')}</h2>
            </div>

            <div className="overview-summary-grid" style={{ gridTemplateColumns: '1fr 1fr' }}>
              <div className="summary-card">
                <span className="summary-label">{t('admin.clientMgmt.currentPackageLabel', 'Current Package')}</span>
                <strong>{activePkgText.name}</strong>
              </div>
              <div className="summary-card">
                <span className="summary-label">{t('admin.clientMgmt.newPackageLabel', 'New Active Package')}</span>
                <strong>{targetPkgText.name}</strong>
              </div>
            </div>

            <p className="admin-hint" style={{ lineHeight: 1.5, background: 'var(--surface-muted)', padding: '1rem', borderRadius: '8px' }}>
              {t(
                'admin.clientMgmt.confirmPackageChangeExplanation',
                'This changes the client CURRENT ACCESS (dashboard gating, workout videos, and entitlements) to the new package immediately. This action does NOT alter or recalculate their historical purchase/payment record.'
              )}
            </p>

            <div className="result-slot-actions" style={{ marginTop: '0.5rem', justifyContent: 'flex-end', gap: '0.75rem' }}>
              <button
                type="button"
                className="switch-button"
                onClick={() => setShowConfirmModal(false)}
                disabled={updating}
              >
                {t('checkout.close', 'Cancel')}
              </button>
              <button
                type="button"
                className="primary-action compact"
                onClick={handleApplyPackageChange}
                disabled={updating}
              >
                <Check size={18} />
                {updating ? t('admin.uploading', 'Applying...') : t('admin.clientMgmt.confirmApplyBtn', 'Confirm & Apply Change')}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}

function ClientPhotoEditor({ clients, failed, form, live, onChange, onClear, onClientChange, onSave, t, uploading }) {
  const beforeUrl = useStorageUrl(live?.beforePath || live?.beforeUrl);
  const afterUrl = useStorageUrl(live?.afterPath || live?.afterUrl);
  const selectedClient = clients.find((client) => client.id === form.clientId);

  return (
    <div className="client-photo-editor">
      <div className="client-photo-controls">
        <label>
          {t('admin.selectClient')}
          <select value={form.clientId} onChange={(event) => onClientChange(event.target.value)}>
            <option value="">{t('admin.selectClient')}</option>
            {clients.map((client) => (
              <option key={client.id} value={client.id}>
                {client.displayName || client.email || t('admin.unknownClient')}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('admin.caption')}
          <textarea
            placeholder={t('admin.clientPhotosCaptionPlaceholder', 'Short private note for this client progress photo.')}
            value={form.caption}
            onChange={(event) => onChange({ caption: event.target.value })}
            disabled={!form.clientId}
          />
        </label>
      </div>

      <div className="client-photo-card">
        <div>
          <p className="result-slot-title">{selectedClient?.displayName || selectedClient?.email || t('admin.clientPhotosEmpty', 'Choose a client')}</p>
          <div className="result-slot-previews client-photo-previews">
            <div className="result-slot-preview">
              {beforeUrl ? <img src={beforeUrl} alt={t('gallery.before')} loading="lazy" decoding="async" /> : <span>{t('gallery.before')}</span>}
            </div>
            <div className="result-slot-preview">
              {afterUrl ? <img src={afterUrl} alt={t('gallery.after')} loading="lazy" decoding="async" /> : <span>{t('gallery.after')}</span>}
            </div>
          </div>
        </div>
        <div className="client-photo-upload-grid">
          <label>
            {t('admin.before')}
            <input type="file" accept="image/*" disabled={!form.clientId} onChange={(event) => onChange({ before: event.target.files?.[0] || null })} />
          </label>
          <label>
            {t('admin.after')}
            <input type="file" accept="image/*" disabled={!form.clientId} onChange={(event) => onChange({ after: event.target.files?.[0] || null })} />
          </label>
        </div>
        <div className="result-slot-actions">
          <SaveButton
            saving={uploading}
            failed={failed}
            idleText={t('admin.saveClientPhotos', 'Save client photos')}
            savedText={t('admin.savedLabel', 'Saved')}
            disabled={!form.clientId}
            type="button"
            onClick={onSave}
          />
          <button className="icon-button danger" type="button" onClick={onClear} disabled={!form.clientId || !live} title={t('admin.clearClientPhotos', 'Clear this client photo pair')}>
            <Trash2 size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}

function AdminPanel({ activeTab: propActiveTab, cmsImages, language, onGo, onLanguage, onTheme, overrides, setActiveTab: propSetActiveTab, t, theme }) {
  const { isAdmin, user } = useAuth();
  const { unreadCount: adminUnreadCount } = useNotifications(user, isAdmin);
  const [internalTab, setInternalTab] = useState('overview');
  const adminTab = propActiveTab !== undefined ? propActiveTab : internalTab;
  const setAdminTab = propSetActiveTab !== undefined ? propSetActiveTab : setInternalTab;
  const [websiteTab, setWebsiteTab] = useState('home');

  // CMS Image Management state
  const [heroFile, setHeroFile] = useState(null);
  const [uploadingHero, setUploadingHero] = useState(false);
  const [heroStatus, setHeroStatus] = useState('');

  const [aboutFile, setAboutFile] = useState(null);
  const [uploadingAbout, setUploadingAbout] = useState(false);
  const [aboutStatus, setAboutStatus] = useState('');

  const liveHeroUrl = useStorageUrl(cmsImages?.heroImage);
  const liveAboutUrl = useStorageUrl(cmsImages?.aboutImage);

  async function handleSaveHeroImage(e) {
    e.preventDefault();
    if (!heroFile) return;
    setUploadingHero(true);
    setHeroFailed(false);
    setHeroStatus('');
    try {
      const storagePath = await uploadToCloudinary(heroFile, 'image', 'cms');
      if (db) {
        await setDoc(doc(db, 'websiteCMS', 'images'), { heroImage: storagePath, updatedAt: serverTimestamp() }, { merge: true });
      }
      setHeroStatus(t('admin.saved', 'Home hero image updated!'));
      setHeroFile(null);
    } catch (err) {
      setHeroFailed(true);
      setHeroStatus(`${t('admin.saveFailed')} ${err?.message || ''}`.trim());
    } finally {
      setUploadingHero(false);
    }
  }

  async function handleResetHeroImage() {
    if (!db) return;
    if (!window.confirm(t('admin.websiteMgmt.confirmReset', 'Reset Home Hero Image to default coach photo?'))) return;
    await setDoc(doc(db, 'websiteCMS', 'images'), { heroImage: null, updatedAt: serverTimestamp() }, { merge: true });
    setHeroStatus(t('admin.saved', 'Reset to default image'));
  }

  async function handleSaveAboutImage(e) {
    e.preventDefault();
    if (!aboutFile) return;
    setUploadingAbout(true);
    setAboutFailed(false);
    setAboutStatus('');
    try {
      const storagePath = await uploadToCloudinary(aboutFile, 'image', 'cms');
      if (db) {
        await setDoc(doc(db, 'websiteCMS', 'images'), { aboutImage: storagePath, updatedAt: serverTimestamp() }, { merge: true });
      }
      setAboutStatus(t('admin.saved', 'About page image updated!'));
      setAboutFile(null);
    } catch (err) {
      setAboutFailed(true);
      setAboutStatus(`${t('admin.saveFailed')} ${err?.message || ''}`.trim());
    } finally {
      setUploadingAbout(false);
    }
  }

  async function handleResetAboutImage() {
    if (!db) return;
    if (!window.confirm(t('admin.websiteMgmt.confirmReset', 'Reset About Page Image to default coach photo?'))) return;
    await setDoc(doc(db, 'websiteCMS', 'images'), { aboutImage: null, updatedAt: serverTimestamp() }, { merge: true });
    setAboutStatus(t('admin.saved', 'Reset to default image'));
  }
  const [selectedClientId, setSelectedClientId] = useState(null);
  const [clientDetailTab, setClientDetailTab] = useState('overview');
  const [assessmentPreview, setAssessmentPreview] = useState(null);

  const [clients, setClients] = useState([]);
  const [reservations, setReservations] = useState([]);
  const liveResults = usePublicResults(fallbackTransformations);
  const [resultForms, setResultForms] = useState({});
  const [resultDrafts, setResultDrafts] = useState([]);
  const [captionsSeeded, setCaptionsSeeded] = useState(false);

  useEffect(() => {
    if (captionsSeeded) return;
    if (!liveResults.some((item) => item.caption)) return;
    setResultForms((current) => {
      const seeded = { ...current };
      liveResults.forEach((item) => {
        if (!seeded[item.id]) seeded[item.id] = { caption: item.caption || '', before: null, after: null };
      });
      return seeded;
    });
    setCaptionsSeeded(true);
  }, [liveResults, captionsSeeded]);
  const [videoForm, setVideoForm] = useState({ title: '', category: '', duration: '', packageId: 'momentum', file: null });
  const [editingPackageId, setEditingPackageId] = useState(null);
  const [packageForm, setPackageForm] = useState({
    id: 'momentum',
    durationMonths: 3,
    isActive: true,
    price: 4500,
    originalPrice: 5500,
    isManualDiscount: false,
    manualDiscount: '',
    promoActive: false,
    promoDiscount: '',
    promoStartDate: '',
    promoEndDate: '',
    promoMaxSubscribers: '',
    promoSubscriberCount: 0,
    friendsOfferActive: false,
    friendsCount: 2,
    friendsDiscount: '',
    friendsStartDate: '',
    friendsEndDate: '',
    friendsGiftText: '',
    friendsTshirtImageUrl: '',
    friendsTshirtImageFile: null,
    enName: 'Momentum',
    arName: 'Momentum'
  });
  const [nutritionForm, setNutritionForm] = useState({ clientId: '', body: '', meals: [] });
  const selectedNutritionClient = clients.find((client) => client.id === nutritionForm.clientId) || null;
  const [planParseStatus, setPlanParseStatus] = useState('');
  const [planLibSaving, setPlanLibSaving] = useState(false);
  const [nutritionStatus, setNutritionStatus] = useState('');
  const [nutritionSaving, setNutritionSaving] = useState(false);
  const [nutritionFailed, setNutritionFailed] = useState(false);
  const [foods, setFoods] = useState([]);
  const [foodForm, setFoodForm] = useState({ id: '', name: '', category: 'meal', isActive: true, quantity: '', unit: '', ingredients: '', calories: '', protein: '', carbs: '', fats: '' });
  const [clientFiles, setClientFiles] = useState([]);
  const [filesLoading, setFilesLoading] = useState(false);
  const [fileUploading, setFileUploading] = useState(false);
  const [fileError, setFileError] = useState('');
  const [dailyActivity, setDailyActivity] = useState({ today: null, yesterday: null, todayStr: '', yesterdayStr: '', loading: false });
  const [foodStatus, setFoodStatus] = useState('');
  const [foodSaving, setFoodSaving] = useState(false);
  const [foodFailed, setFoodFailed] = useState(false);
  const [clientPhotoForm, setClientPhotoForm] = useState({ clientId: '', caption: '', before: null, after: null });
  const [clientPhotoLive, setClientPhotoLive] = useState(null);
  const [clientPhotoStatus, setClientPhotoStatus] = useState('');
  const [clientPhotoFailed, setClientPhotoFailed] = useState(false);
  const [chartForm, setChartForm] = useState({ clientId: '', title: '', metrics: [createMetricFromPreset('waist', t)] });
  const [chartStatus, setChartStatus] = useState('');
  const [chartSaving, setChartSaving] = useState(false);
  const [chartFailed, setChartFailed] = useState(false);
  const [packageStatus, setPackageStatus] = useState('');
  const [packageSaving, setPackageSaving] = useState(false);
  const [packageFailed, setPackageFailed] = useState(false);
  const [videoFailed, setVideoFailed] = useState(false);
  const [heroFailed, setHeroFailed] = useState(false);
  const [aboutFailed, setAboutFailed] = useState(false);
  const [profileSaving, setProfileSaving] = useState(false);
  const [profileFailed, setProfileFailed] = useState(false);
  const [aiLimitSaving, setAiLimitSaving] = useState(false);
  const [globalDailyLimit, setGlobalDailyLimit] = useState(null);

  useEffect(() => {
    if (!db || !isAdmin || adminTab !== 'settings') return undefined;
    let cancelled = false;
    (async () => {
      try {
        const snap = await getDoc(doc(db, 'systemSettings', 'aiConfig'));
        if (!cancelled) setGlobalDailyLimit(snap.exists() ? Number(snap.data()?.globalDailyLimit) || 10 : 10);
      } catch {
        if (!cancelled) setGlobalDailyLimit(10);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [isAdmin, adminTab]);
  const [aiLimitFailed, setAiLimitFailed] = useState(false);
  const [status, setStatus] = useState('');
  const [uploadingTasks, setUploadingTasks] = useState({});
  const [adminVideos, setAdminVideos] = useState([]);
  const [adminProposedPlans, setAdminProposedPlans] = useState([]);

  // Create Client Notification state
  const [newNotif, setNewNotif] = useState({
    title: '',
    body: '',
    type: 'announcement',
    targetAudience: 'all',
    recipientId: '',
    actionType: 'none',
    actionTarget: '',
    priority: 'normal',
    expiresAt: ''
  });
  const [sendingNotif, setSendingNotif] = useState(false);
  const [notifSendStatus, setNotifSendStatus] = useState('');

  async function handleSendNotification(e) {
    e.preventDefault();
    if (!newNotif.title.trim() || !newNotif.body.trim()) return;
    if (newNotif.targetAudience === 'specific' && !newNotif.recipientId) {
      setNotifSendStatus(t('admin.notificationsCenter.selectClientRequired', 'Please select a recipient client.'));
      return;
    }

    setSendingNotif(true);
    setNotifSendStatus('');
    try {
      await createNotification({
        type: newNotif.type,
        title: newNotif.title.trim(),
        body: newNotif.body.trim(),
        recipientType: newNotif.targetAudience === 'all' ? 'all' : 'client',
        recipientId: newNotif.targetAudience === 'specific' ? newNotif.recipientId : null,
        priority: newNotif.priority,
        actionType: newNotif.actionType === 'none' ? null : newNotif.actionType,
        actionTarget: newNotif.actionTarget.trim() || null,
        expiresAt: newNotif.expiresAt || null,
        createdBy: 'admin'
      });

      setNotifSendStatus(t('admin.notificationsCenter.sendSuccess', 'Notification created and dispatched successfully!'));
      setNewNotif({
        title: '',
        body: '',
        type: 'announcement',
        targetAudience: 'all',
        recipientId: '',
        actionType: 'none',
        actionTarget: '',
        priority: 'normal',
        expiresAt: ''
      });
    } catch (err) {
      console.error('Error dispatching notification:', err);
      setNotifSendStatus(t('admin.saveFailed', 'Failed to send notification.'));
    } finally {
      setSendingNotif(false);
    }
  }

  function setTaskUploading(taskId, isUploading) {
    setUploadingTasks((current) => {
      const next = { ...current };
      if (isUploading) {
        next[taskId] = true;
      } else {
        delete next[taskId];
      }
      return next;
    });
  }

  useEffect(() => {
    let cancelled = false;
    async function loadClients() {
      if (!db || !isAdmin) return;
      // Bounded: newest 500 accounts. Past that scale this needs pagination.
      const snapshot = await getDocs(query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(500)));
      if (!cancelled) setClients(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })));
    }
    async function loadReservations() {
      if (!db || !isAdmin) return;
      // Bounded: newest 200 reservations (older receipts stay in Firestore).
      const snapshot = await getDocs(query(collection(db, 'checkoutReservations'), orderBy('createdAt', 'desc'), limit(200)));
      if (!cancelled) {
        const rows = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
        rows.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
        setReservations(rows);
      }
    }
    async function loadProposedPlans() {
      if (!db || !isAdmin) return;
      const snapshot = await getDocs(query(collection(db, 'proposedPlans'), orderBy('createdAt', 'desc'), limit(100)));
      if (!cancelled) {
        const rows = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
        rows.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
        setAdminProposedPlans(rows);
      }
    }
    // Defer past first paint: the admin shell renders instantly, data fills in.
    // Overview-critical lists only — videos/foods load on demand below.
    let idleId = null;
    let usingIdle = false;
    const runInitialLoads = () => {
      if (cancelled) return;
      loadClients();
      loadReservations();
      loadProposedPlans();
    };
    if (typeof window !== 'undefined' && typeof window.requestIdleCallback === 'function') {
      usingIdle = true;
      idleId = window.requestIdleCallback(runInitialLoads, { timeout: 1500 });
    } else {
      idleId = window.setTimeout(runInitialLoads, 250);
    }
    return () => {
      cancelled = true;
      if (usingIdle && typeof window.cancelIdleCallback === 'function') window.cancelIdleCallback(idleId);
      else window.clearTimeout(idleId);
    };
  }, [isAdmin]);

  // Heavy secondary collections load only when their tab actually opens.
  useEffect(() => {
    let cancelled = false;
    async function loadVideos() {
      if (!db || !isAdmin) return;
      const snapshot = await getDocs(query(collection(db, 'videos'), orderBy('createdAt', 'desc'), limit(100)));
      if (!cancelled) {
        const rows = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
        rows.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
        setAdminVideos(rows);
      }
    }
    async function loadFoods() {
      if (!db || !isAdmin) return;
      try {
        const snapshot = await getDocs(query(collection(db, 'foods'), orderBy('name'), limit(500)));
        if (!cancelled) {
          const rows = snapshot.docs.map((item) => ({ id: item.id, ...normalizeFoodDoc({ id: item.id, ...item.data() }) }));
          rows.sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')));
          setFoods(rows);
        }
      } catch (err) {
        console.warn('Error loading foods:', err);
      }
    }
    if (adminTab === 'videos') loadVideos();
    if (adminTab === 'nutrition' || (adminTab === 'clients' && selectedClientId)) loadFoods();
    return () => {
      cancelled = true;
    };
  }, [isAdmin, adminTab, selectedClientId]);

  const resetFoodForm = () => setFoodForm({ id: '', name: '', category: 'meal', isActive: true, quantity: '', unit: '', ingredients: '', calories: '', protein: '', carbs: '', fats: '' });

  async function saveFood(event) {
    event?.preventDefault();
    if (!db || foodSaving) return;
    const name = String(foodForm.name || '').trim();
    if (!name) {
      setFoodStatus(t('admin.nutritionLib.nameRequired', 'Food name is required.'));
      return;
    }
    setFoodSaving(true);
    setFoodFailed(false);
    setFoodStatus('');
    try {
      const payload = {
        name,
        category: FOOD_CATEGORIES.includes(foodForm.category) ? foodForm.category : 'meal',
        isActive: foodForm.isActive !== false,
        quantity: String(foodForm.quantity ?? ''),
        unit: String(foodForm.unit ?? ''),
        ingredients: String(foodForm.ingredients ?? ''),
        calories: toFiniteOrZero(foodForm.calories),
        protein: toFiniteOrZero(foodForm.protein),
        carbs: toFiniteOrZero(foodForm.carbs),
        fats: toFiniteOrZero(foodForm.fats),
        updatedAt: serverTimestamp()
      };
      if (foodForm.id) {
        await updateDoc(doc(db, 'foods', foodForm.id), payload);
        setFoods((current) => current.map((item) => (item.id === foodForm.id ? { ...item, ...payload } : item)));
      } else {
        const created = await addDoc(collection(db, 'foods'), { ...payload, createdAt: serverTimestamp() });
        setFoods((current) => [...current, { id: created.id, ...payload }].sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''))));
      }
      resetFoodForm();
      setFoodStatus(t('admin.saved', 'Progress saved'));
    } catch (err) {
      setFoodFailed(true);
      setFoodStatus(`${t('admin.saveFailed', 'Failed to save.')} ${err?.message || ''}`.trim());
    } finally {
      setFoodSaving(false);
    }
  }

  function startEditFood(food) {
    const normalized = normalizeFoodDoc(food);
    setFoodForm({
      id: normalized.id,
      name: normalized.name,
      category: normalized.category,
      isActive: normalized.isActive !== false,
      quantity: normalized.quantity,
      unit: normalized.unit,
      ingredients: normalized.ingredients,
      calories: String(food.calories ?? food.k ?? ''),
      protein: String(food.protein ?? food.p ?? ''),
      carbs: String(food.carbs ?? food.c ?? ''),
      fats: String(food.fats ?? food.f ?? '')
    });
    setFoodStatus('');
  }

  async function toggleFoodActive(food) {
    if (!db || !food?.id) return;
    const next = food.isActive === false;
    try {
      await updateDoc(doc(db, 'foods', food.id), { isActive: next, updatedAt: serverTimestamp() });
      setFoods((current) => current.map((item) => (item.id === food.id ? { ...item, isActive: next } : item)));
      if (foodForm.id === food.id) setFoodForm((current) => ({ ...current, isActive: next }));
    } catch (err) {
      setFoodStatus(`${t('admin.saveFailed', 'Failed to save.')} ${err?.message || ''}`.trim());
    }
  }

  async function deleteFood(food) {
    if (!db || !food?.id) return;
    if (!window.confirm(t('admin.nutritionLib.confirmDelete', 'Delete this food from the library?'))) return;
    try {
      await deleteDoc(doc(db, 'foods', food.id));
      setFoods((current) => current.filter((item) => item.id !== food.id));
      if (foodForm.id === food.id) resetFoodForm();
      setFoodStatus(t('admin.saved', 'Progress saved'));
    } catch (err) {
      setFoodStatus(`${t('admin.saveFailed', 'Failed to save.')} ${err?.message || ''}`.trim());
    }
  }

  function addPlanMeal() {
    setNutritionForm((current) => ({ ...current, meals: [...(current.meals || []), createEmptyPlanMeal()] }));
  }

  function updatePlanMeal(mealId, patch) {
    setNutritionForm((current) => ({
      ...current,
      meals: (current.meals || []).map((meal) => (meal.id === mealId ? { ...meal, ...patch } : meal))
    }));
  }

  function removePlanMeal(mealId) {
    setNutritionForm((current) => ({ ...current, meals: (current.meals || []).filter((meal) => meal.id !== mealId) }));
  }

  function addPlanMealItem(mealId, preset = null) {
    const base = createEmptyPlanItem();
    const next = preset
      ? { ...base, foodId: preset.id || '', name: preset.name || '', quantity: preset.quantity || '', unit: preset.unit || '', calories: preset.calories ?? '', protein: preset.protein ?? '', carbs: preset.carbs ?? '', fats: preset.fats ?? '' }
      : base;
    setNutritionForm((current) => ({
      ...current,
      meals: (current.meals || []).map((meal) => (meal.id === mealId ? { ...meal, items: [...(meal.items || []), next] } : meal))
    }));
  }

  function updatePlanMealItem(mealId, itemId, patch) {
    setNutritionForm((current) => ({
      ...current,
      meals: (current.meals || []).map((meal) => (
        meal.id === mealId
          ? { ...meal, items: (meal.items || []).map((item) => (item.id === itemId ? { ...item, ...patch } : item)) }
          : meal
      ))
    }));
  }

  function removePlanMealItem(mealId, itemId) {
    setNutritionForm((current) => ({
      ...current,
      meals: (current.meals || []).map((meal) => (
        meal.id === mealId ? { ...meal, items: (meal.items || []).filter((item) => item.id !== itemId) } : meal
      ))
    }));
  }

  // Best-effort client notification: never throws into the admin action.
  async function notifyClientSafely(notification) {
    if (!db || !notification?.recipientId) return null;
    try {
      return await createNotification({
        priority: 'normal',
        createdBy: user?.uid || 'admin',
        ...notification
      });
    } catch (err) {
      console.warn('Error sending client notification:', err);
      return null;
    }
  }

  async function approveProposedPlan(plan) {
    if (!db || !plan.userId) return;
    setStatus('');
    try {      // Write to official client nutrition plan doc (preserve prepared structured meals)
      const existingSnap = await getDoc(doc(db, 'nutritionPlans', plan.userId));
      const existingMeals = existingSnap.exists() ? normalizePlanMeals(existingSnap.data().meals) : [];
      await setDoc(doc(db, 'nutritionPlans', plan.userId), {
        body: plan.proposedBody || plan.body || existingSnap.data()?.body || '',
        meals: existingMeals,
        updatedAt: serverTimestamp()
      }, { merge: true });

      // Update proposed plan status to approved
      await updateDoc(doc(db, 'proposedPlans', plan.id), {
        status: 'approved',
        updatedAt: serverTimestamp()
      });

      setAdminProposedPlans((prev) => prev.map((p) => p.id === plan.id ? { ...p, status: 'approved' } : p));
      setStatus(t('admin.saved', 'Progress saved'));
      await notifyClientSafely({
        id: `plan_approved_${plan.id}`,
        type: 'nutrition',
        title: t('admin.notifications.planApprovedTitle', 'Meal plan approved'),
        body: t('admin.notifications.planApprovedBody', 'Coach Malek approved your meal plan request. Check My Plan for the update.'),
        recipientType: 'client',
        recipientId: plan.userId,
        actionType: 'nav_tab',
        actionTarget: 'nutrition'
      });
    } catch (err) {
      setStatus(`${t('admin.saveFailed')} ${err?.message || ''}`.trim());
    }
  }

  async function rejectProposedPlan(plan) {
    if (!db || !plan.id) return;
    setStatus('');
    try {
      await updateDoc(doc(db, 'proposedPlans', plan.id), {
        status: 'rejected',
        updatedAt: serverTimestamp()
      });
      setAdminProposedPlans((prev) => prev.map((p) => p.id === plan.id ? { ...p, status: 'rejected' } : p));
      setStatus(t('admin.saved', 'Progress saved'));
      await notifyClientSafely({
        type: 'nutrition',
        title: t('admin.notifications.planRejectedTitle', 'Meal plan request reviewed'),
        body: t('admin.notifications.planRejectedBody', 'Coach Malek reviewed your meal plan request. Send a new request if you need changes.'),
        recipientType: 'client',
        recipientId: plan.userId || null,
        actionType: 'nav_tab',
        actionTarget: 'nutrition'
      });
    } catch (err) {
      setStatus(`${t('admin.saveFailed')} ${err?.message || ''}`.trim());
    }
  }

  function updateProposedPlanBody(planId, text) {
    setAdminProposedPlans((prev) => prev.map((p) => p.id === planId ? { ...p, proposedBody: text } : p));
  }

  async function confirmReservation(reservation, custom = {}) {
    if (!db) return;
    const fallbackPkg = packages.find((p) => p.id === reservation.packageId) || packages[1];
    const purchaseSnapshot = {
      ...(reservation.pricingSnapshot || {
        ...createPackageSnapshot(fallbackPkg, overrides, t, language),
        subscriptionDate: reservation.createdAt || serverTimestamp()
      })
    };
    const customAmount = custom.customAmount != null && custom.customAmount !== '' ? Number(custom.customAmount) : null;
    if (Number.isFinite(customAmount) && customAmount >= 0) {
      purchaseSnapshot.paidPrice = customAmount;
      purchaseSnapshot.discountPercentage = calcPackageDiscount(purchaseSnapshot.originalPrice, customAmount, false);
      purchaseSnapshot.appliedOffer = {
        type: 'custom',
        discountPercentage: purchaseSnapshot.discountPercentage,
        label: String(custom.customNote || '').trim() || t('admin.customOfferLabel', 'Custom agreed amount'),
        startDate: null,
        endDate: null,
        maxSubscribers: null,
        subscriberCountAtPurchase: null
      };
    }

    await updateDoc(doc(db, 'checkoutReservations', reservation.id), {
      status: 'confirmed',
      pricingSnapshot: purchaseSnapshot,
      confirmedAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });
    setReservations((current) =>
      current.map((item) => (item.id === reservation.id ? { ...item, status: 'confirmed', pricingSnapshot: purchaseSnapshot } : item))
    );

    if (reservation.userId) {
      const userRef = doc(db, 'users', reservation.userId);
      const userSnap = await getDoc(userRef);
      const userData = userSnap.exists() ? userSnap.data() : {};

      const userUpdates = {
        subscriptionStatus: 'active',
        packageId: purchaseSnapshot.packageId || reservation.packageId,
        // Payment approval implies account approval (single-step flow stays working).
        accountApproved: true,
        updatedAt: serverTimestamp()
      };

      if (!userData.purchaseSnapshot && !userData.purchasedPackageId) {
        userUpdates.purchaseSnapshot = purchaseSnapshot;
        userUpdates.purchasedPackageId = purchaseSnapshot.packageId || reservation.packageId;
        userUpdates.purchasedPackageName = purchaseSnapshot.packageName || reservation.packageId;
        userUpdates.purchasedPackageDurationMonths = purchaseSnapshot.durationMonths || null;
        userUpdates.purchasedOriginalPrice = purchaseSnapshot.originalPrice ?? null;
        userUpdates.paidAmount = purchaseSnapshot.paidPrice ?? null;
        userUpdates.purchaseDiscount = purchaseSnapshot.discountPercentage ?? null;
        userUpdates.appliedOffer = purchaseSnapshot.appliedOffer || null;
        userUpdates.purchasedAt = purchaseSnapshot.subscriptionDate || reservation.createdAt || serverTimestamp();
      } else {
        // Renewal: archive the previous period, then start the new one.
        // History is never deleted — it only grows.
        const history = Array.isArray(userData.purchaseHistory) ? [...userData.purchaseHistory] : [];
        if (userData.purchaseSnapshot) history.push(userData.purchaseSnapshot);
        userUpdates.purchaseHistory = history;
        userUpdates.purchaseSnapshot = purchaseSnapshot;
        userUpdates.purchasedPackageId = purchaseSnapshot.packageId || reservation.packageId;
        userUpdates.purchasedPackageName = purchaseSnapshot.packageName || reservation.packageId;
        userUpdates.purchasedPackageDurationMonths = purchaseSnapshot.durationMonths || null;
        userUpdates.purchasedOriginalPrice = purchaseSnapshot.originalPrice ?? null;
        userUpdates.paidAmount = purchaseSnapshot.paidPrice ?? null;
        userUpdates.purchaseDiscount = purchaseSnapshot.discountPercentage ?? null;
        userUpdates.appliedOffer = purchaseSnapshot.appliedOffer || null;
        userUpdates.purchasedAt = purchaseSnapshot.subscriptionDate || reservation.createdAt || serverTimestamp();
      }

      await updateDoc(userRef, userUpdates);
      setClients((current) =>
        current.map((item) =>
          item.id === reservation.userId ? { ...item, ...userUpdates } : item
        )
      );
      await notifyClientSafely({
        id: `sub_active_${reservation.userId}_${reservation.id}`,
        type: 'reservation',
        title: t('admin.notifications.subscriptionActiveTitle', 'Subscription activated'),
        body: t('admin.notifications.subscriptionActiveBody', 'Your coaching subscription is now active. Open your dashboard to start.'),
        recipientType: 'client',
        recipientId: reservation.userId,
        actionType: 'nav_tab',
        actionTarget: 'overview'
      });
    }

    if (reservation.status !== 'confirmed' && purchaseSnapshot.appliedOffer?.type === 'promotion' && purchaseSnapshot.appliedOffer?.maxSubscribers) {
      await updateDoc(doc(db, 'packages', purchaseSnapshot.packageId), {
        'promotion.subscriberCount': increment(1),
        updatedAt: serverTimestamp()
      });
    }
  }

  async function rejectReservation(reservation) {
    if (!db) return;
    await updateDoc(doc(db, 'checkoutReservations', reservation.id), { status: 'rejected', updatedAt: serverTimestamp() });
    setReservations((current) => current.map((item) => (item.id === reservation.id ? { ...item, status: 'rejected' } : item)));
    await notifyClientSafely({
      type: 'reservation',
      title: t('admin.notifications.subscriptionRejectedTitle', 'Subscription request update'),
      body: t('admin.notifications.subscriptionRejectedBody', 'Your subscription request needs attention. Please contact Coach Malek.'),
      recipientType: 'client',
      recipientId: reservation.userId || null,
      actionType: 'nav_tab',
      actionTarget: 'overview'
    });
  }

  async function deleteReservation(reservation) {
    if (!db) return;
    if (!window.confirm(t('admin.confirmDeleteReservation'))) return;
    await deleteDoc(doc(db, 'checkoutReservations', reservation.id));
    setReservations((current) => current.filter((item) => item.id !== reservation.id));
  }

  // Latest checkout contact digits for a client (entered at package registration).
  // Reservations are sorted newest-first, so the first match wins.
  function clientContactFor(clientId) {
    if (!clientId) return '';
    const row = reservations.find((item) => item.userId === clientId && item.contact);
    const digits = row?.contact ? String(row.contact).replace(/\D/g, '') : '';
    return digits || '';
  }

  async function uploadFile(file, resourceType, folder) {
    if (!file) return '';
    return uploadToCloudinary(file, resourceType, folder);
  }

  async function saveResultSlot(slotId) {
    setTaskUploading(slotId, true);
    setStatus('');
    try {
      const form = resultForms[slotId] || { caption: '', before: null, after: null };
      const updates = { caption: form.caption, updatedAt: serverTimestamp() };
      if (form.before) updates.beforePath = await uploadFile(form.before, 'image', 'transformations');
      if (form.after) updates.afterPath = await uploadFile(form.after, 'image', 'transformations');
      if (db) {
        if (String(slotId).startsWith('new-')) {
          await addDoc(collection(db, 'transformations'), { ...updates, createdAt: serverTimestamp() });
          setResultDrafts((current) => current.filter((id) => id !== slotId));
          setResultForms((current) => {
            const next = { ...current };
            delete next[slotId];
            return next;
          });
        } else {
          await setDoc(doc(db, 'transformations', slotId), updates, { merge: true });
          setResultForms((current) => ({ ...current, [slotId]: { ...current[slotId], before: null, after: null } }));
        }
      }
      setStatus(t('admin.saved'));
    } finally {
      setTaskUploading(slotId, false);
    }
  }

  async function clearResultSlot(slotId) {
    if (String(slotId).startsWith('new-')) {
      setResultDrafts((current) => current.filter((id) => id !== slotId));
      setResultForms((current) => {
        const next = { ...current };
        delete next[slotId];
        return next;
      });
      return;
    }
    if (!db) return;
    if (!window.confirm(t('admin.confirmClearSlot'))) return;
    await deleteDoc(doc(db, 'transformations', slotId));
    setResultForms((current) => ({ ...current, [slotId]: { caption: '', before: null, after: null } }));
  }

  async function loadClientPhotos(clientId) {
    setClientPhotoStatus('');
    setClientPhotoForm({ clientId, caption: '', before: null, after: null });
    setClientPhotoLive(null);
    if (!db || !clientId) return;
    const snapshot = await getDoc(doc(db, 'clientTransformations', clientId));
    if (snapshot.exists()) {
      const data = { id: snapshot.id, ...snapshot.data() };
      setClientPhotoLive(data);
      setClientPhotoForm({ clientId, caption: data.caption || '', before: null, after: null });
    }
  }

  async function saveClientPhotos() {
    if (!clientPhotoForm.clientId) return;
    setTaskUploading('clientPhotos', true);
    setClientPhotoFailed(false);
    setClientPhotoStatus('');
    try {
      const selectedClient = clients.find((client) => client.id === clientPhotoForm.clientId);
      const updates = {
        userId: clientPhotoForm.clientId,
        clientName: selectedClient?.displayName || selectedClient?.email || '',
        caption: clientPhotoForm.caption,
        updatedAt: serverTimestamp()
      };
      if (clientPhotoForm.before) updates.beforePath = await uploadFile(clientPhotoForm.before, 'image', `clients/${clientPhotoForm.clientId}`);
      if (clientPhotoForm.after) updates.afterPath = await uploadFile(clientPhotoForm.after, 'image', `clients/${clientPhotoForm.clientId}`);
      if (db) {
        await setDoc(doc(db, 'clientTransformations', clientPhotoForm.clientId), updates, { merge: true });
      }
      const nextLive = { ...(clientPhotoLive || {}), ...updates, id: clientPhotoForm.clientId };
      setClientPhotoLive(nextLive);
      setClientPhotoForm((current) => ({ ...current, before: null, after: null }));
      setClientPhotoStatus(t('admin.clientPhotosSaved', 'Client photos saved.'));
      setStatus(t('admin.saved'));
    } catch (error) {
      setClientPhotoFailed(true);
      setClientPhotoStatus(`${t('admin.saveFailed')} ${error?.message || ''}`.trim());
    } finally {
      setTaskUploading('clientPhotos', false);
    }
  }

  async function clearClientPhotos() {
    if (!db || !clientPhotoForm.clientId) return;
    if (!window.confirm(t('admin.confirmClearClientPhotos', 'Clear this client photo pair? It will disappear from that client dashboard.'))) return;
    await deleteDoc(doc(db, 'clientTransformations', clientPhotoForm.clientId));
    setClientPhotoLive(null);
    setClientPhotoForm((current) => ({ ...current, caption: '', before: null, after: null }));
    setClientPhotoStatus(t('admin.clientPhotosCleared', 'Client photos cleared.'));
  }

  async function saveVideo(event) {
    event.preventDefault();
    setTaskUploading('video', true);
    setVideoFailed(false);
    setStatus('');
    try {
      const storagePath = await uploadFile(videoForm.file, 'video', 'videos');
      if (db) {
        const docRef = await addDoc(collection(db, 'videos'), {
          title: videoForm.title,
          category: videoForm.category,
          duration: videoForm.duration,
          packageId: videoForm.packageId,
          storagePath,
          createdAt: serverTimestamp()
        });
        setAdminVideos((current) => [
          { id: docRef.id, title: videoForm.title, category: videoForm.category, duration: videoForm.duration, packageId: videoForm.packageId, storagePath },
          ...current
        ]);
      }
      setStatus(t('admin.saved'));
    } catch (error) {
      setVideoFailed(true);
      setStatus(`${t('admin.saveFailed')} ${error?.message || ''}`.trim());
    } finally {
      setTaskUploading('video', false);
    }
  }

  async function deleteVideo(video) {
    if (!db) return;
    if (!window.confirm(t('admin.confirmDeleteVideo'))) return;
    await deleteDoc(doc(db, 'videos', video.id));
    setAdminVideos((current) => current.filter((item) => item.id !== video.id));
  }

  async function savePackage(event) {
    event.preventDefault();
    setPackageStatus('');
    setPackageSaving(true);
    setPackageFailed(false);
    const computedDiscount = calcPackageDiscount(
      packageForm.originalPrice,
      packageForm.price,
      packageForm.isManualDiscount,
      packageForm.manualDiscount
    );
    const promoMaxSubscribers = packageForm.promoMaxSubscribers === '' ? null : Number(packageForm.promoMaxSubscribers);
    let tshirtImageUrl = packageForm.friendsTshirtImageUrl || '';

    try {
      if (!db) throw new Error('Firebase is not configured.');
      if (packageForm.friendsTshirtImageFile) {
        setTaskUploading('packageOfferImage', true);
        setPackageStatus(t('admin.uploading', 'Uploading...'));
        tshirtImageUrl = await uploadPackageOfferImage(packageForm.friendsTshirtImageFile, packageForm.id);
      }

      await setDoc(
        doc(db, 'packages', packageForm.id),
        {
          durationMonths: Math.max(1, Math.round(Number(packageForm.durationMonths) || 1)),
          isActive: Boolean(packageForm.isActive),
          price: Number(packageForm.price),
          originalPrice: packageForm.originalPrice === '' ? null : Number(packageForm.originalPrice),
          isManualDiscount: Boolean(packageForm.isManualDiscount),
          manualDiscount: packageForm.isManualDiscount ? Number(packageForm.manualDiscount) : null,
          discountPercentage: computedDiscount,
          promotion: {
            active: Boolean(packageForm.promoActive),
            discountPercentage: clampPercentage(packageForm.promoDiscount),
            startDate: packageForm.promoStartDate || null,
            endDate: packageForm.promoEndDate || null,
            maxSubscribers: Number.isFinite(promoMaxSubscribers) && promoMaxSubscribers > 0 ? Math.round(promoMaxSubscribers) : null,
            subscriberCount: Math.max(0, Math.round(Number(packageForm.promoSubscriberCount) || 0))
          },
          friendsOffer: {
            active: Boolean(packageForm.friendsOfferActive),
            friendsCount: Math.max(2, Math.round(Number(packageForm.friendsCount) || 2)),
            discountPercentage: clampPercentage(packageForm.friendsDiscount),
            startDate: packageForm.friendsStartDate || null,
            endDate: packageForm.friendsEndDate || null,
            giftText: packageForm.friendsGiftText || '',
            tshirtImageUrl
          },
          translations: {
            en: { name: packageForm.enName },
            ar: { name: packageForm.arName }
          },
          updatedAt: serverTimestamp()
        },
        { merge: true }
      );
      setPackageForm((current) => ({ ...current, friendsTshirtImageUrl: tshirtImageUrl, friendsTshirtImageFile: null }));
      setPackageStatus(t('admin.saved'));
    } catch (err) {
      setPackageFailed(true);
      setPackageStatus(`${t('admin.saveFailed', 'Save failed.')} ${err?.message || ''}`.trim());
    } finally {
      setPackageSaving(false);
      setTaskUploading('packageOfferImage', false);
    }
  }

  function selectPackage(id) {
    const base = packages.find((pkg) => pkg.id === id);
    const override = overrides?.[id];
    const promotion = override?.promotion || {};
    const friendsOffer = override?.friendsOffer || {};
    setPackageForm({
      id,
      durationMonths: override?.durationMonths ?? base?.durationMonths ?? 1,
      isActive: override?.isActive !== false,
      price: override?.price ?? base?.price ?? 0,
      originalPrice: override && Object.prototype.hasOwnProperty.call(override, 'originalPrice') ? override.originalPrice || '' : base?.originalPrice ?? '',
      isManualDiscount: Boolean(override?.isManualDiscount),
      manualDiscount: override?.manualDiscount ?? '',
      promoActive: Boolean(promotion.active),
      promoDiscount: promotion.discountPercentage ?? '',
      promoStartDate: promotion.startDate || '',
      promoEndDate: promotion.endDate || '',
      promoMaxSubscribers: promotion.maxSubscribers ?? '',
      promoSubscriberCount: promotion.subscriberCount || 0,
      friendsOfferActive: Boolean(friendsOffer.active),
      friendsCount: friendsOffer.friendsCount ?? 2,
      friendsDiscount: friendsOffer.discountPercentage ?? '',
      friendsStartDate: friendsOffer.startDate || '',
      friendsEndDate: friendsOffer.endDate || '',
      friendsGiftText: friendsOffer.giftText || '',
      friendsTshirtImageUrl: friendsOffer.tshirtImageUrl || '',
      friendsTshirtImageFile: null,
      enName: override?.translations?.en?.name || enTranslations.packages.items[id]?.name || '',
      arName: override?.translations?.ar?.name || arTranslations.packages.items[id]?.name || ''
    });
  }

  // Two-day rolling activity (Today + Yesterday). Older records stay in Firestore for history/progress.
  useEffect(() => {
    let active = true;
    async function loadTwoDayActivity() {
      if (!db || !isAdmin || !selectedClientId || clientDetailTab !== 'dailyTracking') return;
      setDailyActivity((current) => ({ ...current, loading: true }));
      try {
        const now = new Date();
        const todayStr = formatLocalDate(now);
        const yesterdayStr = formatLocalDate(addLocalDays(now, -1));
        const [todaySnap, yesterdaySnap] = await Promise.all([
          getDoc(doc(db, 'dailyLogs', `${selectedClientId}_${todayStr}`)),
          getDoc(doc(db, 'dailyLogs', `${selectedClientId}_${yesterdayStr}`))
        ]);
        if (!active) return;
        setDailyActivity({
          today: todaySnap.exists() ? { id: todaySnap.id, ...todaySnap.data() } : null,
          yesterday: yesterdaySnap.exists() ? { id: yesterdaySnap.id, ...yesterdaySnap.data() } : null,
          todayStr,
          yesterdayStr,
          loading: false
        });
      } catch (err) {
        console.warn('Error loading two-day activity:', err);
        if (active) setDailyActivity((current) => ({ ...current, loading: false }));
      }
    }
    loadTwoDayActivity();
    return () => { active = false; };
  }, [isAdmin, selectedClientId, clientDetailTab]);

  async function loadClientPlan(clientId) {
    setNutritionForm({ clientId, body: '', meals: [] });
    if (!db || !clientId) return;
    const snapshot = await getDoc(doc(db, 'nutritionPlans', clientId));
    setNutritionForm({
      clientId,
      body: snapshot.exists() ? snapshot.data().body || '' : '',
      meals: snapshot.exists() ? normalizePlanMeals(snapshot.data().meals) : []
    });
  }

  useEffect(() => {
    if (!db || !isAdmin || !selectedClientId) {
      setClientFiles([]);
      setFilesLoading(false);
      return undefined;
    }
    setFilesLoading(true);
    setFileError('');
    const filesQuery = query(collection(db, 'clientFiles'), where('clientId', '==', selectedClientId));
    const unsubscribe = onSnapshot(
      filesQuery,
      (snapshot) => {
        const rows = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
        rows.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
        setClientFiles(rows);
        setFilesLoading(false);
      },
      (err) => {
        console.warn('Error loading client files:', err);
        setFilesLoading(false);
      }
    );
    return () => unsubscribe();
  }, [isAdmin, selectedClientId]);

  async function handleUploadClientFile(file, meta) {
    if (!db || !selectedClientId || !file) return false;
    setFileUploading(true);
    setFileError('');
    try {
      const resourceType = meta.kind === 'video' ? 'video' : meta.kind === 'pdf' ? 'auto' : 'image';
      const url = await uploadToCloudinary(file, resourceType, `clients/${selectedClientId}/files`);
      if (!url) throw new Error(t('admin.files.uploadFailed', 'Upload failed. Please try again.'));
      await addDoc(collection(db, 'clientFiles'), {
        clientId: selectedClientId,
        title: meta.title || '',
        description: meta.description || '',
        kind: meta.kind,
        fileName: file.name || '',
        mimeType: file.type || '',
        sizeBytes: file.size || 0,
        url,
        resourceType,
        createdBy: user?.uid || 'admin',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      setFileError('');
      return true;
    } catch (err) {
      setFileError(err?.message || t('admin.files.uploadFailed', 'Upload failed. Please try again.'));
      return false;
    } finally {
      setFileUploading(false);
    }
  }

  async function handleDeleteClientFile(file) {
    if (!db || !file?.id) return;
    if (!window.confirm(t('admin.files.confirmDelete', 'Delete this file? The client will no longer see it.'))) return;
    try {
      await deleteDoc(doc(db, 'clientFiles', file.id));
      setClientFiles((current) => current.filter((item) => item.id !== file.id));
    } catch (err) {
      setFileError(err?.message || t('admin.saveFailed', 'Failed to save.'));
    }
  }

  function addMealItemsFromLines(mealId, rawItems) {
    const items = (Array.isArray(rawItems) ? rawItems : []).map(normalizePlanItem).filter((item) => item.name);
    if (items.length === 0) return 0;
    setNutritionForm((current) => ({
      ...current,
      meals: (current.meals || []).map((meal) => (meal.id === mealId ? { ...meal, items: [...(meal.items || []), ...items] } : meal))
    }));
    return items.length;
  }

  async function saveNewItemsToLibrary() {
    if (!db || planLibSaving) return;
    const existingNames = new Set((foods || []).map((food) => String(food.name || '').trim().toLowerCase()));
    const seen = new Set();
    const fresh = [];
    (nutritionForm.meals || []).forEach((meal) => {
      (meal.items || []).forEach((item) => {
        const name = String(item.name || '').trim();
        const key = name.toLowerCase();
        if (!name || existingNames.has(key) || seen.has(key)) return;
        seen.add(key);
        fresh.push({
          name,
          quantity: String(item.quantity ?? ''),
          unit: String(item.unit ?? ''),
          calories: toFiniteOrZero(item.calories),
          protein: toFiniteOrZero(item.protein),
          carbs: toFiniteOrZero(item.carbs),
          fats: toFiniteOrZero(item.fats)
        });
      });
    });
    if (fresh.length === 0) {
      setPlanParseStatus(t('admin.nutritionPlan.libraryNone', 'No new items — everything is already in the library.'));
      return;
    }
    setPlanLibSaving(true);
    try {
      const created = [];
      for (const item of fresh) {
        const ref = await addDoc(collection(db, 'foods'), {
          ...item,
          category: 'meal',
          isActive: true,
          ingredients: '',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp()
        });
        created.push({ id: ref.id, ...item, category: 'meal', isActive: true, ingredients: '' });
      }
      setFoods((current) => [...current, ...created].sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''))));
      setPlanParseStatus(`${fresh.length} — ${t('admin.nutritionPlan.librarySaved', 'new items saved to the food library.')}`);
    } catch (err) {
      setPlanParseStatus(`${t('admin.saveFailed', 'Failed to save.')} ${err?.message || ''}`.trim());
    } finally {
      setPlanLibSaving(false);
    }
  }

  async function saveNutritionPlan(event) {
    event.preventDefault();
    if (!nutritionForm.clientId) return;
    setNutritionStatus('');
    setNutritionSaving(true);
    setNutritionFailed(false);
    try {
      if (db) {
        const meals = normalizePlanMeals(nutritionForm.meals).filter((meal) => meal.title || (meal.items || []).length > 0 || meal.notes);
        await setDoc(
          doc(db, 'nutritionPlans', nutritionForm.clientId),
          { body: nutritionForm.body, meals, updatedAt: serverTimestamp() },
          { merge: true }
        );
        setNutritionForm((current) => ({ ...current, meals }));
        await notifyClientSafely({
          type: 'nutrition',
          title: t('admin.notifications.planUpdatedTitle', 'Nutrition plan updated'),
          body: t('admin.notifications.planUpdatedBody', 'Coach Malek updated your nutrition plan. Check My Plan for details.'),
          recipientType: 'client',
          recipientId: nutritionForm.clientId,
          actionType: 'nav_tab',
          actionTarget: 'nutrition'
        });
      }
      setNutritionStatus(t('admin.saved'));
    } catch (err) {
      setNutritionFailed(true);
      setNutritionStatus(`${t('admin.saveFailed', 'Failed to save.')} ${err?.message || ''}`.trim());
    } finally {
      setNutritionSaving(false);
    }
  }

  async function clearNutritionPlan() {
    if (!nutritionForm.clientId || !db) return;
    if (!window.confirm(t('admin.confirmClearPlan'))) return;
    await deleteDoc(doc(db, 'nutritionPlans', nutritionForm.clientId));
    setNutritionForm((current) => ({ ...current, body: '', meals: [] }));
    setNutritionStatus(t('admin.saved'));
  }

  async function loadClientChart(clientId) {
    setChartStatus('');
    setChartForm({ clientId, title: t('admin.chartDefaultTitle'), metrics: [createMetricFromPreset('waist', t)] });
    if (!db || !clientId) return;
    const snapshot = await getDoc(doc(db, 'progressCharts', clientId));
    if (snapshot.exists()) {
      const data = normalizeProgressChart(snapshot.data(), t);
      setChartForm({
        clientId,
        title: data.title || t('admin.chartDefaultTitle'),
        metrics: data.metrics.length ? data.metrics : [createMetricFromPreset('waist', t)]
      });
    }
  }

  function addChartMetric(presetId) {
    setChartForm((current) => ({
      ...current,
      metrics: [...current.metrics, createMetricFromPreset(presetId, t)]
    }));
  }

  function updateChartMetric(metricIndex, patch) {
    setChartForm((current) => ({
      ...current,
      metrics: current.metrics.map((metric, i) => (i === metricIndex ? { ...metric, ...patch } : metric))
    }));
  }

  function removeChartMetric(metricIndex) {
    setChartForm((current) => ({ ...current, metrics: current.metrics.filter((_, i) => i !== metricIndex) }));
  }

  function addChartPoint(metricIndex) {
    setChartForm((current) => ({
      ...current,
      metrics: current.metrics.map((metric, i) =>
        i === metricIndex ? { ...metric, points: [...metric.points, { date: '', value: '', note: '' }] } : metric
      )
    }));
  }

  function updateChartPoint(metricIndex, pointIndex, field, value) {
    setChartForm((current) => ({
      ...current,
      metrics: current.metrics.map((metric, i) =>
        i === metricIndex
          ? {
              ...metric,
              points: metric.points.map((point, j) => (j === pointIndex ? { ...point, [field]: value } : point))
            }
          : metric
      )
    }));
  }

  function removeChartPoint(metricIndex, pointIndex) {
    setChartForm((current) => ({
      ...current,
      metrics: current.metrics.map((metric, i) =>
        i === metricIndex ? { ...metric, points: metric.points.filter((_, j) => j !== pointIndex) } : metric
      )
    }));
  }

  async function saveChart(event) {
    event.preventDefault();
    setChartStatus('');
    setChartSaving(true);
    setChartFailed(false);
    if (!chartForm.clientId) {
      setChartStatus(t('admin.chartSelectRequired'));
      setChartSaving(false);
      return;
    }
    if (!db) {
      setChartStatus(t('checkout.notConfigured'));
      setChartSaving(false);
      return;
    }
    const metrics = chartForm.metrics
      .map((metric, index) => normalizeChartMetric(metric, index, t))
      .filter((metric) => metric.points.length > 0);
    if (metrics.length === 0) {
      setChartStatus(t('admin.chartNeedsData'));
      setChartSaving(false);
      return;
    }
    const selectedClient = clients.find((client) => client.id === chartForm.clientId);
    try {
      await setDoc(
        doc(db, 'progressCharts', chartForm.clientId),
        {
          clientId: chartForm.clientId,
          clientName: selectedClient?.displayName || selectedClient?.email || '',
          title: chartForm.title || t('admin.chartDefaultTitle'),
          metrics,
          updatedAt: serverTimestamp()
        },
        { merge: true }
      );
      setChartForm((current) => ({ ...current, title: current.title || t('admin.chartDefaultTitle'), metrics }));
      setChartStatus(t('admin.chartSavedFor', 'Chart saved for client.'));
    } catch (error) {
      setChartFailed(true);
      setChartStatus(`${t('admin.saveFailed')} ${error?.message || ''}`.trim());
    } finally {
      setChartSaving(false);
    }
  }

  async function approveAccount(client) {
    if (!db || !client?.id) return;
    await updateDoc(doc(db, 'users', client.id), { accountApproved: true, updatedAt: serverTimestamp() });
    setClients((current) => current.map((item) => (item.id === client.id ? { ...item, accountApproved: true } : item)));
    await notifyClientSafely({
      id: `account_approved_${client.id}`,
      type: 'reservation',
      title: t('admin.notifications.accountApprovedTitle', 'Account approved'),
      body: t('admin.notifications.accountApprovedBody', 'Your account was approved. Choose your package and submit payment to continue.'),
      recipientType: 'client',
      recipientId: client.id,
      actionType: 'nav_tab',
      actionTarget: 'overview'
    });
  }

  async function activateClient(client) {
    if (!db) return;
    await updateDoc(doc(db, 'users', client.id), { subscriptionStatus: 'active', accountApproved: true, updatedAt: serverTimestamp() });
    setClients((current) => current.map((item) => (item.id === client.id ? { ...item, subscriptionStatus: 'active', accountApproved: true } : item)));
    await notifyClientSafely({
      id: `sub_active_${client.id}_direct`,
      type: 'reservation',
      title: t('admin.notifications.subscriptionActiveTitle', 'Subscription activated'),
      body: t('admin.notifications.subscriptionActiveBody', 'Your coaching subscription is now active. Open your dashboard to start.'),
      recipientType: 'client',
      recipientId: client.id,
      actionType: 'nav_tab',
      actionTarget: 'overview'
    });
  }

  async function pauseClient(client) {
    if (!db) return;
    await updateDoc(doc(db, 'users', client.id), { subscriptionStatus: 'paused', updatedAt: serverTimestamp() });
    setClients((current) => current.map((item) => (item.id === client.id ? { ...item, subscriptionStatus: 'paused' } : item)));
  }

  async function removeClient(client) {
    if (!db) return;
    if (!window.confirm(t('admin.confirmRemove'))) return;
    await deleteDoc(doc(db, 'users', client.id));
    setClients((current) => current.filter((item) => item.id !== client.id));
  }

  const [clientSearchTerm, setClientSearchTerm] = useState('');
  const [clientStatusFilter, setClientStatusFilter] = useState('all');
  const [clientPackageFilter, setClientPackageFilter] = useState('all');
  const [reservationSearchTerm, setReservationSearchTerm] = useState('');

  const pendingReservations = reservations.filter((r) => r.status === 'pending');
  const pendingProposedPlans = adminProposedPlans.filter((p) => p.status === 'pending');
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  const sixtyDaysAgo = new Date();
  sixtyDaysAgo.setDate(sixtyDaysAgo.getDate() - 60);
  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
  const newClients = clients.filter((c) => c.createdAt?.seconds && new Date(c.createdAt.seconds * 1000) > thirtyDaysAgo);
  const prevNewClients = clients.filter((c) => {
    if (!c.createdAt?.seconds) return false;
    const joined = new Date(c.createdAt.seconds * 1000);
    return joined <= thirtyDaysAgo && joined > sixtyDaysAgo;
  });
  const weekReservations = reservations.filter((r) => r.createdAt?.seconds && new Date(r.createdAt.seconds * 1000) > sevenDaysAgo);
  const filteredReservations = reservations.filter((reservation) => {
    const term = reservationSearchTerm.toLowerCase().trim();
    if (!term) return true;
    const haystack = `${reservation.name || ''} ${reservation.contact || ''} ${reservation.packageId || ''} ${reservation.status || ''}`.toLowerCase();
    return haystack.includes(term);
  });
  const activeClients = clients.filter((c) => c.subscriptionStatus === 'active');
  const expiredClients = clients.filter((c) => c.subscriptionStatus === 'paused' || c.subscriptionStatus === 'expired');

  const filteredClients = clients.filter((client) => {
    const nameEmail = `${client.displayName || ''} ${client.email || ''}`.toLowerCase();
    const matchesSearch = !clientSearchTerm || nameEmail.includes(clientSearchTerm.toLowerCase().trim());
    const matchesStatus = clientStatusFilter === 'all' || (client.subscriptionStatus || 'pending') === clientStatusFilter;
    const matchesPackage = clientPackageFilter === 'all' || client.packageId === clientPackageFilter;
    return matchesSearch && matchesStatus && matchesPackage;
  });

  const statusRank = (client) => {
    if (client.accountApproved === false) return 0;
    const sub = client.subscriptionStatus || 'pending';
    if (sub === 'pending') return 1;
    if (sub === 'active') return 2;
    return 3;
  };
  const sortedClients = [...filteredClients].sort((a, b) => statusRank(a) - statusRank(b));
  const pendingClientsCount = clients.filter((c) => c.accountApproved === false || (c.accountApproved !== false && (c.subscriptionStatus || 'pending') === 'pending')).length;
  const pendingAccountClients = clients.filter((c) => c.accountApproved === false);

  const docTime = (item) => item?.createdAt?.seconds || 0;
  const recentActivity = [
    ...reservations.map((r) => ({ key: `res-${r.id}`, time: docTime(r), kind: 'reservation', title: `${t('admin.requestsInbox.types.reservation', 'Package Reservation')}: ${r.name || t('admin.unknownClient')}`, body: `${r.packageId?.toUpperCase()} · ${r.status}`, tab: 'subscriptions' })),
    ...adminProposedPlans.map((p) => ({ key: `plan-${p.id}`, time: docTime(p), kind: 'plan', title: `${t('admin.requestsInbox.types.proposed_plan', 'Meal Plan Variation Request')}: ${p.userName || 'Client'}`, body: `${p.status}`, tab: 'requests' })),
    ...clients.map((c) => ({ key: `client-${c.id}`, time: docTime(c), kind: 'client', title: `${t('admin.clientMgmt.title', 'Client Directory')}: ${c.displayName || c.email || t('admin.unknownClient')}`, body: `${c.subscriptionStatus || 'pending'}`, tab: 'clients', clientId: c.id }))
  ].sort((a, b) => b.time - a.time).slice(0, 5);

  const [notifications, setNotifications] = useState([]);
  const [readNotificationIds, setReadNotificationIds] = useState(() => {
    try {
      return JSON.parse(localStorage.getItem('elevate-admin-read-notifs') || '[]');
    } catch {
      return [];
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('elevate-admin-read-notifs', JSON.stringify(readNotificationIds));
    } catch (e) {
      console.warn('Could not save read notification state', e);
    }
  }, [readNotificationIds]);

  // Derived Admin Notifications from real-time state events
  useEffect(() => {
    const derived = [];
    reservations.filter((r) => r.status === 'pending').forEach((res) => {
      derived.push({
        id: `res-${res.id}`,
        type: 'reservation',
        title: `${t('admin.requestsInbox.types.reservation', 'Package Reservation')}: ${res.name || 'Client'}`,
        body: `${res.packageId?.toUpperCase()} package requested via ${res.paymentMethod?.toUpperCase()}`,
        time: res.createdAt?.seconds ? new Date(res.createdAt.seconds * 1000).toLocaleString() : 'Recently',
        targetTab: 'subscriptions'
      });
    });
    adminProposedPlans.filter((p) => p.status === 'pending').forEach((plan) => {
      derived.push({
        id: `plan-${plan.id}`,
        type: 'proposed_plan',
        title: `${t('admin.requestsInbox.types.proposed_plan', 'Meal Plan Request')}: ${plan.userName || 'Client'}`,
        body: plan.body ? `${plan.body.substring(0, 70)}...` : 'Proposed meal modifications',
        time: plan.createdAt?.seconds ? new Date(plan.createdAt.seconds * 1000).toLocaleString() : 'Recently',
        targetTab: 'requests'
      });
    });
    const subThirtyDaysAgo = new Date();
    subThirtyDaysAgo.setDate(subThirtyDaysAgo.getDate() - 30);
    clients.filter((c) => c.createdAt?.seconds && new Date(c.createdAt.seconds * 1000) > subThirtyDaysAgo).forEach((client) => {
      derived.push({
        id: `client-${client.id}`,
        type: 'new_client',
        title: `New Client Registration: ${client.displayName || client.email}`,
        body: `Registered with status ${client.subscriptionStatus || 'pending'}`,
        time: client.createdAt?.seconds ? new Date(client.createdAt.seconds * 1000).toLocaleString() : 'Recently',
        targetTab: 'clients'
      });
    });
    setNotifications(derived);
  }, [reservations, adminProposedPlans, clients, t]);

  const unreadNotifications = notifications.filter((n) => !readNotificationIds.includes(n.id));

  const navTabs = [
    ['overview', t('admin.nav.overview', 'Overview'), <LayoutDashboard key="ov" size={16} />, 'var(--brass)'],
    ['website', t('admin.nav.website', 'Website / CMS'), <Globe2 key="web" size={16} />, 'var(--moss)'],
    ['clients', t('admin.nav.clients', 'Clients'), <UserRound key="cl" size={16} />, 'var(--plum)'],
    ['subscriptions', t('admin.nav.subscriptions', 'Subscriptions'), <CircleDollarSign key="sub" size={16} />, 'var(--tab-info)'],
    ['nutrition', t('admin.nav.nutrition', 'Plans'), <Apple key="nu" size={16} />, 'var(--danger)'],
    ['progress', t('admin.nav.progress', 'Coach Metrics'), <BarChart3 key="pr" size={16} />, 'var(--brass)'],
    ['videos', t('admin.nav.videos', 'Videos / Media'), <Video key="vid" size={16} />, 'var(--moss)'],
    ['requests', t('admin.nav.requests', 'Requests / Inbox'), <Send key="req" size={16} />, 'var(--plum)'],
    ['notifications', t('admin.nav.notifications', 'Notifications'), <Sparkles key="notif" size={16} />, 'var(--tab-info)'],
    ['settings', t('admin.nav.settings', 'Settings'), <Bot key="st" size={16} />, 'var(--danger)']
  ];

  if (!isAdmin) {
    return (
      <main className="section admin-view">
        <div className="guard-panel">
          <Shield size={30} />
          <h1>{t('admin.title')}</h1>
          <p>{t('admin.guard')}</p>
        </div>
      </main>
    );
  }

  return (
    <main className="admin-page admin-view">
      <div className="admin-layout">
      <header className="admin-header">
      <button className="back-link" type="button" onClick={() => onGo('home')}>
        <ArrowLeft size={16} />
        {t('dashboard.backHome')}
      </button>
      <div className="admin-title-row">
        <div>
          <p className="eyebrow">Elevate with Malek</p>
          <h1>{t('admin.title', 'Admin Control Center')}</h1>
          <p className="admin-subtitle">{t('admin.subtitle', 'Complete management and oversight for clients, content, subscriptions, and AI coaching.')}</p>
        </div>
        <span className="subscription-pill active">{language.toUpperCase()}</span>
      </div>
      </header>

      <nav className="admin-nav dashboard-tabs-bar admin-nav-bar discrete-tabs" aria-label="Admin Sections">
        {navTabs.map(([key, label, icon, accent]) => {
          const isActive = adminTab === key;
          return (
            <button
              key={key}
              type="button"
              className={`tab-btn ${isActive ? 'active' : ''}`}
              style={{ '--tab-accent': accent }}
              onClick={() => setAdminTab(key)}
            >
              {icon}
              <span className="tab-label">
                {label}
                {isActive && <span className="tab-shine" aria-hidden="true" />}
              </span>
              {key === 'requests' && (pendingReservations.length + pendingProposedPlans.length > 0) && (
                <span className="nav-badge">{pendingReservations.length + pendingProposedPlans.length}</span>
              )}
            </button>
          );
        })}
      </nav>

      <section className="admin-section" aria-label={navTabs.find(([key]) => key === adminTab)?.[1] || 'Admin section'}>
        <div className="admin-section-head">
          <p className="eyebrow">{t('admin.title', 'Admin Control Center')}</p>
          <h2>{navTabs.find(([key]) => key === adminTab)?.[1]}</h2>
        </div>

      {adminTab === 'overview' && (
        <div className="admin-grid">
          <div className="overview-summary-grid">
            <div className="summary-card">
              <div className="summary-card-icon"><UserRound size={20} /></div>
              <div className="summary-card-content">
                <span className="summary-label">{t('admin.overview.totalClients', 'Total Clients')}</span>
                <strong>{clients.length}</strong>
                <span className="summary-sub">{newClients.length} {t('admin.overview.newClients', 'New in last 30d')}</span>
                <TrendBadge current={newClients.length} previous={prevNewClients.length} t={t} />
              </div>
            </div>

            <div className="summary-card">
              <div className="summary-card-icon"><CircleDollarSign size={20} /></div>
              <div className="summary-card-content">
                <span className="summary-label">{t('admin.overview.pendingApprovals', 'Pending Approvals')}</span>
                <strong>{pendingReservations.length}</strong>
                <span className="summary-sub">
                  {t('admin.overview.recentPurchases', 'Awaiting payment verification')}
                  {weekReservations.length > 0 ? ` · ${weekReservations.length} ${t('admin.overview.submitted7d', 'submitted in the last 7 days')}` : ''}
                </span>
              </div>
            </div>

            <div className="summary-card">
              <div className="summary-card-icon"><Apple size={20} /></div>
              <div className="summary-card-content">
                <span className="summary-label">{t('admin.overview.pendingRequests', 'Pending Plan Proposals')}</span>
                <strong>{pendingProposedPlans.length}</strong>
                <span className="summary-sub">{t('admin.overview.recentPlanRequests', 'Requires meal plan review')}</span>
              </div>
            </div>

            <div className="summary-card">
              <div className="summary-card-icon"><Shield size={20} /></div>
              <div className="summary-card-content">
                <span className="summary-label">{t('admin.overview.activeSubscriptions', 'Active Subscriptions')}</span>
                <strong>{activeClients.length}</strong>
                <span className="summary-sub">{expiredClients.length} {t('admin.overview.expiredSubscriptions', 'Expired / Paused')}</span>
              </div>
            </div>

            <div className="summary-card">
              <div className="summary-card-icon"><UserRound size={20} /></div>
              <div className="summary-card-content">
                <span className="summary-label">{t('admin.overview.pendingAccounts', 'Accounts Awaiting Approval')}</span>
                <strong>{pendingAccountClients.length}</strong>
                <span className="summary-sub">{t('admin.overview.pendingAccountsHint', 'Approve accounts so clients can subscribe')}</span>
              </div>
            </div>

            <div className="summary-card">
              <div className="summary-card-icon"><Sparkles size={20} /></div>
              <div className="summary-card-content">
                <span className="summary-label">{t('admin.overview.unreadNotifications', 'Unread Notifications')}</span>
                <strong>{adminUnreadCount}</strong>
                <span className="summary-sub">{t('admin.overview.unreadNotificationsHint', 'Across all admin events')}</span>
              </div>
            </div>
          </div>

          <section className="tool-panel wide">
            <div className="panel-title">
              <Info size={20} className="text-accent" />
              <h2>{t('admin.overview.attentionTitle', 'What needs your attention right now?')}</h2>
            </div>
            {pendingReservations.length === 0 && pendingProposedPlans.length === 0 && pendingAccountClients.length === 0 ? (
              <div className="empty-state-box">
                <Check size={32} />
                <p>{t('admin.overview.noAlerts', 'All caught up! No urgent pending actions requiring your attention.')}</p>
              </div>
            ) : (
              <div className="urgent-alerts-list">
                {pendingAccountClients.slice(0, 5).map((client) => (
                  <div key={client.id} className="urgent-alert-item">
                    <div className="alert-badge plan"><UserRound size={16} /></div>
                    <div className="alert-details">
                      <strong>{t('admin.overview.newAccountTitle', 'New Account Registration')}: {client.displayName || client.email || t('admin.unknownClient')}</strong>
                      <p>{client.email || ''}</p>
                    </div>
                    <button
                      type="button"
                      className="primary-action compact"
                      onClick={() => {
                        setSelectedClientId(client.id);
                        loadClientPlan(client.id);
                        loadClientChart(client.id);
                        loadClientPhotos(client.id);
                        setAdminTab('clients');
                      }}
                    >
                      {t('admin.overview.reviewAccount', 'Review Account')}
                    </button>
                  </div>
                ))}
                {pendingReservations.map((res) => (
                  <div key={res.id} className="urgent-alert-item">
                    <div className="alert-badge reservation"><CircleDollarSign size={16} /></div>
                    <div className="alert-details">
                      <strong>New Package Reservation: {res.name || t('admin.unknownClient')}</strong>
                      <p>{res.packageId?.toUpperCase()} · Payment via {res.paymentMethod?.toUpperCase()}</p>
                    </div>
                    <button type="button" className="primary-action compact" onClick={() => setAdminTab('subscriptions')}>
                      Review Reservation
                    </button>
                  </div>
                ))}
                {pendingProposedPlans.map((plan) => (
                  <div key={plan.id} className="urgent-alert-item">
                    <div className="alert-badge plan"><Apple size={16} /></div>
                    <div className="alert-details">
                      <strong>Meal Plan Variation Request: {plan.userName || 'Client'}</strong>
                      <p>{plan.body ? `${plan.body.substring(0, 80)}...` : 'Proposed meal changes'}</p>
                    </div>
                    <button type="button" className="primary-action compact" onClick={() => setAdminTab('requests')}>
                      Review Proposal
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          <section className="tool-panel wide">
            <div className="panel-title">
              <Activity size={20} />
              <h2>{t('admin.overview.recentActivity', 'Recent activity')}</h2>
            </div>
            {recentActivity.length === 0 ? (
              <p className="admin-hint">{t('admin.overview.noActivity', 'No activity yet. New registrations, reservations, and requests will appear here.')}</p>
            ) : (
              <div className="urgent-alerts-list">
                {recentActivity.map((item) => (
                  <div key={item.key} className="urgent-alert-item read">
                    <div className={`alert-badge ${item.kind === 'reservation' ? 'reservation' : item.kind === 'plan' ? 'plan' : ''}`}>
                      {item.kind === 'reservation' ? <CircleDollarSign size={16} /> : item.kind === 'plan' ? <Apple size={16} /> : <UserRound size={16} />}
                    </div>
                    <div className="alert-details">
                      <strong>{item.title}</strong>
                      <p>{item.body}</p>
                    </div>
                    <button
                      type="button"
                      className="switch-button"
                      onClick={() => {
                        if (item.clientId) {
                          setSelectedClientId(item.clientId);
                          loadClientPlan(item.clientId);
                          loadClientChart(item.clientId);
                          loadClientPhotos(item.clientId);
                        }
                        setAdminTab(item.tab);
                      }}
                    >
                      {t('admin.overview.viewDetails', 'View')}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {adminTab === 'clients' && selectedClientId && (
        <div className="admin-grid">
          <button
            type="button"
            className="back-link"
            onClick={() => setSelectedClientId(null)}
          >
            <ArrowLeft size={16} /> {t('admin.clientMgmt.title', 'Back to Client Directory')}
          </button>

          {(() => {
            const clientObj = clients.find((c) => c.id === selectedClientId) || { id: selectedClientId, displayName: 'Client' };
            return (
              <div className="client-detail-container">
                <div className="dashboard-heading">
                  <div>
                    <p className="eyebrow">{clientObj.email || 'Client File'}</p>
                    <h1>{clientObj.displayName || t('admin.unknownClient')}</h1>
                  </div>
                  <span className={`subscription-pill ${clientObj.subscriptionStatus === 'active' ? 'active' : ''}`}>
                    {t(`admin.status.${clientObj.subscriptionStatus || 'pending'}`)}
                  </span>
                </div>

                {clientObj.accountApproved === false ? (
                  <section className="tool-panel wide">
                    <div className="panel-title">
                      <Lock size={20} />
                      <h2>{t('admin.clientMgmt.pendingAccountTitle', 'Account pending approval')}</h2>
                    </div>
                    <p className="admin-hint">{t('admin.clientMgmt.pendingAccountHint', 'This account cannot access packages or the dashboard yet. Review the file, then approve the account so the client can choose a package and pay.')}</p>
                    <div className="result-slot-actions">
                      <button className="primary-action compact" type="button" onClick={() => approveAccount(clientObj)}>
                        <UserCheck size={16} />
                        {t('admin.approveAccount', 'Approve account')}
                      </button>
                    </div>
                  </section>
                ) : clientObj.subscriptionStatus !== 'active' ? (
                  <section className="tool-panel wide">
                    <div className="panel-title">
                      <Lock size={20} />
                      <h2>{t('admin.clientMgmt.pendingApprovalTitle', 'Pending approval')}</h2>
                    </div>
                    <p className="admin-hint">{t('admin.clientMgmt.pendingApprovalHint', 'This client cannot access the full dashboard yet. Prepare their profile, targets, nutrition plan, and package below, then approve. Everything prepared appears immediately after approval — nothing needs re-entering.')}</p>
                    <div className="result-slot-actions">
                      <button className="primary-action compact" type="button" onClick={() => activateClient(clientObj)}>
                        <Check size={16} />
                        {t('admin.activate', 'Approve client')}
                      </button>
                    </div>
                  </section>
                ) : null}

                <nav className="dashboard-tabs-bar sub-tabs-bar" aria-label="Client Detail Sections">
                  {[
                    ['overview', t('admin.clientMgmt.detailTabs.overview', 'Overview')],
                    ['subscription', t('admin.clientMgmt.detailTabs.subscription', 'Subscription & Package')],
                    ['profile', t('admin.clientMgmt.detailTabs.profile', 'Profile & Assessment')],
                    ['nutrition', t('admin.clientMgmt.detailTabs.nutrition', 'Plan & Targets')],
                    ['dailyTracking', t('admin.clientMgmt.detailTabs.dailyTracking', 'Daily Logs')],
                    ['files', t('admin.clientMgmt.detailTabs.files', 'Files & Media')],
                    ['progress', t('admin.clientMgmt.detailTabs.progress', 'Progress & Check-ins')],
                    ['beforeAfter', t('admin.clientMgmt.detailTabs.beforeAfter', 'Photos')],
                    ['workout', t('admin.clientMgmt.detailTabs.workout', 'Workout')],
                    ['aiCoach', t('admin.clientMgmt.detailTabs.aiCoach', 'AI Coach Settings')]
                  ].map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={`tab-btn ${clientDetailTab === key ? 'active' : ''}`}
                      onClick={() => setClientDetailTab(key)}
                    >
                      <span>{label}</span>
                    </button>
                  ))}
                </nav>

                {clientDetailTab === 'overview' && (
                  <>
                  <section className="tool-panel wide">
                    <div className="panel-title">
                      <UserRound size={20} />
                      <h2>Client Summary</h2>
                    </div>
                    <div className="overview-summary-grid">
                      <div className="summary-card">
                        <span className="summary-label">Name & Email</span>
                        <strong>{clientObj.displayName}</strong>
                        <span className="summary-sub">{clientObj.email}</span>
                      </div>
                      <div className="summary-card">
                        <span className="summary-label">Current Active Package</span>
                        <strong>{clientObj.packageId ? clientObj.packageId.toUpperCase() : 'MOMENTUM'}</strong>
                        <span className="summary-sub">Status: {clientObj.subscriptionStatus || 'pending'}</span>
                      </div>
                      <div className="summary-card">
                        <span className="summary-label">Target Calories</span>
                        <strong>{clientObj.targetCaloriesMin || 1800} - {clientObj.targetCaloriesMax || 2200} kcal</strong>
                        <span className="summary-sub">Protein: {clientObj.targetProteinMin || 140} - {clientObj.targetProteinMax || 180}g</span>
                      </div>
                    </div>
                  </section>
                  <section className="tool-panel wide">
                    <div className="panel-title">
                      <ImageUp size={20} />
                      <h2>{t('admin.clientMgmt.assessmentPhotosTitle', 'Physical Assessment Photos')}</h2>
                    </div>
                    {clientObj.assessmentFrontPhoto || clientObj.assessmentSidePhoto ? (
                      <div className="result-slot-previews">
                        <div>
                          <p className="result-slot-title">{t('onboarding.frontPhoto', 'Front photo')}</p>
                          <div className="result-slot-preview">
                            {clientObj.assessmentFrontPhoto ? (
                              <button type="button" className="preview-thumb-button" onClick={() => setAssessmentPreview(clientObj.assessmentFrontPhoto)} aria-label={t('onboarding.frontPhoto', 'Front photo')}>
                                <img src={clientObj.assessmentFrontPhoto} alt={t('onboarding.frontPhoto', 'Front photo')} loading="lazy" decoding="async" />
                              </button>
                            ) : (
                              <span>{t('dashboard.nutrition.noPlanAssigned', 'Not provided yet.')}</span>
                            )}
                          </div>
                        </div>
                        <div>
                          <p className="result-slot-title">{t('onboarding.sidePhoto', 'Side photo')}</p>
                          <div className="result-slot-preview">
                            {clientObj.assessmentSidePhoto ? (
                              <button type="button" className="preview-thumb-button" onClick={() => setAssessmentPreview(clientObj.assessmentSidePhoto)} aria-label={t('onboarding.sidePhoto', 'Side photo')}>
                                <img src={clientObj.assessmentSidePhoto} alt={t('onboarding.sidePhoto', 'Side photo')} loading="lazy" decoding="async" />
                              </button>
                            ) : (
                              <span>{t('dashboard.nutrition.noPlanAssigned', 'Not provided yet.')}</span>
                            )}
                          </div>
                        </div>
                      </div>
                    ) : (
                      <div className="empty-state-box">
                        <ImageUp size={32} />
                        <p>{t('admin.clientMgmt.noAssessmentPhotos', 'No assessment photos uploaded yet. They appear here once the client completes onboarding.')}</p>
                      </div>
                    )}
                  </section>
                  </>
                )}

                {clientDetailTab === 'subscription' && (
                  <ClientSubscriptionDetailSection
                    clientObj={clientObj}
                    db={db}
                    language={language}
                    overrides={overrides}
                    setClients={setClients}
                    t={t}
                    user={user}
                  />
                )}

                {clientDetailTab === 'profile' && (
                  <section className="tool-panel wide">
                    <div className="panel-title">
                      <UserRound size={20} />
                      <h2>{t('admin.clientMgmt.detailTabs.profile', 'Profile & Assessment')}</h2>
                    </div>
                    <form
                      className="admin-form"
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!db || !selectedClientId) return;
                        setProfileSaving(true);
                        setProfileFailed(false);
                        try {
                          const fd = new FormData(e.target);
                          const updates = {
                            displayName: fd.get('displayName'),
                            age: Number(fd.get('age')),
                            gender: fd.get('gender'),
                            height: Number(fd.get('height')),
                            weight: Number(fd.get('weight')),
                            targetWeight: Number(fd.get('targetWeight')),
                            mainGoal: fd.get('mainGoal'),
                            updatedAt: serverTimestamp()
                          };
                          await setDoc(doc(db, 'users', selectedClientId), updates, { merge: true });
                          setClients((prev) => prev.map((c) => (c.id === selectedClientId ? { ...c, ...updates } : c)));
                          setStatus(t('admin.saved'));
                        } catch (err) {
                          setProfileFailed(true);
                          setStatus(`${t('admin.saveFailed', 'Failed to save.')} ${err?.message || ''}`.trim());
                        } finally {
                          setProfileSaving(false);
                        }
                      }}
                    >
                      <label>
                        Client Name
                        <input name="displayName" defaultValue={clientObj.displayName || ''} required />
                      </label>
                      <label>
                        Age
                        <input name="age" type="number" defaultValue={clientObj.age || 25} />
                      </label>
                      <label>
                        Gender
                        <select name="gender" defaultValue={clientObj.gender || 'm'}>
                          <option value="m">Male</option>
                          <option value="f">Female</option>
                        </select>
                      </label>
                      <label>
                        Height (cm)
                        <input name="height" type="number" defaultValue={clientObj.height || 170} />
                      </label>
                      <label>
                        Weight (kg)
                        <input name="weight" type="number" defaultValue={clientObj.weight || 70} />
                      </label>
                      <label>
                        Target Weight (kg)
                        <input name="targetWeight" type="number" defaultValue={clientObj.targetWeight || 70} />
                      </label>
                      <label>
                        Main Goal
                        <select name="mainGoal" defaultValue={clientObj.mainGoal || 'lose_fat'}>
                          <option value="lose_fat">Lose Fat</option>
                          <option value="maintain">Maintain</option>
                          <option value="build_muscle">Build Muscle</option>
                        </select>
                      </label>
                      <SaveButton
                        saving={profileSaving}
                        failed={profileFailed}
                        idleText={t('admin.save', 'Save')}
                        savedText={t('admin.savedLabel', 'Saved')}
                      />
                    </form>
                  </section>
                )}

                {clientDetailTab === 'nutrition' && (
                  <section className="tool-panel wide">
                    <div className="panel-title">
                      <Apple size={20} />
                      <h2>{t('admin.clientMgmt.detailTabs.nutrition', 'Plan & Targets')}</h2>
                    </div>
                    <div className="overview-summary-grid">
                      <div className="summary-card">
                        <div className="summary-card-icon"><Flame size={20} /></div>
                        <div className="summary-card-content">
                          <span className="summary-label">{t('onboarding.calorieTargetLabel', 'Daily Calorie Target')}</span>
                          <strong>{clientObj.targetCaloriesMin || 1800} - {clientObj.targetCaloriesMax || 2200} kcal</strong>
                        </div>
                      </div>
                      <div className="summary-card">
                        <div className="summary-card-icon"><Utensils size={20} /></div>
                        <div className="summary-card-content">
                          <span className="summary-label">{t('onboarding.proteinTargetLabel', 'Protein Goal')}</span>
                          <strong>{clientObj.targetProteinMin || 140} - {clientObj.targetProteinMax || 180} g</strong>
                        </div>
                      </div>
                      <div className="summary-card">
                        <div className="summary-card-icon"><Droplets size={20} /></div>
                        <div className="summary-card-content">
                          <span className="summary-label">{t('dashboard.tracking.targetWater', 'Target water')}</span>
                          <strong>12 Cups (3.0 L)</strong>
                        </div>
                      </div>
                    </div>
                    <form
                      key={`targets-${selectedClientId}`}
                      className="admin-form"
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!db || !selectedClientId) return;
                        setProfileSaving(true);
                        setProfileFailed(false);
                        try {
                          const fd = new FormData(e.target);
                          const num = (field, fallback) => {
                            const value = Number(fd.get(field));
                            return Number.isFinite(value) && value >= 0 ? Math.round(value) : fallback;
                          };
                          const updates = {
                            targetCaloriesMin: num('targetCaloriesMin', clientObj.targetCaloriesMin || 1800),
                            targetCaloriesMax: num('targetCaloriesMax', clientObj.targetCaloriesMax || 2200),
                            targetProteinMin: num('targetProteinMin', clientObj.targetProteinMin || 140),
                            targetProteinMax: num('targetProteinMax', clientObj.targetProteinMax || 180),
                            updatedAt: serverTimestamp()
                          };
                          if (updates.targetCaloriesMax < updates.targetCaloriesMin) updates.targetCaloriesMax = updates.targetCaloriesMin;
                          if (updates.targetProteinMax < updates.targetProteinMin) updates.targetProteinMax = updates.targetProteinMin;
                          await setDoc(doc(db, 'users', selectedClientId), updates, { merge: true });
                          setClients((prev) => prev.map((c) => (c.id === selectedClientId ? { ...c, ...updates } : c)));
                          setStatus(t('admin.saved'));
                        } catch (err) {
                          setProfileFailed(true);
                          setStatus(`${t('admin.saveFailed', 'Failed to save.')} ${err?.message || ''}`.trim());
                        } finally {
                          setProfileSaving(false);
                        }
                      }}
                    >
                      <div className="panel-title">
                        <Target size={20} />
                        <h2>{t('admin.editTargetsTitle', 'Edit targets')}</h2>
                      </div>
                      <p className="admin-hint">{t('admin.editTargetsHint', 'Manual override — these values replace the auto-calculated targets everywhere (dashboard, daily tracking, activity). The client sees them on next refresh.')}</p>
                      <div className="metric-editor-fields">
                        <label>
                          {t('admin.targetCaloriesMinLabel', 'Calories min (kcal)')}
                          <input name="targetCaloriesMin" type="number" min={0} defaultValue={clientObj.targetCaloriesMin || 1800} />
                        </label>
                        <label>
                          {t('admin.targetCaloriesMaxLabel', 'Calories max (kcal)')}
                          <input name="targetCaloriesMax" type="number" min={0} defaultValue={clientObj.targetCaloriesMax || 2200} />
                        </label>
                        <label>
                          {t('admin.targetProteinMinLabel', 'Protein min (g)')}
                          <input name="targetProteinMin" type="number" min={0} defaultValue={clientObj.targetProteinMin || 140} />
                        </label>
                        <label>
                          {t('admin.targetProteinMaxLabel', 'Protein max (g)')}
                          <input name="targetProteinMax" type="number" min={0} defaultValue={clientObj.targetProteinMax || 180} />
                        </label>
                      </div>
                      <SaveButton
                        saving={profileSaving}
                        failed={profileFailed}
                        idleText={t('admin.save', 'Save')}
                        savedText={t('admin.savedLabel', 'Saved')}
                      />
                    </form>
                    <div className="panel-title">
                      <h2>{t('admin.clientMgmt.currentPlanTitle', 'Current plan')}</h2>
                    </div>
                    {(nutritionForm.meals || []).length > 0 || nutritionForm.body ? (
                      <div className="assigned-plan-display">
                        {(nutritionForm.meals || []).length > 0 && (
                          <AssignedPlanMeals meals={nutritionForm.meals || []} t={t} />
                        )}
                        {nutritionForm.body && (
                          <pre className="markdown-plan-text">{nutritionForm.body}</pre>
                        )}
                      </div>
                    ) : (
                      <div className="empty-state-box">
                        <Apple size={32} />
                        <p>{t('dashboard.nutrition.noPlanAssigned', 'No active meal plan assigned yet. Coach Malek will publish your custom plan shortly!')}</p>
                      </div>
                    )}
                    <p className="admin-hint">{t('admin.nutritionPlan.clientEditHint', 'Adjust this client plan below. The global food library lives in Plans — new foods added there are immediately available here.')}</p>
                    <form className="admin-form" onSubmit={saveNutritionPlan}>
                      <PlanMealBuilder
                        foods={foods}
                        meals={nutritionForm.meals || []}
                        onAddMeal={addPlanMeal}
                        onUpdateMeal={updatePlanMeal}
                        onRemoveMeal={removePlanMeal}
                        onAddItem={(mealId) => addPlanMealItem(mealId)}
                        onAddLibraryItem={(mealId, food) => addPlanMealItem(mealId, food)}
                        onAddItemsFromLines={addMealItemsFromLines}
                        onUpdateItem={updatePlanMealItem}
                        onRemoveItem={removePlanMealItem}
                        t={t}
                      />
                      <textarea
                        placeholder={t('admin.nutritionPlaceholder')}
                        value={nutritionForm.body}
                        onChange={(event) => setNutritionForm((current) => ({ ...current, clientId: selectedClientId, body: event.target.value }))}
                        rows={8}
                      />
                      <div className="result-slot-actions">
                        <SaveButton
                          saving={nutritionSaving}
                          failed={nutritionFailed}
                          idleText={t('admin.save', 'Save')}
                          savedText={t('admin.savedLabel', 'Saved')}
                        />
                        <button className="icon-button danger" type="button" onClick={clearNutritionPlan} title={t('admin.clearPlan')}>
                          <Trash2 size={16} />
                        </button>
                  <button className="switch-button" type="button" onClick={saveNewItemsToLibrary} disabled={planLibSaving}>
                    <Plus size={16} />
                    {planLibSaving
                      ? t('admin.nutritionPlan.saving', 'Saving…')
                      : t('admin.nutritionPlan.saveToLibrary', 'Save new items to library')}
                  </button>
                </div>
                {planParseStatus && <p className="form-status">{planParseStatus}</p>}
                {nutritionStatus && <p className="form-status">{nutritionStatus}</p>}
                    </form>
                  </section>
                )}

                {clientDetailTab === 'dailyTracking' && (
                  <div className="admin-grid">
                    <section className="tool-panel wide admin-context-note">
                      <div className="panel-title">
                        <Info size={20} />
                        <h2>{t('admin.clientMgmt.dailyLogsTitle', 'Client daily logs')}</h2>
                      </div>
                      <p className="admin-hint">{t('admin.clientMgmt.dailyLogsHint', 'Use this area to review the client log flow. Admin editing permissions have not been changed.')}</p>
                    </section>
                    <section className="tool-panel wide">
                      <div className="panel-title">
                        <Calendar size={20} />
                        <h2>{t('admin.dailyActivity.title', 'Recent daily activity')}</h2>
                      </div>
                      <p className="admin-hint">{t('admin.dailyActivity.hint', 'Latest two days only. Older records stay saved for history and progress.')}</p>
                      <TwoDayActivityView
                        loading={dailyActivity.loading}
                        meals={nutritionForm.meals || []}
                        t={t}
                        targets={{
                          calories: clientObj.targetCaloriesMin || 1800,
                          protein: clientObj.targetProteinMin || 140,
                          water: 12
                        }}
                        today={dailyActivity.today}
                        todayStr={dailyActivity.todayStr}
                        yesterday={dailyActivity.yesterday}
                        yesterdayStr={dailyActivity.yesterdayStr}
                      />
                    </section>
                    <DailyTrackerComponent db={db} profile={clientObj} readOnly t={t} user={{ uid: selectedClientId }} />
                  </div>
                )}

                {clientDetailTab === 'files' && (
                  <div className="admin-grid">
                    <section className="tool-panel wide">
                      <div className="panel-title">
                        <FileText size={20} />
                        <h2>{t('admin.clientMgmt.detailTabs.files', 'Files & Media')}</h2>
                      </div>
                      <p className="admin-hint">{t('admin.files.adminHint', 'Files uploaded here are visible only to this client in their dashboard.')}</p>
                      {filesLoading ? (
                        <p className="admin-hint">{t('dashboard.loading', 'Loading...')}</p>
                      ) : (
                        <ClientFilesSection
                          files={clientFiles}
                          isAdmin
                          language={language}
                          onDelete={handleDeleteClientFile}
                          onUpload={handleUploadClientFile}
                          t={t}
                          uploadError={fileError}
                          uploading={fileUploading}
                        />
                      )}
                    </section>
                  </div>
                )}

                {clientDetailTab === 'progress' && (
                  <section className="tool-panel wide">
                    <div className="panel-title">
                      <BarChart3 size={20} />
                      <h2>{t('admin.clientMgmt.detailTabs.progress', 'Progress & Check-ins')}</h2>
                    </div>
                    <p className="admin-hint">{t('admin.chartCoachHint', 'Add coach check-in metrics such as waist, body fat, energy, or other measurements not produced by daily logs.')}</p>
                    <form className="admin-form" onSubmit={saveChart}>
                      <label>
                        {t('admin.chartLabel')}
                        <input value={chartForm.title} onChange={(event) => setChartForm({ ...chartForm, title: event.target.value })} />
                      </label>
                      <div className="metric-preset-bar">
                        {coachMetricPresets.map((preset) => (
                          <button type="button" key={preset.id} onClick={() => addChartMetric(preset.id)} style={{ '--metric-color': preset.color }}>
                            <Plus size={14} />
                            {t(preset.labelKey)}
                          </button>
                        ))}
                      </div>
                      <div className="metric-editor-list">
                        {chartForm.metrics.map((metric, metricIndex) => (
                          <article className="metric-editor" key={metric.id || metricIndex} style={{ '--metric-color': metric.color }}>
                            <div className="metric-editor-head">
                              <strong>{metric.label || t('admin.chartMetric')}</strong>
                              <button className="icon-button danger" type="button" onClick={() => removeChartMetric(metricIndex)} title={t('admin.removeMetric')}>
                                <X size={16} />
                              </button>
                            </div>
                            <div className="metric-editor-fields">
                              <label>
                                {t('admin.chartMetric')}
                                <input value={metric.label} onChange={(event) => updateChartMetric(metricIndex, { label: event.target.value })} />
                              </label>
                              <label>
                                {t('admin.chartUnit')}
                                <input value={metric.unit} onChange={(event) => updateChartMetric(metricIndex, { unit: event.target.value })} />
                              </label>
                              <label>
                                {t('admin.chartGoal')}
                                <input type="number" inputMode="decimal" value={metric.goal} onChange={(event) => updateChartMetric(metricIndex, { goal: event.target.value })} />
                              </label>
                            </div>
                            <div className="chart-points">
                              {metric.points.map((point, pointIndex) => (
                                <div className="chart-point-row" key={pointIndex}>
                                  <span className="chart-point-index">{pointIndex + 1}</span>
                                  <input
                                    aria-label={t('admin.chartDate')}
                                    placeholder={t('admin.chartDate')}
                                    value={point.date}
                                    onChange={(event) => updateChartPoint(metricIndex, pointIndex, 'date', event.target.value)}
                                  />
                                  <input
                                    aria-label={t('admin.chartValue')}
                                    placeholder={t('admin.chartValue')}
                                    inputMode="decimal"
                                    type="number"
                                    value={point.value}
                                    onChange={(event) => updateChartPoint(metricIndex, pointIndex, 'value', event.target.value)}
                                  />
                                  <input
                                    aria-label={t('admin.chartNote')}
                                    placeholder={t('admin.chartNote')}
                                    value={point.note || ''}
                                    onChange={(event) => updateChartPoint(metricIndex, pointIndex, 'note', event.target.value)}
                                  />
                                  <button className="icon-button danger" type="button" onClick={() => removeChartPoint(metricIndex, pointIndex)}>
                                    <X size={16} />
                                  </button>
                                </div>
                              ))}
                              <button className="switch-button" type="button" onClick={() => addChartPoint(metricIndex)}>
                                <Plus size={16} />
                                {t('admin.chartAddPoint')}
                              </button>
                            </div>
                          </article>
                        ))}
                      </div>
                      <ProgressChart chart={{ title: chartForm.title, metrics: chartForm.metrics }} language={language} t={t} />
                      <SaveButton
                        saving={chartSaving}
                        failed={chartFailed}
                        idleText={t('admin.save', 'Save')}
                        savedText={t('admin.savedLabel', 'Saved')}
                      />
                      {chartStatus && <p className="form-status">{chartStatus}</p>}
                    </form>
                  </section>
                )}

                {clientDetailTab === 'beforeAfter' && (
                  <section className="tool-panel wide">
                    <div className="panel-title">
                      <ImageUp size={20} />
                      <h2>{t('admin.clientPhotos', 'Client before/after photos')}</h2>
                    </div>
                    <ClientPhotoEditor
                      clients={clients}
                      failed={clientPhotoFailed}
                      form={clientPhotoForm}
                      live={clientPhotoLive}
                      t={t}
                      uploading={Boolean(uploadingTasks.clientPhotos)}
                      onClientChange={loadClientPhotos}
                      onChange={(patch) => setClientPhotoForm((current) => ({ ...current, ...patch }))}
                      onSave={saveClientPhotos}
                      onClear={clearClientPhotos}
                    />
                    {clientPhotoStatus && <p className="form-status">{clientPhotoStatus}</p>}
                  </section>
                )}

                {clientDetailTab === 'aiCoach' && (
                  <section className="tool-panel wide">
                    <div className="panel-title">
                      <Sparkles size={20} />
                      <h2>{t('admin.aiAdmin.title', 'AI Nutrition Coach Management')}</h2>
                    </div>
                    <p className="admin-hint">{t('admin.aiAdmin.subtitle', 'Configure daily question limits and monitor client AI interactions.')}</p>
                    <form
                      className="admin-form"
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (!db || !selectedClientId) return;
                        setAiLimitSaving(true);
                        setAiLimitFailed(false);
                        try {
                          const fd = new FormData(e.target);
                          const limitVal = Number(fd.get('dailyLimit')) || 10;
                          await setDoc(doc(db, 'aiUsage', selectedClientId), { dailyLimit: limitVal, updatedAt: serverTimestamp() }, { merge: true });
                          setStatus(t('admin.saved'));
                        } catch (err) {
                          setAiLimitFailed(true);
                          setStatus(`${t('admin.saveFailed', 'Failed to save.')} ${err?.message || ''}`.trim());
                        } finally {
                          setAiLimitSaving(false);
                        }
                      }}
                    >
                      <label>
                        {t('admin.aiAdmin.setDailyLimit', 'Daily Question Limit')}
                        <input name="dailyLimit" type="number" defaultValue={10} min={1} max={100} />
                      </label>
                      <SaveButton
                        saving={aiLimitSaving}
                        failed={aiLimitFailed}
                        idleText={t('admin.aiAdmin.saveLimit', 'Update Limit')}
                        savedText={t('admin.savedLabel', 'Saved')}
                      />
                    </form>
                  </section>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {adminTab === 'clients' && !selectedClientId && (
        <div className="admin-grid">
          <section className="tool-panel wide">
            <div className="panel-title">
              <UserRound size={20} />
              <h2>{t('admin.clientMgmt.title', 'Client Directory')}</h2>
            </div>
            <div className="client-search-filter-bar">
              <input
                type="text"
                value={clientSearchTerm}
                onChange={(e) => setClientSearchTerm(e.target.value)}
                placeholder={t('admin.clientMgmt.searchPlaceholder', 'Search by client name or email...')}
                className="client-search-input"
              />
              <select
                value={clientStatusFilter}
                onChange={(e) => setClientStatusFilter(e.target.value)}
                className="filter-select"
              >
                <option value="all">{t('admin.clientMgmt.allStatuses', 'All Statuses')}</option>
                <option value="active">{t('admin.status.active', 'Active')}</option>
                <option value="pending">{t('admin.status.pending', 'Pending')}</option>
                <option value="paused">{t('admin.status.paused', 'Paused')}</option>
              </select>
              <select
                value={clientPackageFilter}
                onChange={(e) => setClientPackageFilter(e.target.value)}
                className="filter-select"
              >
                <option value="all">{t('admin.clientMgmt.allPackages', 'All Packages')}</option>
                {packages.map((pkg) => (
                  <option key={pkg.id} value={pkg.id}>
                    {getPackageText(t, pkg.id, overrides, language).name}
                  </option>
                ))}
              </select>
            </div>

            <div className="client-list">
              {pendingClientsCount > 0 && (
                <p className="admin-hint">{t('admin.clientMgmt.pendingReviewHint', 'Clients waiting for approval appear first. Open a pending file, prepare their setup, then approve.')}: {pendingClientsCount}</p>
              )}
              {sortedClients.length === 0 ? (
                <p className="nutrition-copy">{t('admin.noCheckins', 'No clients matching the selected search or filter criteria.')}</p>
              ) : (
                sortedClients.map((client) => (
                  <article key={client.id} className="client-row-wrap">
                    <div className="client-row">
                      <div>
                        <strong>{client.displayName || t('admin.unknownClient')}</strong>
                        <p className="client-email-sub">{client.email || 'No email registered'}</p>
                        <span>
                          {t(`admin.status.${client.subscriptionStatus || 'pending'}`, client.subscriptionStatus || 'pending')}
                          {client.packageId ? ` · ${getPackageText(t, client.packageId, overrides, language).name}` : ''}
                        </span>
                      </div>
                      <div className="reservation-actions">
                        <button
                          className="primary-action compact"
                          type="button"
                          onClick={() => {
                            setSelectedClientId(client.id);
                            loadClientPlan(client.id);
                            loadClientChart(client.id);
                            loadClientPhotos(client.id);
                          }}
                        >
                          <UserRound size={16} /> {t('admin.clientMgmt.openClient', 'Open Client File')}
                        </button>
                        {clientContactFor(client.id) ? (
                          <a
                            className="icon-button"
                            href={`https://wa.me/${clientContactFor(client.id)}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={t('admin.contactClient', 'Contact client on WhatsApp')}
                          >
                            <MessageCircle size={16} />
                          </a>
                        ) : null}
                        {client.accountApproved === false ? (
                          <button type="button" onClick={() => approveAccount(client)} title={t('admin.approveAccount', 'Approve account')}>
                            <UserCheck size={16} />
                          </button>
                        ) : client.subscriptionStatus !== 'active' ? (
                          <button type="button" onClick={() => activateClient(client)} title={t('admin.activate')}>
                            <Check size={16} />
                          </button>
                        ) : (
                          <button className="icon-button" type="button" onClick={() => pauseClient(client)} title={t('admin.pause')}>
                            <Lock size={16} />
                          </button>
                        )}
                        <button className="icon-button danger" type="button" onClick={() => removeClient(client)} title={t('admin.remove')}>
                          <X size={16} />
                        </button>
                      </div>
                    </div>
                  </article>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {adminTab === 'website' && (
        <div className="admin-grid">
          <nav className="dashboard-tabs-bar sub-tabs-bar" aria-label="Website Management Sections">
            {[
              ['home', t('admin.websiteMgmt.tabs.home', 'Home Section')],
              ['about', t('admin.websiteMgmt.tabs.about', 'About Section')],
              ['packages', t('admin.websiteMgmt.tabs.packages', 'Packages & Pricing')],
              ['transformations', t('admin.websiteMgmt.tabs.transformations', 'Transformations Gallery')]
            ].map(([key, label]) => (
              <button
                key={key}
                type="button"
                className={`tab-btn ${websiteTab === key ? 'active' : ''}`}
                onClick={() => setWebsiteTab(key)}
              >
                <span>{label}</span>
              </button>
            ))}
          </nav>

          {websiteTab === 'home' && (
            <div className="admin-grid">
              <section className="tool-panel wide">
                <div className="panel-title">
                  <Globe2 size={20} />
                  <h2>{t('admin.websiteMgmt.heroImageTitle', '1. HOME HERO IMAGE')}</h2>
                </div>
                <p className="admin-hint">{t('admin.websiteMgmt.heroImageHint', 'Independent management for the primary image displayed in the landing page hero section.')}</p>
                <div className="client-photo-editor">
                  <div className="client-photo-card">
                    <p className="result-slot-title">{t('admin.websiteMgmt.currentImage', 'Current Hero Image')}</p>
                    <div className="result-slot-preview" style={{ aspectRatio: '4/3', width: '100%', maxWidth: '320px' }}>
                      {liveHeroUrl ? <img src={liveHeroUrl} alt="Hero Preview" loading="lazy" decoding="async" /> : <img src={coachPhoto} alt="Hero Default" loading="lazy" decoding="async" />}
                    </div>
                  </div>
                  <form className="admin-form" onSubmit={handleSaveHeroImage}>
                    <label>
                      {t('admin.websiteMgmt.uploadNewHero', 'Upload / Replace Hero Image')}
                      <input type="file" accept="image/*" onChange={(e) => setHeroFile(e.target.files?.[0] || null)} />
                    </label>
                    <div className="result-slot-actions">
                      <SaveButton
                        saving={uploadingHero}
                        failed={heroFailed}
                        idleText={t('admin.save', 'Save Hero Image')}
                        savedText={t('admin.savedLabel', 'Saved')}
                        disabled={!heroFile}
                      />
                      {cmsImages?.heroImage && (
                        <button className="icon-button danger" type="button" onClick={handleResetHeroImage}>
                          <Trash2 size={16} /> {t('admin.websiteMgmt.resetToDefault', 'Reset to Default')}
                        </button>
                      )}
                    </div>
                    {heroStatus && <p className="form-status">{heroStatus}</p>}
                  </form>
                </div>
              </section>

              <section className="tool-panel wide">
                <div className="panel-title">
                  <Globe2 size={20} />
                  <h2>{t('admin.websiteMgmt.heroTitle', 'Homepage Hero Text Content')}</h2>
                </div>
                <form className="admin-form" onSubmit={(e) => { e.preventDefault(); setStatus(t('admin.saved')); }}>
                  <label>
                    {t('admin.websiteMgmt.heroText', 'Hero Title')}
                    <input defaultValue={t('hero.title')} />
                  </label>
                  <label>
                    {t('admin.websiteMgmt.heroSubtext', 'Hero Supporting Text')}
                    <textarea rows={3} defaultValue={t('hero.body')} />
                  </label>
                  <label>
                    {t('admin.websiteMgmt.ctaText', 'Call-To-Action Text')}
                    <input defaultValue={t('hero.primary')} />
                  </label>
                  <button className="primary-action compact" type="submit">
                    <Save size={18} /> {t('admin.save')}
                  </button>
                </form>
              </section>
            </div>
          )}

          {websiteTab === 'about' && (
            <div className="admin-grid">
              <section className="tool-panel wide">
                <div className="panel-title">
                  <UserRound size={20} />
                  <h2>{t('admin.websiteMgmt.aboutImageTitle', '2. ABOUT PAGE IMAGE')}</h2>
                </div>
                <p className="admin-hint">{t('admin.websiteMgmt.aboutImageHint', 'Independent management for the coach portrait image in the About section.')}</p>
                <div className="client-photo-editor">
                  <div className="client-photo-card">
                    <p className="result-slot-title">{t('admin.websiteMgmt.currentImage', 'Current About Image')}</p>
                    <div className="result-slot-preview" style={{ aspectRatio: '4/5', width: '100%', maxWidth: '280px' }}>
                      {liveAboutUrl ? <img src={liveAboutUrl} alt="About Preview" loading="lazy" decoding="async" /> : <img src={coachPhoto} alt="About Default" loading="lazy" decoding="async" />}
                    </div>
                  </div>
                  <form className="admin-form" onSubmit={handleSaveAboutImage}>
                    <label>
                      {t('admin.websiteMgmt.uploadNewAbout', 'Upload / Replace About Image')}
                      <input type="file" accept="image/*" onChange={(e) => setAboutFile(e.target.files?.[0] || null)} />
                    </label>
                    <div className="result-slot-actions">
                      <SaveButton
                        saving={uploadingAbout}
                        failed={aboutFailed}
                        idleText={t('admin.save', 'Save About Image')}
                        savedText={t('admin.savedLabel', 'Saved')}
                        disabled={!aboutFile}
                      />
                      {cmsImages?.aboutImage && (
                        <button className="icon-button danger" type="button" onClick={handleResetAboutImage}>
                          <Trash2 size={16} /> {t('admin.websiteMgmt.resetToDefault', 'Reset to Default')}
                        </button>
                      )}
                    </div>
                    {aboutStatus && <p className="form-status">{aboutStatus}</p>}
                  </form>
                </div>
              </section>

              <section className="tool-panel wide">
                <div className="panel-title">
                  <UserRound size={20} />
                  <h2>{t('admin.websiteMgmt.aboutTitle', 'About Section Text Content')}</h2>
                </div>
                <form className="admin-form" onSubmit={(e) => { e.preventDefault(); setStatus(t('admin.saved')); }}>
                  <label>
                    {t('admin.websiteMgmt.aboutText', 'About Main Body')}
                    <textarea rows={5} defaultValue={t('about.body')} />
                  </label>
                  <label>
                    {t('admin.websiteMgmt.coachInfo', 'Coach Quote / Philosophy')}
                    <textarea rows={3} defaultValue={t('about.quote')} />
                  </label>
                  <button className="primary-action compact" type="submit">
                    <Save size={18} /> {t('admin.save')}
                  </button>
                </form>
              </section>
            </div>
          )}

          {websiteTab === 'packages' && (
            <section className="tool-panel wide">
              {editingPackageId ? (
                <>
                  <button className="back-link" type="button" onClick={() => setEditingPackageId(null)}>
                    <ArrowLeft size={16} />
                    {t('admin.backToPackages', 'Back to packages')}
                  </button>
                  <div className="panel-title">
                    <Flame size={20} />
                    <h2>{getPackageText(t, packageForm.id, overrides, language).name}</h2>
                  </div>
                  <PackageEditor
                    form={packageForm}
                    language={language}
                    onPatch={(patch) => setPackageForm((current) => ({ ...current, ...patch }))}
                    onSave={savePackage}
                    onSelectPackage={selectPackage}
                    overrides={overrides}
                    packages={packages}
                    saveDisabled={uploadingTasks.packageOfferImage}
                    saving={packageSaving}
                    failed={packageFailed}
                    status={packageStatus}
                    t={t}
                  />
                </>
              ) : (
                <>
                  <div className="panel-title">
                    <Flame size={20} />
                    <h2>{t('admin.packages')}</h2>
                  </div>
                  <p className="admin-hint">{t('admin.packagesSummaryHint', 'Packages, pricing, discounts, and offers are managed in one place. Public pricing updates as soon as you save there.')}</p>
                  <div className="client-list">
                    {packages.map((pkg) => {
                      const price = getPackagePrice(pkg, overrides);
                      return (
                        <div className="client-row" key={pkg.id}>
                          <div>
                            <strong>{getPackageText(t, pkg.id, overrides, language).name}</strong>
                            <p className="client-email-sub">{getPackageDurationText(getPackageDurationMonths(pkg, overrides), t)} · {formatEgp(price, language)}</p>
                            <span>{overrides?.[pkg.id]?.isActive === false ? t('admin.status.paused', 'Paused') : t('admin.status.active', 'Active')}</span>
                          </div>
                          <div className="reservation-actions">
                            <button
                              className="primary-action compact"
                              type="button"
                              onClick={() => { selectPackage(pkg.id); setEditingPackageId(pkg.id); }}
                            >
                              {t('admin.managePackagesCta', 'Manage packages & pricing')}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </section>
          )}


          {websiteTab === 'transformations' && (
            <section className="tool-panel wide">
              <div className="panel-title">
                <ImageUp size={20} />
                <h2>{t('admin.gallery')}</h2>
              </div>
              <p className="admin-hint">{t('admin.galleryHint')}</p>
              <div className="result-slots">
                {liveResults.map((item, index) => {
                  const slotId = item.id;
                  return (
                    <ResultSlotEditor
                      key={slotId}
                      slotId={slotId}
                      index={index}
                      live={item}
                      form={resultForms[slotId] || { caption: '', before: null, after: null }}
                      t={t}
                      uploading={Boolean(uploadingTasks[slotId])}
                      onChange={(patch) => setResultForms((current) => ({ ...current, [slotId]: { ...(current[slotId] || { caption: '', before: null, after: null }), ...patch } }))}
                      onSave={() => saveResultSlot(slotId)}
                      onClear={() => clearResultSlot(slotId)}
                    />
                  );
                })}
                {resultDrafts.map((draftId, draftIndex) => (
                  <ResultSlotEditor
                    key={draftId}
                    slotId={draftId}
                    index={liveResults.length + draftIndex}
                    live={null}
                    form={resultForms[draftId] || { caption: '', before: null, after: null }}
                    t={t}
                    uploading={Boolean(uploadingTasks[draftId])}
                    onChange={(patch) => setResultForms((current) => ({ ...current, [draftId]: { ...(current[draftId] || { caption: '', before: null, after: null }), ...patch } }))}
                    onSave={() => saveResultSlot(draftId)}
                    onClear={() => clearResultSlot(draftId)}
                  />
                ))}
              </div>
              <div className="result-slot-actions">
                <button
                  className="switch-button"
                  type="button"
                  onClick={() => setResultDrafts((current) => [...current, `new-${Date.now()}-${current.length}`])}
                >
                  <Plus size={16} />
                  {t('admin.addResult', 'Add result')}
                </button>
              </div>
            </section>
          )}
        </div>
      )}

      {adminTab === 'subscriptions' && (
        <div className="admin-grid">
          <section className="tool-panel wide">
            <div className="panel-title">
              <CircleDollarSign size={20} />
              <h2>{t('admin.nav.subscriptions', 'Subscriptions')}</h2>
            </div>
            {reservations.length === 0 ? (
              <p className="nutrition-copy">{t('admin.noReservations')}</p>
            ) : (
              <>
                <div className="client-search-filter-bar">
                  <input
                    type="text"
                    value={reservationSearchTerm}
                    onChange={(e) => setReservationSearchTerm(e.target.value)}
                    placeholder={t('admin.reservationSearch.searchPlaceholder', 'Search receipts by name, phone, or package...')}
                    className="client-search-input"
                  />
                </div>
                {filteredReservations.length === 0 ? (
                  <p className="nutrition-copy">{t('admin.reservationSearch.noMatches', 'No receipts match this search.')}</p>
                ) : (
                  <div className="client-list">
                    {filteredReservations.map((reservation) => (
                      <ReservationRow key={reservation.id} language={language} reservation={reservation} t={t} onConfirm={confirmReservation} onReject={rejectReservation} onDelete={deleteReservation} />
                    ))}
                  </div>
                )}
              </>
            )}
          </section>
        </div>
      )}

      {adminTab === 'nutrition' && (
        <div className="admin-grid">
          <section className="tool-panel wide">
            <div className="panel-title">
              <Apple size={20} />
              <h2>{t('admin.nutrition', 'Assigned Plans')}</h2>
            </div>
            <p className="admin-hint">{t('admin.nutritionHint', 'Use this for coach-assigned meal plans. Client food logs live under each client file in Daily Logs.')}</p>
            <p className="admin-hint">{t('admin.nutritionPlan.prepareHint', 'Prepare meals and drinks in advance — the client sees this plan immediately after approval without changing daily tracking.')}</p>
            <p className="admin-hint">{t('admin.nutritionPlan.ownershipHint', 'This is the primary place for the food library above and client plan assignment. Inside a client file you see the same plan with that client targets — both edit the same plan, never a copy.')}</p>
            <label>
              {t('admin.selectClient', 'Select a client...')}
              <select
                value={nutritionForm.clientId}
                onChange={(e) => loadClientPlan(e.target.value)}
              >
                <option value="">{t('admin.selectClient', 'Select a client...')}</option>
                {clients.map((client) => (
                  <option key={client.id} value={client.id}>
                    {client.displayName || client.email || t('admin.unknownClient')}
                  </option>
                ))}
              </select>
            </label>

            {selectedNutritionClient && (
              <div className="overview-summary-grid">
                <div className="summary-card">
                  <div className="summary-card-icon"><UserRound size={20} /></div>
                  <div className="summary-card-content">
                    <span className="summary-label">{selectedNutritionClient.displayName || selectedNutritionClient.email || t('admin.unknownClient')}</span>
                    <strong>{getPackageText(t, selectedNutritionClient.packageId || 'momentum', overrides, language).name}</strong>
                  </div>
                </div>
                <div className="summary-card">
                  <div className="summary-card-icon"><Flame size={20} /></div>
                  <div className="summary-card-content">
                    <span className="summary-label">{t('onboarding.calorieTargetLabel', 'Daily Calorie Target')}</span>
                    <strong>{selectedNutritionClient.targetCaloriesMin || 1800} - {selectedNutritionClient.targetCaloriesMax || 2200} kcal</strong>
                  </div>
                </div>
                <div className="summary-card">
                  <div className="summary-card-icon"><Utensils size={20} /></div>
                  <div className="summary-card-content">
                    <span className="summary-label">{t('onboarding.proteinTargetLabel', 'Protein Goal')}</span>
                    <strong>{selectedNutritionClient.targetProteinMin || 140} - {selectedNutritionClient.targetProteinMax || 180} g</strong>
                  </div>
                </div>
              </div>
            )}
            {nutritionForm.clientId && (
              <form className="admin-form" onSubmit={saveNutritionPlan} style={{ marginTop: '1rem' }}>
                <PlanMealBuilder
                  foods={foods}
                  meals={nutritionForm.meals || []}
                  onAddMeal={addPlanMeal}
                  onUpdateMeal={updatePlanMeal}
                  onRemoveMeal={removePlanMeal}
                  onAddItem={(mealId) => addPlanMealItem(mealId)}
                  onAddLibraryItem={(mealId, food) => addPlanMealItem(mealId, food)}
                  onAddItemsFromLines={addMealItemsFromLines}
                  onUpdateItem={updatePlanMealItem}
                  onRemoveItem={removePlanMealItem}
                  t={t}
                />
                <textarea
                  placeholder={t('admin.nutritionPlaceholder')}
                  value={nutritionForm.body}
                  onChange={(event) => setNutritionForm({ ...nutritionForm, body: event.target.value })}
                  rows={8}
                />
                <div className="result-slot-actions">
                  <SaveButton
                    saving={nutritionSaving}
                    failed={nutritionFailed}
                    idleText={t('admin.save', 'Save')}
                    savedText={t('admin.savedLabel', 'Saved')}
                  />
                  <button className="icon-button danger" type="button" onClick={clearNutritionPlan} title={t('admin.clearPlan')}>
                    <Trash2 size={16} />
                  </button>
                </div>
                  {nutritionStatus && <p className="form-status">{nutritionStatus}</p>}
                </form>
              )}
            </section>
          <FoodLibraryManager
            foods={foods}
            foodForm={foodForm}
            foodStatus={foodStatus}
            foodSaving={foodSaving}
            foodFailed={foodFailed}
            onFormChange={(patch) => setFoodForm((current) => ({ ...current, ...patch }))}
            onSave={saveFood}
            onCancel={resetFoodForm}
            onEdit={startEditFood}
            onDelete={deleteFood}
            onToggleActive={toggleFoodActive}
            t={t}
          />

            {pendingProposedPlans.length > 0 && (
            <section className="tool-panel wide">
              <div className="panel-title">
                <Send size={20} />
                <h2>{t('admin.proposedPlans', 'Proposed Nutrition Plans Review')}</h2>
              </div>
              <div className="requests-inbox-list">
                {pendingProposedPlans.map((plan) => (
                  <div key={plan.id} className="request-inbox-card">
                    <div className="request-head">
                      <span className="request-type-tag plan">{t('admin.requestsInbox.types.proposed_plan', 'Meal Plan Variation Request')}</span>
                      <strong className="request-client-name">{plan.userName || 'Client'}</strong>
                    </div>
                    <textarea
                      rows={3}
                      value={plan.proposedBody || plan.body || ''}
                      onChange={(e) => updateProposedPlanBody(plan.id, e.target.value)}
                    />
                    <div className="result-slot-actions">
                      <button type="button" className="primary-action compact" onClick={() => approveProposedPlan(plan)}>
                        <Check size={18} /> {t('admin.approvePlan', 'Approve & Activate')}
                      </button>
                      <button type="button" className="icon-button danger" onClick={() => rejectProposedPlan(plan)}>
                        <X size={18} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      {adminTab === 'progress' && (
        <div className="admin-grid">
          <section className="tool-panel wide">
            <div className="panel-title">
              <BarChart3 size={20} />
              <h2>{t('admin.chart', 'Coach Check-in Metrics')}</h2>
            </div>
            <p className="admin-hint">{t('admin.chartCoachHint', 'Add coach check-in metrics such as waist, body fat, energy, or other measurements not produced by daily logs.')}</p>
            <label>
              {t('admin.selectClient', 'Select a client...')}
              <select
                value={chartForm.clientId}
                onChange={(e) => loadClientChart(e.target.value)}
              >
                <option value="">{t('admin.selectClient', 'Select a client...')}</option>
                {clients.map((client) => (
                  <option key={client.id} value={client.id}>
                    {client.displayName || client.email || t('admin.unknownClient')}
                  </option>
                ))}
              </select>
            </label>

            {chartForm.clientId && (
              <form className="admin-form" onSubmit={saveChart} style={{ marginTop: '1rem' }}>
                <label>
                  {t('admin.chartLabel')}
                  <input value={chartForm.title} onChange={(event) => setChartForm({ ...chartForm, title: event.target.value })} />
                </label>
                <div className="metric-preset-bar">
                  {coachMetricPresets.map((preset) => (
                    <button type="button" key={preset.id} onClick={() => addChartMetric(preset.id)} style={{ '--metric-color': preset.color }}>
                      <Plus size={14} />
                      {t(preset.labelKey)}
                    </button>
                  ))}
                </div>
                <div className="metric-editor-list">
                  {chartForm.metrics.map((metric, metricIndex) => (
                    <article className="metric-editor" key={metric.id || metricIndex} style={{ '--metric-color': metric.color }}>
                      <div className="metric-editor-head">
                        <strong>{metric.label || t('admin.chartMetric')}</strong>
                        <button className="icon-button danger" type="button" onClick={() => removeChartMetric(metricIndex)} title={t('admin.removeMetric')}>
                          <X size={16} />
                        </button>
                      </div>
                      <div className="metric-editor-fields">
                        <label>
                          {t('admin.chartMetric')}
                          <input value={metric.label} onChange={(event) => updateChartMetric(metricIndex, { label: event.target.value })} />
                        </label>
                        <label>
                          {t('admin.chartUnit')}
                          <input value={metric.unit} onChange={(event) => updateChartMetric(metricIndex, { unit: event.target.value })} />
                        </label>
                        <label>
                          {t('admin.chartGoal')}
                          <input type="number" inputMode="decimal" value={metric.goal} onChange={(event) => updateChartMetric(metricIndex, { goal: event.target.value })} />
                        </label>
                      </div>
                      <div className="chart-points">
                        {metric.points.map((point, pointIndex) => (
                          <div className="chart-point-row" key={pointIndex}>
                            <span className="chart-point-index">{pointIndex + 1}</span>
                            <input
                              aria-label={t('admin.chartDate')}
                              placeholder={t('admin.chartDate')}
                              value={point.date}
                              onChange={(event) => updateChartPoint(metricIndex, pointIndex, 'date', event.target.value)}
                            />
                            <input
                              aria-label={t('admin.chartValue')}
                              placeholder={t('admin.chartValue')}
                              inputMode="decimal"
                              type="number"
                              value={point.value}
                              onChange={(event) => updateChartPoint(metricIndex, pointIndex, 'value', event.target.value)}
                            />
                            <input
                              aria-label={t('admin.chartNote')}
                              placeholder={t('admin.chartNote')}
                              value={point.note || ''}
                              onChange={(event) => updateChartPoint(metricIndex, pointIndex, 'note', event.target.value)}
                            />
                            <button className="icon-button danger" type="button" onClick={() => removeChartPoint(metricIndex, pointIndex)}>
                              <X size={16} />
                            </button>
                          </div>
                        ))}
                        <button className="switch-button" type="button" onClick={() => addChartPoint(metricIndex)}>
                          <Plus size={16} />
                          {t('admin.chartAddPoint')}
                        </button>
                      </div>
                    </article>
                  ))}
                </div>
                <ProgressChart chart={{ title: chartForm.title, metrics: chartForm.metrics }} language={language} t={t} />
                <SaveButton
                  saving={chartSaving}
                  failed={chartFailed}
                  idleText={t('admin.save', 'Save')}
                  savedText={t('admin.savedLabel', 'Saved')}
                />
                {chartStatus && <p className="form-status">{chartStatus}</p>}
              </form>
            )}
          </section>
        </div>
      )}

      {adminTab === 'settings' && (
        <div className="admin-grid">
          <section className="tool-panel wide">
            <div className="panel-title">
              <Globe2 size={20} />
              <h2>{t('admin.displaySettings', 'Display Settings')}</h2>
            </div>
            <p className="admin-hint">{t('admin.displaySettingsHint', 'Language and appearance apply immediately across the whole website.')}</p>
            <div className="result-slot-actions">
              <button className="icon-button" type="button" onClick={() => { if (onLanguage) onLanguage(language === 'ar' ? 'en' : 'ar'); }}>
                <Globe2 size={18} />
                <span>{language === 'ar' ? 'EN' : 'AR'}</span>
              </button>
              <button className="icon-button theme-toggle" type="button" onClick={() => { if (onTheme) onTheme(); }}>
                {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
                <span>{theme === 'dark' ? t('nav.light', 'Light') : t('nav.dark', 'Dark')}</span>
              </button>
            </div>
          </section>
          <section className="tool-panel wide">
            <div className="panel-title">
              <Bot size={20} />
              <h2>{t('admin.aiAdmin.title', 'AI Coach & System Settings')}</h2>
            </div>
            <p className="admin-hint">{t('admin.aiAdmin.subtitle', 'Configure daily question limits and monitor system settings.')}</p>
            <form
              className="admin-form"
              onSubmit={async (e) => {
                e.preventDefault();
                if (!db) return;
                setAiLimitSaving(true);
                setAiLimitFailed(false);
                try {
                  const fd = new FormData(e.target);
                  const limitVal = Number(fd.get('globalDailyLimit')) || 10;
                  await setDoc(doc(db, 'systemSettings', 'aiConfig'), { globalDailyLimit: limitVal, updatedAt: serverTimestamp() }, { merge: true });
                  setGlobalDailyLimit(limitVal);
                  setStatus(t('admin.saved'));
                } catch (err) {
                  setAiLimitFailed(true);
                  setStatus(`${t('admin.saveFailed', 'Failed to save.')} ${err?.message || ''}`.trim());
                } finally {
                  setAiLimitSaving(false);
                }
              }}
            >
              <label>
                {t('admin.aiAdmin.setDailyLimit', 'Default Daily Question Limit')}
                <input
                  name="globalDailyLimit"
                  type="number"
                  key={String(globalDailyLimit ?? 'loading')}
                  defaultValue={globalDailyLimit ?? 10}
                  min={1}
                  max={100}
                />
              </label>
              <SaveButton
                saving={aiLimitSaving}
                failed={aiLimitFailed}
                idleText={t('admin.save', 'Save Settings')}
                savedText={t('admin.savedLabel', 'Saved')}
              />
            </form>
          </section>
        </div>
      )}

      {adminTab === 'requests' && (
        <div className="admin-grid">
          <section className="tool-panel wide">
            <div className="panel-title">
              <Send size={20} />
              <h2>{t('admin.requestsInbox.title', 'Centralized Requests & Inbox')}</h2>
            </div>
            <p className="admin-hint">{t('admin.requestsInbox.subtitle', 'All actionable client requests requiring your approval.')}</p>

            {pendingReservations.length === 0 && pendingProposedPlans.length === 0 ? (
              <div className="empty-state-box">
                <Check size={32} />
                <p>{t('admin.requestsInbox.noRequests', 'No pending requests in your inbox.')}</p>
              </div>
            ) : (
              <div className="requests-inbox-list">
                {pendingReservations.map((res) => (
                  <div key={res.id} className="request-inbox-card">
                    <div className="request-head">
                      <span className="request-type-tag reservation">{t('admin.requestsInbox.types.reservation', 'Package Reservation')}</span>
                      <strong className="request-client-name">{res.name || t('admin.unknownClient')}</strong>
                    </div>
                    <p className="request-body-text">
                      Requested {res.packageId?.toUpperCase()} package via {res.paymentMethod?.toUpperCase()}.
                      {res.notes ? ` Notes: "${res.notes}"` : ''}
                    </p>
                    <div className="result-slot-actions">
                      <button type="button" className="primary-action compact" onClick={() => confirmReservation(res)}>
                        <Check size={18} /> {t('admin.confirm', 'Confirm')}
                      </button>
                      <button type="button" className="icon-button danger" onClick={() => rejectReservation(res)}>
                        <X size={18} />
                      </button>
                    </div>
                  </div>
                ))}

                {pendingProposedPlans.map((plan) => (
                  <div key={plan.id} className="request-inbox-card">
                    <div className="request-head">
                      <span className="request-type-tag plan">{t('admin.requestsInbox.types.proposed_plan', 'Meal Plan Variation Request')}</span>
                      <strong className="request-client-name">{plan.userName || 'Client'}</strong>
                    </div>
                    <textarea
                      rows={3}
                      value={plan.proposedBody || plan.body || ''}
                      onChange={(e) => updateProposedPlanBody(plan.id, e.target.value)}
                    />
                    <div className="result-slot-actions">
                      <button type="button" className="primary-action compact" onClick={() => approveProposedPlan(plan)}>
                        <Check size={18} /> {t('admin.approvePlan', 'Approve & Activate')}
                      </button>
                      <button type="button" className="icon-button danger" onClick={() => rejectProposedPlan(plan)}>
                        <X size={18} />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {adminTab === 'videos' && (
        <div className="admin-grid">
          <section className="tool-panel wide">
            <div className="panel-title">
              <Video size={20} />
              <h2>{t('admin.videos')}</h2>
            </div>
            <p className="admin-hint">{t('admin.videosHint')}</p>
            <form className="admin-form" onSubmit={saveVideo}>
              <label>
                {t('admin.videoTitle')}
                <input value={videoForm.title} onChange={(event) => setVideoForm({ ...videoForm, title: event.target.value })} required />
              </label>
              <label>
                {t('admin.category')}
                <input placeholder={t('admin.categoryPlaceholder')} value={videoForm.category} onChange={(event) => setVideoForm({ ...videoForm, category: event.target.value })} required />
              </label>
              <label>
                {t('admin.duration')}
                <input placeholder={t('admin.durationPlaceholder')} value={videoForm.duration} onChange={(event) => setVideoForm({ ...videoForm, duration: event.target.value })} required />
              </label>
              <label>
                {t('admin.package')}
                <select value={videoForm.packageId} onChange={(event) => setVideoForm({ ...videoForm, packageId: event.target.value })}>
                  {packages.map((pkg) => (
                    <option key={pkg.id} value={pkg.id}>
                      {getPackageText(t, pkg.id, overrides, language).name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t('admin.videoFile')}
                <input type="file" accept="video/*" onChange={(event) => setVideoForm({ ...videoForm, file: event.target.files?.[0] })} required />
              </label>
              <SaveButton
                saving={Boolean(uploadingTasks.video)}
                failed={videoFailed}
                idleText={t('admin.save', 'Save')}
                savedText={t('admin.savedLabel', 'Saved')}
              />
            </form>
            {adminVideos.length > 0 && (
              <div className="client-list admin-video-list" style={{ marginTop: '1.5rem' }}>
                {adminVideos.map((video) => (
                  <article key={video.id} className="client-row">
                    <div>
                      <strong>{video.title}</strong>
                      <span>
                        {video.category} · {video.duration} · {getPackageText(t, video.packageId, overrides, language).name}
                      </span>
                    </div>
                    <button className="icon-button danger" type="button" onClick={() => deleteVideo(video)} title={t('admin.deleteVideo')}>
                      <Trash2 size={16} />
                    </button>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      {adminTab === 'notifications' && (
        <div className="admin-grid">
          {/* CREATE & DISPATCH CLIENT NOTIFICATION */}
          <section className="tool-panel wide">
            <div className="panel-title">
              <Send size={20} />
              <h2>{t('admin.notificationsCenter.createTitle', 'Create & Dispatch Client Notification')}</h2>
            </div>
            <p className="admin-hint">{t('admin.notificationsCenter.createSubtitle', 'Send announcements, coach messages, instructions, or reminders to clients.')}</p>

            <form className="admin-form" onSubmit={handleSendNotification}>
              <div className="wizard-form-grid">
                <label>
                  {t('admin.notificationsCenter.fieldTitle', 'Title')}
                  <input
                    type="text"
                    value={newNotif.title}
                    onChange={(e) => setNewNotif({ ...newNotif, title: e.target.value })}
                    placeholder={t('admin.notificationsCenter.titlePlaceholder', 'e.g. Weekly Workout Playlist Released')}
                    required
                  />
                </label>

                <label>
                  {t('admin.notificationsCenter.fieldCategory', 'Category / Type')}
                  <select
                    value={newNotif.type}
                    onChange={(e) => setNewNotif({ ...newNotif, type: e.target.value })}
                  >
                    <option value="announcement">{t('admin.notificationsCenter.types.announcement', 'Announcement')}</option>
                    <option value="coach_message">{t('admin.notificationsCenter.types.coach_message', 'Coach Message')}</option>
                    <option value="nutrition">{t('admin.notificationsCenter.types.nutrition', 'Nutrition Update')}</option>
                    <option value="package_announcement">{t('admin.notificationsCenter.types.package_announcement', 'Package Update')}</option>
                    <option value="instruction">{t('admin.notificationsCenter.types.instruction', 'New Instructions')}</option>
                    <option value="general">{t('admin.notificationsCenter.types.general', 'General Announcement')}</option>
                  </select>
                </label>

                <label>
                  {t('admin.notificationsCenter.fieldAudience', 'Target Audience')}
                  <select
                    value={newNotif.targetAudience}
                    onChange={(e) => setNewNotif({ ...newNotif, targetAudience: e.target.value })}
                  >
                    <option value="all">{t('admin.notificationsCenter.allClients', 'All Clients')}</option>
                    <option value="specific">{t('admin.notificationsCenter.specificClient', 'Specific Client')}</option>
                  </select>
                </label>

                {newNotif.targetAudience === 'specific' && (
                  <label>
                    {t('admin.notificationsCenter.selectClient', 'Recipient Client')}
                    <select
                      value={newNotif.recipientId}
                      onChange={(e) => setNewNotif({ ...newNotif, recipientId: e.target.value })}
                      required
                    >
                      <option value="">{t('admin.selectClient', 'Select a client...')}</option>
                      {clients.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.displayName || c.email || t('admin.unknownClient')}
                        </option>
                      ))}
                    </select>
                  </label>
                )}

                <label className="wide">
                  {t('admin.notificationsCenter.fieldBody', 'Message / Body')}
                  <textarea
                    rows={3}
                    value={newNotif.body}
                    onChange={(e) => setNewNotif({ ...newNotif, body: e.target.value })}
                    placeholder={t('admin.notificationsCenter.bodyPlaceholder', 'Write the notification body text here...')}
                    required
                  />
                </label>

                <label>
                  {t('admin.notificationsCenter.fieldActionType', 'Action Link Type')}
                  <select
                    value={newNotif.actionType}
                    onChange={(e) => setNewNotif({ ...newNotif, actionType: e.target.value })}
                  >
                    <option value="none">{t('admin.notificationsCenter.noAction', 'None')}</option>
                    <option value="nav_tab">{t('admin.notificationsCenter.dashboardTab', 'Client Dashboard Tab')}</option>
                    <option value="url">{t('admin.notificationsCenter.externalUrl', 'External URL')}</option>
                  </select>
                </label>

                {newNotif.actionType === 'nav_tab' && (
                  <label>
                    {t('admin.notificationsCenter.fieldTabTarget', 'Dashboard Tab')}
                    <select
                      value={newNotif.actionTarget}
                      onChange={(e) => setNewNotif({ ...newNotif, actionTarget: e.target.value })}
                    >
                      <option value="overview">{t('dashboard.tabs.overview', 'Overview')}</option>
                      <option value="nutrition">{t('dashboard.tabs.nutrition', 'My Plan')}</option>
                      <option value="ai">{t('dashboard.tabs.ai', 'Coach / AI')}</option>
                      <option value="tracking">{t('dashboard.tabs.tracking', 'Today')}</option>
                      <option value="progress">{t('dashboard.tabs.progress', 'Progress')}</option>
                      <option value="transformations">{t('dashboard.tabs.transformations', 'Photos')}</option>
                      <option value="training">{t('dashboard.tabs.training', 'Training')}</option>
                      <option value="profile">{t('dashboard.tabs.profile', 'Profile')}</option>
                    </select>
                  </label>
                )}

                {newNotif.actionType === 'url' && (
                  <label>
                    {t('admin.notificationsCenter.fieldUrlTarget', 'URL Link')}
                    <input
                      type="url"
                      value={newNotif.actionTarget}
                      onChange={(e) => setNewNotif({ ...newNotif, actionTarget: e.target.value })}
                      placeholder="https://..."
                    />
                  </label>
                )}

                <label>
                  {t('admin.notificationsCenter.fieldPriority', 'Priority')}
                  <select
                    value={newNotif.priority}
                    onChange={(e) => setNewNotif({ ...newNotif, priority: e.target.value })}
                  >
                    <option value="normal">{t('admin.notificationsCenter.priorityNormal', 'Normal')}</option>
                    <option value="high">{t('admin.notificationsCenter.priorityHigh', 'High Priority')}</option>
                  </select>
                </label>

                <label>
                  {t('admin.notificationsCenter.fieldExpiresAt', 'Expiration Date (Optional)')}
                  <input
                    type="date"
                    value={newNotif.expiresAt}
                    onChange={(e) => setNewNotif({ ...newNotif, expiresAt: e.target.value })}
                  />
                </label>
              </div>

              <div className="wizard-actions">
                <span />
                <button className="primary-action compact" type="submit" disabled={sendingNotif}>
                  <Send size={16} />
                  {sendingNotif ? t('admin.uploading', 'Sending...') : t('admin.notificationsCenter.sendCta', 'Send Notification')}
                </button>
              </div>
              {notifSendStatus && <p className="form-status" style={{ marginTop: '0.75rem' }}>{notifSendStatus}</p>}
            </form>
          </section>

          {/* ADMIN REAL-TIME SYSTEM ALERTS */}
          <section className="tool-panel wide">
            <div className="panel-title flex-between">
              <div className="flex-title">
                <Sparkles size={20} />
                <h2>{t('admin.notificationsCenter.title', 'Admin Notifications Center')}</h2>
              </div>
              {unreadNotifications.length > 0 && (
                <button
                  type="button"
                  className="switch-button"
                  onClick={() => setReadNotificationIds(notifications.map((n) => n.id))}
                >
                  <Check size={16} /> {t('admin.notificationsCenter.markAllRead', 'Mark All as Read')}
                </button>
              )}
            </div>
            <p className="admin-hint">{t('admin.notificationsCenter.subtitle', 'Real-time updates on client actions and portal events.')}</p>

            {notifications.length === 0 ? (
              <div className="empty-state-box">
                <Check size={32} />
                <p>{t('admin.notificationsCenter.noNotifications', 'No notifications yet.')}</p>
              </div>
            ) : (
              <div className="urgent-alerts-list">
                {notifications.map((notif) => {
                  const isRead = readNotificationIds.includes(notif.id);
                  return (
                    <div key={notif.id} className={`urgent-alert-item ${isRead ? 'read' : 'unread'}`}>
                      <div className="alert-badge plan"><Info size={16} /></div>
                      <div className="alert-details">
                        <strong>{notif.title} {!isRead && <span className="popular-badge">New</span>}</strong>
                        <p>{notif.body} · <small>{notif.time}</small></p>
                      </div>
                      <div className="result-slot-actions">
                        {!isRead && (
                          <button
                            type="button"
                            className="switch-button"
                            onClick={() => setReadNotificationIds((prev) => [...prev, notif.id])}
                          >
                            Mark Read
                          </button>
                        )}
                        <button
                          type="button"
                          className="primary-action compact"
                          onClick={() => {
                            if (!isRead) setReadNotificationIds((prev) => [...prev, notif.id]);
                            setAdminTab(notif.targetTab);
                          }}
                        >
                          View
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
      {status && <p className="form-status floating-status">{status}</p>}
      {assessmentPreview && (
        <Modal labelledBy="assessment-preview-title" onClose={() => setAssessmentPreview(null)}>
          <div className="assessment-preview-wrap">
            <img id="assessment-preview-title" className="assessment-preview-img" src={assessmentPreview} alt={t('admin.clientMgmt.assessmentPhotosTitle', 'Physical Assessment Photos')} />
          </div>
        </Modal>
      )}
      </section>
      </div>
    </main>
  );
}

function Footer({ t }) {
  return (
    <footer className="site-footer">
      <div className="brand-mark footer-brand">
        <EmMark />
        <span>
          <strong>Elevate</strong>
          <small>with Malek</small>
        </span>
      </div>
      <p>{t('footer.tagline')}</p>

      <div className="footer-social">
        <a
          href={contactInfo.whatsappLink}
          target="_blank"
          rel="noopener noreferrer"
          className="social-btn whatsapp"
          aria-label={t('footer.whatsapp')}
          title={t('footer.whatsapp')}
        >
          <span className="svgContainer">
            <svg fill="white" className="svgIcon" viewBox="0 0 448 512" height="1.3em" xmlns="http://www.w3.org/2000/svg">
              <path d="M380.9 97.1C339 55.1 283.2 32 223.9 32c-122.4 0-222 99.6-222 222 0 39.1 10.2 77.3 29.6 111L0 480l117.7-30.9c32.4 17.7 68.9 27 106.1 27h.1c122.3 0 224.1-99.6 224.1-222 0-59.3-25.2-115-67.1-157zm-157 341.6c-33.2 0-65.7-8.9-94-25.7l-6.7-4-69.8 18.3L72 359.2l-4.4-7c-18.5-29.4-28.2-63.3-28.2-98.2 0-101.7 82.8-184.5 184.6-184.5 49.3 0 95.6 19.2 130.4 54.1 34.8 34.9 56.2 81.2 56.1 130.5 0 101.8-84.9 184.6-186.6 184.6zm101.2-138.2c-5.5-2.8-32.8-16.2-37.9-18-5.1-1.9-8.8-2.8-12.5 2.8-3.7 5.6-14.3 18-17.6 21.8-3.2 3.7-6.5 4.2-12 1.4-32.6-16.3-54-29.1-75.5-66-5.7-9.8 5.7-9.1 16.3-30.3 1.8-3.7.9-6.9-.5-9.7-1.4-2.8-12.5-30.1-17.1-41.2-4.5-10.8-9.1-9.3-12.5-9.5-3.2-.2-6.9-.2-10.6-.2-3.7 0-9.7 1.4-14.8 6.9-5.1 5.6-19.4 19-19.4 46.3 0 27.3 19.9 53.7 22.6 57.4 2.8 3.7 39.1 59.7 94.8 83.8 35.2 15.2 49 16.5 66.6 13.9 10.7-1.6 32.8-13.4 37.4-26.4 4.6-13 4.6-24.1 3.2-26.4-1.3-2.5-5-3.9-10.5-6.6z" />
            </svg>
          </span>
          <span className="BG" />
        </a>
        <a
          href={contactInfo.instagramLink}
          target="_blank"
          rel="noopener noreferrer"
          className="social-btn instagram"
          aria-label={t('footer.instagram')}
          title={t('footer.instagram')}
        >
          <span className="svgContainer">
            <svg fill="white" className="svgIcon" viewBox="0 0 448 512" height="1.3em" xmlns="http://www.w3.org/2000/svg">
              <path d="M224.1 141c-63.6 0-114.9 51.3-114.9 114.9s51.3 114.9 114.9 114.9S339 319.5 339 255.9 287.7 141 224.1 141zm0 189.6c-41.1 0-74.7-33.5-74.7-74.7s33.5-74.7 74.7-74.7 74.7 33.5 74.7 74.7-33.6 74.7-74.7 74.7zm146.4-194.3c0 14.9-12 26.8-26.8 26.8-14.9 0-26.8-12-26.8-26.8s12-26.8 26.8-26.8 26.8 12 26.8 26.8zm76.1 27.2c-1.7-35.9-9.9-67.7-36.2-93.9-26.2-26.2-58-34.4-93.9-36.2-37-2.1-147.9-2.1-184.9 0-35.8 1.7-67.6 9.9-93.9 36.1s-34.4 58-36.2 93.9c-2.1 37-2.1 147.9 0 184.9 1.7 35.9 9.9 67.7 36.2 93.9s58 34.4 93.9 36.2c37 2.1 147.9 2.1 184.9 0 35.9-1.7 67.7-9.9 93.9-36.2 26.2-26.2 34.4-58 36.2-93.9 2.1-37 2.1-147.8 0-184.8zM398.8 388c-7.8 19.6-22.9 34.7-42.6 42.6-29.5 11.7-99.5 9-132.1 9s-102.7 2.6-132.1-9c-19.6-7.8-34.7-22.9-42.6-42.6-11.7-29.5-9-99.5-9-132.1s-2.6-102.7 9-132.1c7.8-19.6 22.9-34.7 42.6-42.6 29.5-11.7 99.5-9 132.1-9s102.7-2.6 132.1 9c19.6 7.8 34.7 22.9 42.6 42.6 11.7 29.5 9 99.5 9 132.1s2.7 102.7-9 132.1z" />
            </svg>
          </span>
          <span className="BG" />
        </a>
        <a
          href={contactInfo.facebookLink}
          target="_blank"
          rel="noopener noreferrer"
          className="social-btn facebook"
          aria-label={t('footer.facebook')}
          title={t('footer.facebook')}
        >
          <span className="svgContainer">
            <svg fill="white" className="svgIcon" viewBox="0 0 320 512" height="1.3em" xmlns="http://www.w3.org/2000/svg">
              <path d="M279.14 288l14.22-92.66h-88.91v-60.13c0-25.35 12.42-50.06 52.24-50.06h40.42V6.26S260.43 0 225.36 0c-73.22 0-121.08 44.38-121.08 124.72v70.62H22.89V288h81.39v224h100.17V288z" />
            </svg>
          </span>
          <span className="BG" />
        </a>
      </div>

      <span>© 2026 Elevate with Malek. {t('footer.rights')}</span>
    </footer>
  );
}

export default App;

function OnboardingWizard({ language, onComplete, profile, t, userId }) {
  const [step, setStep] = useState(1);
  const { overrides: packageOverrides } = usePackageOverrides();
  const assignedPackage = packages.find((pkg) => pkg.id === (profile?.packageId || 'momentum')) || packages[1];
  const [form, setForm] = useState({
    displayName: profile?.displayName || '',
    gender: profile?.gender || 'm',
    age: profile?.age || 25,
    height: profile?.height || 175,
    weight: profile?.weight || 80,
    targetWeight: profile?.targetWeight || 72,
    activityLevel: profile?.activityLevel || 1.375,
    mainGoal: profile?.mainGoal || 'lose_fat',
    postureConditions: profile?.postureConditions || ['normal'],
    workoutDaysPerWeek: profile?.boostTrialAssessment?.workoutDaysPerWeek || 4,
    dietAdherenceLevel: profile?.boostTrialAssessment?.dietAdherenceLevel || 'medium',
    primaryObstacle: profile?.boostTrialAssessment?.primaryObstacle || 'time_management',
    coachingCommitment: profile?.boostTrialAssessment?.coachingCommitment || 'high'
  });
  const [saving, setSaving] = useState(false);
  const [stepError, setStepError] = useState('');
  const [photoError, setPhotoError] = useState('');
  const [frontFile, setFrontFile] = useState(null);
  const [sideFile, setSideFile] = useState(null);
  const [frontPreview, setFrontPreview] = useState(profile?.assessmentFrontPhoto || '');
  const [sidePreview, setSidePreview] = useState(profile?.assessmentSidePhoto || '');
  const blobUrls = useRef([]);

  const forgetBlob = (url) => {
    if (url && url.startsWith('blob:')) {
      URL.revokeObjectURL(url);
      blobUrls.current = blobUrls.current.filter((item) => item !== url);
    }
  };

  useEffect(() => {
    const tracked = blobUrls.current;
    return () => {
      tracked.forEach((url) => URL.revokeObjectURL(url));
    };
  }, []);

  const validateProfileStep = () => {
    if (!String(form.displayName || '').trim()) {
      return t('onboarding.nameRequired', 'Please enter your name.');
    }
    const age = Number(form.age);
    if (!Number.isFinite(age) || age < 15 || age > 90) {
      return t('onboarding.ageRangeError', 'Age must be between 15 and 90.');
    }
    const height = Number(form.height);
    if (!Number.isFinite(height) || height < 120 || height > 230) {
      return t('onboarding.heightRangeError', 'Height must be between 120 and 230 cm.');
    }
    const weight = Number(form.weight);
    const targetWeight = Number(form.targetWeight);
    if (!Number.isFinite(weight) || weight < 30 || weight > 300) {
      return t('onboarding.weightRangeError', 'Weight must be between 30 and 300 kg.');
    }
    if (!Number.isFinite(targetWeight) || targetWeight < 30 || targetWeight > 300) {
      return t('onboarding.weightRangeError', 'Weight must be between 30 and 300 kg.');
    }
    return '';
  };

  const goToStep2 = () => {
    const error = validateProfileStep();
    setStepError(error);
    if (!error) setStep(2);
  };

  const togglePosture = (id) => {
    setForm((prev) => {
      let current = [...prev.postureConditions];
      if (id === 'normal') {
        return { ...prev, postureConditions: ['normal'] };
      }
      current = current.filter((item) => item !== 'normal');
      if (current.includes(id)) {
        current = current.filter((item) => item !== id);
        if (current.length === 0) current = ['normal'];
      } else {
        current.push(id);
      }
      return { ...prev, postureConditions: current };
    });
  };

  const MAX_PHOTO_MB = 5;

  const pickPhoto = (which, file) => {
    setPhotoError('');
    if (!file) return;
    if (!file.type || !file.type.startsWith('image/')) {
      setPhotoError(t('onboarding.photoTypeError', 'Please choose an image file (JPG or PNG).'));
      return;
    }
    if (file.size > MAX_PHOTO_MB * 1024 * 1024) {
      setPhotoError(t('onboarding.photoSizeError', 'Each photo must be smaller than 5 MB.'));
      return;
    }
    if (which === 'front') {
      forgetBlob(frontPreview);
      setFrontFile(file);
      const url = URL.createObjectURL(file);
      blobUrls.current.push(url);
      setFrontPreview(url);
    } else {
      forgetBlob(sidePreview);
      setSideFile(file);
      const url = URL.createObjectURL(file);
      blobUrls.current.push(url);
      setSidePreview(url);
    }
  };

  const clearPhoto = (which) => {
    setPhotoError('');
    if (which === 'front') {
      forgetBlob(frontPreview);
      setFrontFile(null);
      setFrontPreview('');
    } else {
      forgetBlob(sidePreview);
      setSideFile(null);
      setSidePreview('');
    }
  };
  const { tdee } = calculateBmrTdee(form.gender, form.age, form.height, form.weight, form.activityLevel);
  const isLoss = form.mainGoal === 'lose_fat';
  const isGain = form.mainGoal === 'build_muscle';
  const delta = isLoss ? -500 : isGain ? 300 : 0;
  const targetCalMid = Math.max(1200, Math.round((tdee + delta) / 50) * 50);
  const calMin = targetCalMid - 50;
  const calMax = targetCalMid + 50;
  const proteinMin = Math.round(1.8 * Number(form.targetWeight || form.weight));
  const proteinMax = Math.round(2.2 * Number(form.targetWeight || form.weight));

  const handleFinish = async () => {
    if (!frontPreview || !sidePreview) {
      setPhotoError(t('onboarding.photosRequired', 'Both a front photo and a side photo are required.'));
      return;
    }
    setSaving(true);
    setPhotoError('');
    try {
      let frontUrl = profile?.assessmentFrontPhoto || '';
      let sideUrl = profile?.assessmentSidePhoto || '';
      if (frontFile) {
        frontUrl = await uploadToCloudinary(frontFile, 'image', `clients/${userId}/assessment`);
      }
      if (sideFile) {
        sideUrl = await uploadToCloudinary(sideFile, 'image', `clients/${userId}/assessment`);
      }
      if (!frontUrl || !sideUrl) {
        throw new Error(t('onboarding.photosRequired', 'Both a front photo and a side photo are required.'));
      }
      const updates = {
      onboardingCompleted: true,
      displayName: String(form.displayName || '').trim() || profile?.displayName || '',
      gender: form.gender,
      age: Number(form.age),
      height: Number(form.height),
      weight: Number(form.weight),
      targetWeight: Number(form.targetWeight),
      activityLevel: Number(form.activityLevel),
      mainGoal: form.mainGoal,
      calculatedTdee: tdee,
      targetCaloriesMin: calMin,
      targetCaloriesMax: calMax,
      targetProteinMin: proteinMin,
      targetProteinMax: proteinMax,
      postureConditions: form.postureConditions,
      assessmentFrontPhoto: frontUrl,
      assessmentSidePhoto: sideUrl,
      boostTrialAssessment: {
        workoutDaysPerWeek: Number(form.workoutDaysPerWeek),
        dietAdherenceLevel: form.dietAdherenceLevel,
        primaryObstacle: form.primaryObstacle,
        coachingCommitment: form.coachingCommitment
      },
      updatedAt: serverTimestamp()
    };
      await onComplete(updates);
    } catch (err) {
      setPhotoError(err?.message || t('admin.saveFailed', 'Failed to save.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="onboarding-wizard-container">
      <div className="onboarding-header">
        <p className="eyebrow">{t('onboarding.eyebrow')}</p>
        <h2>{t('onboarding.title')}</h2>
        <p className="onboarding-subtitle">{t('onboarding.subtitle')}</p>
        <div className="overview-summary-grid">
          <div className="summary-card">
            <div className="summary-card-icon"><CircleDollarSign size={20} /></div>
            <div className="summary-card-content">
              <span className="summary-label">{t('onboarding.packageLabel', 'Your package')}</span>
              <strong>{getPackageText(t, assignedPackage.id, packageOverrides, language || 'en').name}</strong>
              <span className="summary-sub">{getPackageDurationText(getPackageDurationMonths(assignedPackage, packageOverrides), t)}</span>
            </div>
          </div>
        </div>
        <div className="wizard-steps-indicator">
          {[1, 2, 3, 4].map((s) => (
            <div key={s} className={`wizard-step-pill ${step === s ? 'active' : step > s ? 'completed' : ''}`}>
              <span>{s}</span>
            </div>
          ))}
        </div>
      </div>

      {step === 1 && (
        <div className="wizard-step-panel">
          <h3>{t('onboarding.step1Title')}</h3>
          <div className="wizard-form-grid">
            <label className="wide">
              {t('auth.name', 'Name')}
              <input value={form.displayName} onChange={(e) => setForm({ ...form, displayName: e.target.value })} placeholder={t('auth.namePlaceholder', 'Your full name')} />
            </label>
            <label>
              {t('onboarding.gender')}
              <select value={form.gender} onChange={(e) => setForm({ ...form, gender: e.target.value })}>
                <option value="m">{t('onboarding.male')}</option>
                <option value="f">{t('onboarding.female')}</option>
              </select>
            </label>
            <label>
              {t('onboarding.age')}
              <input type="number" value={form.age} onChange={(e) => setForm({ ...form, age: e.target.value })} min={15} max={90} />
            </label>
            <label>
              {t('onboarding.height')}
              <input type="number" value={form.height} onChange={(e) => setForm({ ...form, height: e.target.value })} min={120} max={230} />
            </label>
            <label>
              {t('onboarding.weight')}
              <input type="number" value={form.weight} onChange={(e) => setForm({ ...form, weight: e.target.value })} min={30} max={250} />
            </label>
            <label>
              {t('onboarding.targetWeight')}
              <input type="number" value={form.targetWeight} onChange={(e) => setForm({ ...form, targetWeight: e.target.value })} min={30} max={250} />
            </label>
            <label>
              {t('onboarding.goal')}
              <select value={form.mainGoal} onChange={(e) => setForm({ ...form, mainGoal: e.target.value })}>
                <option value="lose_fat">{t('onboarding.goals.lose_fat')}</option>
                <option value="maintain">{t('onboarding.goals.maintain')}</option>
                <option value="build_muscle">{t('onboarding.goals.build_muscle')}</option>
              </select>
            </label>
            <label className="wide">
              {t('onboarding.activity')}
              <select value={form.activityLevel} onChange={(e) => setForm({ ...form, activityLevel: e.target.value })}>
                <option value={1.2}>{t('onboarding.activityLevels.sedentary')}</option>
                <option value={1.375}>{t('onboarding.activityLevels.lightly_active')}</option>
                <option value={1.55}>{t('onboarding.activityLevels.moderately_active')}</option>
                <option value={1.725}>{t('onboarding.activityLevels.very_active')}</option>
              </select>
            </label>
          </div>
          {stepError && <p className="form-status">{stepError}</p>}
          <div className="wizard-actions">
            <span />
            <button className="primary-action compact" type="button" onClick={goToStep2}>
              {t('onboarding.nextStep')} <ArrowRight size={16} />
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="wizard-step-panel">
          <h3>{t('onboarding.step2Title')}</h3>
          <p className="admin-hint">{t('onboarding.postureSubtitle')}</p>
          <figure className="posture-guide">
            <img src={thriveGuide} alt={t('onboarding.postureGuideAlt', 'Posture alignment guide')} loading="lazy" decoding="async" />
            <figcaption>{t('onboarding.postureGuideCaption', 'Compare your posture in the mirror with the guide above, then pick what applies.')}</figcaption>
          </figure>
          <div className="posture-card-grid">
            {postureOptions.map((opt) => {
              const selected = form.postureConditions.includes(opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  className={`posture-card ${selected ? 'selected' : ''}`}
                  onClick={() => togglePosture(opt.id)}
                >
                  <span className="posture-icon">{opt.icon}</span>
                  <strong>{t(`onboarding.postures.${opt.id}`)}</strong>
                  {selected && <Check size={16} className="posture-check" />}
                </button>
              );
            })}
          </div>
          <div className="wizard-actions">
            <button className="switch-button" type="button" onClick={() => setStep(1)}>
              <ArrowLeft size={16} /> {t('onboarding.prevStep')}
            </button>
            <button className="primary-action compact" type="button" onClick={() => setStep(3)}>
              {t('onboarding.nextStep')} <ArrowRight size={16} />
            </button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="wizard-step-panel">
          <h3>{t('onboarding.step3Title')}</h3>
          <p className="admin-hint">{t('onboarding.boostSubtitle')}</p>
          <div className="wizard-form-grid">
            <label>
              {t('onboarding.workoutDays')}
              <input type="number" min={1} max={7} value={form.workoutDaysPerWeek} onChange={(e) => setForm({ ...form, workoutDaysPerWeek: e.target.value })} />
            </label>
            <label>
              {t('onboarding.dietAdherence')}
              <select value={form.dietAdherenceLevel} onChange={(e) => setForm({ ...form, dietAdherenceLevel: e.target.value })}>
                <option value="low">{t('onboarding.low')}</option>
                <option value="medium">{t('onboarding.medium')}</option>
                <option value="high">{t('onboarding.high')}</option>
              </select>
            </label>
            <label>
              {t('onboarding.primaryObstacle')}
              <select value={form.primaryObstacle} onChange={(e) => setForm({ ...form, primaryObstacle: e.target.value })}>
                <option value="time_management">{t('onboarding.obstacles.time_management')}</option>
                <option value="meal_prep">{t('onboarding.obstacles.meal_prep')}</option>
                <option value="consistency">{t('onboarding.obstacles.consistency')}</option>
                <option value="motivation">{t('onboarding.obstacles.motivation')}</option>
              </select>
            </label>
            <label>
              {t('onboarding.commitment')}
              <select value={form.coachingCommitment} onChange={(e) => setForm({ ...form, coachingCommitment: e.target.value })}>
                <option value="medium">{t('onboarding.medium')}</option>
                <option value="high">{t('onboarding.high')}</option>
              </select>
            </label>
          </div>
          <div className="wizard-actions">
            <button className="switch-button" type="button" onClick={() => setStep(2)}>
              <ArrowLeft size={16} /> {t('onboarding.prevStep')}
            </button>
            <button className="primary-action compact" type="button" onClick={() => setStep(4)}>
              {t('onboarding.nextStep')} <ArrowRight size={16} />
            </button>
          </div>
        </div>
      )}

      {step === 4 && (
        <div className="wizard-step-panel">
          <h3>{t('onboarding.step4Title')}</h3>
          <div className="posture-summary-box">
            <strong>{t('onboarding.photosTitle', 'Assessment photos (required)')}</strong>
            <p className="admin-hint">{t('onboarding.photosHint', 'Upload a clear front photo and a side photo. Your coach reviews them before approval.')}</p>
            <div className="wizard-form-grid">
              <label>
                {t('onboarding.frontPhoto', 'Front photo')}
                <input type="file" accept="image/*" onChange={(e) => pickPhoto('front', e.target.files?.[0] || null)} />
              </label>
              <label>
                {t('onboarding.sidePhoto', 'Side photo')}
                <input type="file" accept="image/*" onChange={(e) => pickPhoto('side', e.target.files?.[0] || null)} />
              </label>
            </div>
            <div className="result-slot-previews">
              <div className="result-slot-preview">
                {frontPreview ? (
                  <img src={frontPreview} alt={t('onboarding.frontPhoto', 'Front photo')} loading="lazy" decoding="async" />
                ) : (
                  <span>{t('onboarding.frontPhoto', 'Front photo')}</span>
                )}
              </div>
              <div className="result-slot-preview">
                {sidePreview ? (
                  <img src={sidePreview} alt={t('onboarding.sidePhoto', 'Side photo')} loading="lazy" decoding="async" />
                ) : (
                  <span>{t('onboarding.sidePhoto', 'Side photo')}</span>
                )}
              </div>
            </div>
            <div className="result-slot-actions">
              {(frontFile || frontPreview) && (
                <button className="switch-button" type="button" onClick={() => clearPhoto('front')}>
                  {t('onboarding.replaceFront', 'Replace front photo')}
                </button>
              )}
              {(sideFile || sidePreview) && (
                <button className="switch-button" type="button" onClick={() => clearPhoto('side')}>
                  {t('onboarding.replaceSide', 'Replace side photo')}
                </button>
              )}
            </div>
            {photoError && <p className="form-status">{photoError}</p>}
          </div>
          <div className="target-summary-cards">
            <div className="target-summary-card">
              <span>{t('onboarding.tdeeLabel')}</span>
              <strong>{tdee} kcal/day</strong>
            </div>
            <div className="target-summary-card highlight">
              <span>{t('onboarding.calorieTargetLabel')}</span>
              <strong>{calMin} - {calMax} kcal/day</strong>
            </div>
            <div className="target-summary-card">
              <span>{t('onboarding.proteinTargetLabel')}</span>
              <strong>{proteinMin} - {proteinMax} g/day</strong>
            </div>
          </div>
          <div className="posture-summary-box">
            <strong>{t('onboarding.postureSummary')}</strong>
            <div className="posture-chip-list">
              {form.postureConditions.map((cond) => (
                <span key={cond} className="posture-chip">{t(`onboarding.postures.${cond}`)}</span>
              ))}
            </div>
          </div>
          <div className="wizard-actions">
            <button className="switch-button" type="button" onClick={() => setStep(3)}>
              <ArrowLeft size={16} /> {t('onboarding.prevStep')}
            </button>
            <button className="primary-action compact" type="button" onClick={handleFinish} disabled={saving}>
              <Save size={18} /> {saving ? t('admin.uploading') : t('onboarding.completeOnboarding')}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
