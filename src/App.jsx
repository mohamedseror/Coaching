import React, { useCallback, useEffect, useId, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Check,
  ChevronRight,
  CircleDollarSign,
  Dumbbell,
  Flame,
  Globe2,
  ImageUp,
  LayoutDashboard,
  Lock,
  LogIn,
  LogOut,
  MessageCircle,
  Moon,
  Play,
  Plus,
  Save,
  Shield,
  Sun,
  Trash2,
  Upload,
  UserRound,
  Utensils,
  Video,
  X
} from 'lucide-react';
import { useAuth } from './providers/AuthProvider.jsx';
import { useLanguage } from './providers/LanguageProvider.jsx';
import {
  addDoc,
  askAiCoach,
  collection,
  db,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  hasFirebaseConfig,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where
} from './firebase';
import { uploadToCloudinary } from './cloudinary.js';
import { contactInfo, fallbackTransformations, fallbackVideos, packages, paymentDetails, paymentMethods, stats } from './data/content.js';
import { useFirestoreCollection, usePackageOverrides, usePublicResults, useStorageUrl } from './hooks/useFirestoreCollection.js';
import coachPhoto from './assets/coachPhoto.jpg';
import enTranslations from './i18n/en.json';
import arTranslations from './i18n/ar.json';
import { PhoneInput } from "react-international-phone";
import "react-international-phone/style.css";

const formatEgp = (value, language) =>
  new Intl.NumberFormat(language === 'ar' ? 'ar-EG' : 'en-EG', {
    style: 'currency',
    currency: 'EGP',
    maximumFractionDigits: 0
  }).format(value);

const getPackageText = (t, id, overrides, language) => {
  const base = t(`packages.items.${id}`);
  const override = overrides?.[id];
  const overrideName = override?.translations?.[language]?.name;
  return overrideName ? { ...base, name: overrideName } : base;
};

const getPackagePrice = (pkg, overrides) => {
  const override = overrides?.[pkg.id];
  return override?.price != null ? override.price : pkg.price;
};

const getPackageOriginalPrice = (pkg, overrides) => {
  const override = overrides?.[pkg.id];
  if (override && Object.prototype.hasOwnProperty.call(override, 'originalPrice')) {
    return override.originalPrice != null && override.originalPrice !== '' ? Number(override.originalPrice) : null;
  }
  return pkg.originalPrice || null;
};

const metricPresets = [
  { id: 'weight', labelKey: 'admin.metricWeight', unit: 'kg', color: '#123c3a', direction: 'down' },
  { id: 'waist', labelKey: 'admin.metricWaist', unit: 'cm', color: '#4b314d', direction: 'down' },
  { id: 'bodyFat', labelKey: 'admin.metricBodyFat', unit: '%', color: '#9f3d3d', direction: 'down' },
  { id: 'calories', labelKey: 'admin.metricCalories', unit: 'kcal', color: '#a89254', direction: 'neutral' },
  { id: 'protein', labelKey: 'admin.metricProtein', unit: 'g', color: '#65724a', direction: 'up' },
  { id: 'steps', labelKey: 'admin.metricSteps', unit: 'steps', color: '#276b73', direction: 'up' },
  { id: 'sleep', labelKey: 'admin.metricSleep', unit: 'h', color: '#3f5d9a', direction: 'up' },
  { id: 'water', labelKey: 'admin.metricWater', unit: 'L', color: '#348ca3', direction: 'up' },
  { id: 'energy', labelKey: 'admin.metricEnergy', unit: '/10', color: '#7b5aa6', direction: 'up' }
];

const createCheckinMetric = (type = 'weight') => ({
  id: `${type}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  type,
  value: ''
});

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

const buildAutoProgressChart = (progressHistory = [], myChart = null, profile = null, t = (path, fallback) => fallback || path) => {
  const baseChart = normalizeProgressChart(myChart, t);
  const existingMetrics = [...baseChart.metrics];

  const sortedHistory = [...progressHistory].sort(
    (a, b) => (a.createdAt?.seconds || 0) - (b.createdAt?.seconds || 0)
  );

  const weightPoints = sortedHistory
    .map((entry) => {
      const weightVal = Number.parseFloat(entry.weight || entry.metrics?.find((m) => m.type === 'weight')?.value);
      if (!Number.isFinite(weightVal)) return null;
      const dateStr = entry.createdAt?.seconds
        ? new Date(entry.createdAt.seconds * 1000).toISOString().split('T')[0]
        : '';
      return { date: dateStr, value: weightVal, note: entry.note || '' };
    })
    .filter(Boolean);

  if (weightPoints.length > 0 && !existingMetrics.some((m) => m.type === 'weight')) {
    existingMetrics.unshift({
      id: 'auto-weight',
      type: 'weight',
      label: t('admin.metricWeight', 'Weight'),
      unit: 'kg',
      color: '#123c3a',
      direction: 'down',
      goal: profile?.targetWeight ? Number(profile.targetWeight) : '',
      points: weightPoints
    });
  }

  const waistPoints = sortedHistory
    .map((entry) => {
      const waistVal = Number.parseFloat(entry.waist || entry.metrics?.find((m) => m.type === 'waist')?.value);
      if (!Number.isFinite(waistVal)) return null;
      const dateStr = entry.createdAt?.seconds
        ? new Date(entry.createdAt.seconds * 1000).toISOString().split('T')[0]
        : '';
      return { date: dateStr, value: waistVal, note: entry.note || '' };
    })
    .filter(Boolean);

  if (waistPoints.length > 0 && !existingMetrics.some((m) => m.type === 'waist')) {
    existingMetrics.push({
      id: 'auto-waist',
      type: 'waist',
      label: t('admin.metricWaist', 'Waist'),
      unit: 'cm',
      color: '#4b314d',
      direction: 'down',
      goal: '',
      points: waistPoints
    });
  }

  return {
    title: baseChart.title || t('admin.chartDefaultTitle', 'Progress dashboard'),
    metrics: existingMetrics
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

const isSameLocalDay = (timestamp, date = new Date()) => {
  const seconds = timestamp?.seconds;
  if (!seconds) return false;
  const itemDate = new Date(seconds * 1000);
  return (
    itemDate.getFullYear() === date.getFullYear() &&
    itemDate.getMonth() === date.getMonth() &&
    itemDate.getDate() === date.getDate()
  );
};

const formatProgressSummary = (entry, t, language) => {
  const parts = Array.isArray(entry.metrics)
    ? entry.metrics
        .map((metric) => {
          const preset = getMetricPreset(metric.type);
          const value = Number.parseFloat(metric.value);
          if (!Number.isFinite(value)) return '';
          return `${metric.label || t(preset.labelKey, preset.id)}: ${formatMetricValue(value, metric.unit ?? preset.unit, language)}`;
        })
        .filter(Boolean)
    : [];

  if (!parts.length && entry.weight) parts.push(`${t('admin.weightLabel')}: ${entry.weight}`);
  if (entry.waist) parts.push(`${t('admin.metricWaist', 'Waist')}: ${entry.waist} cm`);
  if (entry.bodyFat) parts.push(`${t('admin.metricBodyFat', 'Body fat')}: ${entry.bodyFat}%`);
  if (entry.energy) parts.push(`${t('admin.energyLabel')}: ${entry.energy}/10`);
  return parts.length ? parts.join(' · ') : t('dashboard.noMeasurements', 'No measurements added');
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
  const { user, isAdmin, logout } = useAuth();
  const [view, setView] = useState('home');
  const [theme, setTheme] = useState(() => localStorage.getItem('elevate-theme') || 'light');
  const [selectedPackage, setSelectedPackage] = useState('momentum');
  const [authOpen, setAuthOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [pendingCheckout, setPendingCheckout] = useState(null);
  const [showIntro, setShowIntro] = useState(() => !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const [activeSection, setActiveSection] = useState('home');
  const packageOverrides = usePackageOverrides();

  useEffect(() => {
    if (!showIntro) return undefined;
    const timer = window.setTimeout(() => setShowIntro(false), 2000);
    return () => window.clearTimeout(timer);
  }, [showIntro]);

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

  const goTo = (target) => {
    if (target === 'dashboard' && !user) {
      setAuthOpen(true);
      return;
    }
    setView(target);
    if (target === 'home') window.setTimeout(() => document.getElementById('home')?.scrollIntoView({ behavior: 'smooth' }), 0);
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
      {showIntro && <BrandIntro />}
      <Nav
        activeSection={activeSection}
        isAdmin={isAdmin}
        language={language}
        onAuth={openAuth}
        onGo={goTo}
        onLanguage={setLanguage}
        onLogout={logout}
        onTheme={() => setTheme((current) => (current === 'dark' ? 'light' : 'dark'))}
        t={t}
        theme={theme}
        user={user}
        view={view}
      />

      {view === 'dashboard' ? (
        <Dashboard t={t} language={language} onGo={goTo} />
      ) : view === 'admin' ? (
        <AdminPanel t={t} language={language} onGo={goTo} overrides={packageOverrides} />
      ) : (
        <main>
          <Hero t={t} onCheckout={() => startCheckout('momentum')} />
          <About t={t} />
          <Packages t={t} language={language} onCheckout={startCheckout} overrides={packageOverrides} />
          <Gallery t={t} />
          <HowItWorks t={t} />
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

function BrandIntro() {
  return (
    <div className="brand-intro" aria-hidden="true">
      <div className="intro-orbit">
        <span />
        <span />
      </div>
      <div className="intro-mark">E/M</div>
      <div className="intro-wordmark">
        <strong>Elevate</strong>
        <span>with Malek</span>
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

function Nav({ activeSection, isAdmin, language, onAuth, onGo, onLanguage, onLogout, onTheme, t, theme, user, view }) {
  const navItems = [
    ['home', t('nav.home')],
    ['about', t('nav.about')],
    ['packages', t('nav.packages')],
    ['gallery', t('nav.gallery')]
  ];

  const handleAnchor = (id) => {
    onGo('home');
    window.setTimeout(() => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth' }), 20);
  };

  return (
    <header className="site-header">
      <button className="brand-mark" type="button" onClick={() => onGo('home')} aria-label="Elevate with Malek">
        <span className="brand-symbol">E/M</span>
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

      <div className="nav-actions">
        <button className="icon-button theme-toggle" type="button" onClick={onTheme} title={theme === 'dark' ? t('nav.lightMode', 'Light mode') : t('nav.darkMode', 'Dark mode')} aria-label={theme === 'dark' ? t('nav.lightMode', 'Light mode') : t('nav.darkMode', 'Dark mode')}>
          {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
          <span>{theme === 'dark' ? t('nav.light', 'Light') : t('nav.dark', 'Dark')}</span>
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
          <button className="text-button dark" type="button" onClick={onAuth}>
            <LogIn size={18} />
            {t('nav.signin')}
          </button>
        )}
      </div>
    </header>
  );
}

function Hero({ t, onCheckout }) {
  const markers = t('hero.markers', []);
  const systemItems = t('hero.systemItems', []);
  const stageRef = useRef(null);
  const [stageVisible, setStageVisible] = useState(false);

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
      <div className="hero-copy">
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
      </div>

      <div className="elevation-visual" aria-label={t('hero.visualTitle')}>
        <div className={`hero-stage ${stageVisible ? 'is-visible' : ''}`} ref={stageRef}>
          <div className="coach-hero-frame">
            <img src={coachPhoto} alt={t('about.coachLabel')} />
          </div>
          <div className="weekly-system-card">
            <span>{t('hero.systemLabel', 'This week')}</span>
            <strong>{t('hero.systemTitle', 'Clear plan. Simple execution.')}</strong>
            <div className="system-items">
              {systemItems.map((item, index) => (
                <div key={item} className="system-item">
                  <span>{index + 1}</span>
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

function About({ t }) {
  const [portraitFailed, setPortraitFailed] = useState(false);

  return (
    <section id="about" className="section about-section" aria-labelledby="about-heading">
      <div className="section-heading">
        <p className="eyebrow">{t('about.eyebrow')}</p>
        <h2 id="about-heading">{t('about.title')}</h2>
      </div>
      <div className="about-grid">
        <figure className="coach-portrait">
          <div className="portrait-frame" data-label={t('about.coachLabel')}>
            {!portraitFailed ? (
              <img
                src={coachPhoto}
                alt={t('about.coachLabel')}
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

function Packages({ t, language, onCheckout, overrides }) {
  return (
    <section id="packages" className="section packages-section" aria-labelledby="packages-heading">
      <div className="section-heading narrow">
        <p className="eyebrow">{t('packages.eyebrow')}</p>
        <h2 id="packages-heading">{t('packages.title')}</h2>
      </div>
      <div className="package-grid" role="list">
        {packages.map((pkg) => {
          const text = getPackageText(t, pkg.id, overrides, language);
          const price = getPackagePrice(pkg, overrides);
          const originalPrice = getPackageOriginalPrice(pkg, overrides);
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
              </header>
              <div className="price-line">
                {originalPrice && originalPrice > price && <del>{formatEgp(originalPrice, language)}</del>}
                <strong>{formatEgp(price, language)}</strong>
                <span>{t('packages.monthly')}</span>
              </div>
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
      </div>
    </section>
  );
}

function Gallery({ t }) {
  const results = usePublicResults(fallbackTransformations);
  return (
    <section id="gallery" className="section gallery-section" aria-labelledby="gallery-heading">
      <div className="section-heading split">
        <div>
          <p className="eyebrow">{t('gallery.eyebrow')}</p>
          <h2 id="gallery-heading">{t('gallery.title')}</h2>
        </div>
        <p className="section-lead">{t('gallery.body')}</p>
      </div>
      {results.length === 0 ? (
        <p className="empty-state">{t('gallery.empty', 'Results will appear here soon.')}</p>
      ) : (
        <div className="transformation-grid" role="list">
          {results.map((item) => (
            <TransformationCard item={item} key={item.id} t={t} />
          ))}
        </div>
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

function ImagePanel({ after, label, src }) {
  return (
    <div className={`image-panel ${after ? 'after' : 'before'}`}>
      {src ? (
        <img src={src} alt={label} loading="lazy" decoding="async" />
      ) : (
        <span className="image-placeholder">{label}</span>
      )}
    </div>
  );
}

function HowItWorks({ t }) {
  const items = t('how.items', []);
  return (
    <section className="section how-section" aria-labelledby="how-heading">
      <div className="section-heading narrow">
        <p className="eyebrow">{t('how.eyebrow')}</p>
        <h2 id="how-heading">{t('how.title')}</h2>
      </div>
      <ol className="rhythm-list">
        {items.map((item, index) => (
          <li key={item.title}>
            <span className="rhythm-dot">{index + 1}</span>
            <div>
              <h3>{item.title}</h3>
              <p>{item.body}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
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
  const currentPackage = packages.find((pkg) => pkg.id === selectedPackage) || packages[1];
  const text = getPackageText(t, currentPackage.id, overrides, language);
  const price = getPackagePrice(currentPackage, overrides);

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

      const receiptPath = await uploadToCloudinary(receipt, 'image', 'receipts');
      const fullContact = `+${phone}`;

      await addDoc(collection(db, 'checkoutReservations'), {
        name,
        contact: fullContact,
        userId: user?.uid || null,
        packageId: selectedPackage,
        paymentMethod: method,
        notes,
        receiptPath,
        status: 'pending',
        createdAt: serverTimestamp()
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
            {text.name} · {formatEgp(price, language)}
          </strong>
        </div>
      </div>

      {!submitted ? (
        <form className="checkout-form" onSubmit={submitReservation}>
          <label>
            {t('checkout.selected')}
            <select value={selectedPackage} onChange={(event) => setSelectedPackage(event.target.value)}>
              {packages.map((pkg) => (
                <option value={pkg.id} key={pkg.id}>
                  {getPackageText(t, pkg.id, overrides, language).name}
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
                <strong>{paymentDetails[method].label}: {paymentDetails[method].value}</strong>
                {paymentDetails[method].qr && (
                  <img className="payment-qr" src={paymentDetails[method].qr} alt={`${paymentDetails[method].label} QR code`} />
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
  'auth/network-request-failed': 'network'
};

function friendlyAuthError(error, t) {
  const key = authErrorMap[error?.code] || 'generic';
  return t(`auth.errors.${key}`);
}

function AuthSection({ onDashboard, setOpen, t }) {
  const auth = useAuth();
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [error, setError] = useState('');
  const [resetStatus, setResetStatus] = useState('');

  useEffect(() => {
    if (auth.user) {
      setOpen(false);
      onDashboard();
    }
  }, [auth.user, onDashboard, setOpen]);

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    try {
      if (!auth.configured) throw new Error(t('auth.configMissing'));
      if (mode === 'login') await auth.login(form.email, form.password);
      else await auth.signup(form.name, form.email, form.password);
    } catch (err) {
      setError(err.code ? friendlyAuthError(err, t) : err.message);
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
    setError('');
    try {
      if (!auth.configured) throw new Error(t('auth.configMissing'));
      await auth.loginWithGoogle();
    } catch (err) {
      setError(err.code ? friendlyAuthError(err, t) : err.message);
    }
  }

  return (
    <div className="auth-panel modal-content">
      <div>
        <p className="eyebrow">{t('nav.signin')}</p>
        <h2 id="auth-title">{t('auth.title')}</h2>
        <p>{t('auth.subtitle')}</p>
        {!hasFirebaseConfig && <p className="config-note">{t('auth.configMissing')}</p>}
      </div>
      <form onSubmit={handleSubmit} className="auth-form">
        {mode === 'signup' && (
          <label>
            {t('auth.name')}
            <input value={form.name} onChange={(event) => setForm({ ...form, name: event.target.value })} required />
          </label>
        )}
        <label>
          {t('auth.email')}
          <input type="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} required />
        </label>
        <label>
          {t('auth.password')}
          <input type="password" value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} required minLength={6} />
        </label>
        {mode === 'login' && (
          <button className="forgot-password-link" type="button" onClick={handleForgotPassword}>
            {t('auth.forgotPassword')}
          </button>
        )}
        {resetStatus && <p className="form-status">{resetStatus}</p>}
        <button className="primary-action" type="submit">
          <LogIn size={18} />
          {mode === 'login' ? t('auth.login') : t('auth.signup')}
        </button>
        <button className="google-button" type="button" onClick={handleGoogle}>
          <Globe2 size={18} />
          {t('auth.google')}
        </button>
        <button className="switch-button" type="button" onClick={() => setMode(mode === 'login' ? 'signup' : 'login')}>
          {mode === 'login' ? t('auth.switchToSignup') : t('auth.switchToLogin')}
        </button>
        {(error || auth.authError) && <p className="form-error">{error || auth.authError}</p>}
      </form>
    </div>
  );
}

function Dashboard({ language, onGo, t }) {
  const { user, profile, hasActiveSubscription, isAdmin, resendVerification, refreshProfile } = useAuth();
  const { items: allVideos } = useFirestoreCollection('videos', fallbackVideos, 24);
  const videos = isAdmin ? allVideos : allVideos.filter((video) => !video.packageId || video.packageId === profile?.packageId);
  const [activeTab, setActiveTab] = useState('overview');
  const [nutritionPlan, setNutritionPlan] = useState('');
  const [progress, setProgress] = useState({ metrics: [createCheckinMetric('weight')], energy: '7', note: '' });
  const [progressHistory, setProgressHistory] = useState([]);
  const [myPhotos, setMyPhotos] = useState([]);
  const [myChart, setMyChart] = useState(null);
  const [status, setStatus] = useState('');
  const [resendStatus, setResendStatus] = useState('');

  // Daily Food Log State
  const todayStr = new Date().toISOString().split('T')[0];
  const [dailyLog, setDailyLog] = useState({
    date: todayStr,
    waterIntakeLiters: 2.5,
    waterGoalLiters: 3.0,
    meals: [
      {
        mealName: 'Breakfast',
        planned: '3 eggs + toast',
        actual: '3 eggs + toast',
        status: 'as_planned',
        plannedCalories: 400,
        actualCalories: 400,
        plannedProtein: 24,
        actualProtein: 24
      },
      {
        mealName: 'Lunch',
        planned: '200g chicken breast + rice + salad',
        actual: '200g chicken breast + rice + salad',
        status: 'as_planned',
        plannedCalories: 700,
        actualCalories: 700,
        plannedProtein: 55,
        actualProtein: 55
      }
    ],
    totals: {
      plannedCalories: 2100,
      actualCalories: 1950,
      plannedProtein: 160,
      actualProtein: 145,
      adherencePercentage: 92
    }
  });
  const [dailyLogStatus, setDailyLogStatus] = useState('');
  const [proposedPlans, setProposedPlans] = useState([]);

  const isPasswordAccount = user?.providerData?.[0]?.providerId === 'password';
  const needsVerification = !isAdmin && isPasswordAccount && !user?.emailVerified;
  const submittedToday = progressHistory.some((entry) => isSameLocalDay(entry.createdAt));

  async function handleResend() {
    setResendStatus('');
    try {
      await resendVerification();
      setResendStatus(t('dashboard.verificationSent'));
    } catch {
      setResendStatus(t('auth.errors.generic'));
    }
  }

  const loadProgressHistory = useCallback(async () => {
    if (!db || !user) return;
    const snapshot = await getDocs(query(collection(db, 'progress'), where('userId', '==', user.uid)));
    const rows = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
    rows.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
    setProgressHistory(rows);
  }, [user]);

  useEffect(() => {
    let cancelled = false;
    async function loadPlan() {
      if (!db || !user) return;
      const snapshot = await getDoc(doc(db, 'nutritionPlans', user.uid));
      if (!cancelled && snapshot.exists()) setNutritionPlan(snapshot.data().body || '');
    }
    async function loadDailyLog() {
      if (!db || !user) return;
      const docId = `${user.uid}_${todayStr}`;
      const snapshot = await getDoc(doc(db, 'dailyLogs', docId));
      if (!cancelled && snapshot.exists()) {
        setDailyLog(snapshot.data());
      }
    }
    async function loadProposedPlans() {
      if (!db || !user) return;
      const q = query(collection(db, 'proposedPlans'), where('userId', '==', user.uid));
      const snapshot = await getDocs(q);
      if (!cancelled) {
        setProposedPlans(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
      }
    }
    loadPlan();
    loadDailyLog();
    loadProposedPlans();
    loadProgressHistory();
    return () => {
      cancelled = true;
    };
  }, [loadProgressHistory, user, todayStr]);

  useEffect(() => {
    if (!db || !user) {
      setMyPhotos([]);
      return undefined;
    }
    return onSnapshot(
      doc(db, 'clientTransformations', user.uid),
      (snapshot) => {
        setMyPhotos(snapshot.exists() ? [{ id: snapshot.id, ...snapshot.data() }] : []);
      },
      () => {
        setMyPhotos([]);
      }
    );
  }, [user]);

  async function saveDailyLog(event) {
    if (event) event.preventDefault();
    setDailyLogStatus('');
    if (!db || !user) return;
    const docId = `${user.uid}_${todayStr}`;

    // Recalculate totals deterministically
    let pCals = 0, aCals = 0, pProt = 0, aProt = 0, pCarbs = 0, aCarbs = 0, pFat = 0, aFat = 0;
    let adheredMeals = 0;
    const meals = dailyLog.meals || [];

    meals.forEach((m) => {
      pCals += Number(m.plannedCalories || 0);
      aCals += Number(m.actualCalories || 0);
      pProt += Number(m.plannedProtein || 0);
      aProt += Number(m.actualProtein || 0);
      pCarbs += Number(m.plannedCarbs || 0);
      aCarbs += Number(m.actualCarbs || 0);
      pFat += Number(m.plannedFat || 0);
      aFat += Number(m.actualFat || 0);
      if (m.status === 'as_planned') adheredMeals += 1;
    });

    const mealAdherencePct = meals.length > 0 ? Math.round((adheredMeals / meals.length) * 100) : 100;
    const macroAdherence = pCals > 0 ? Math.min(100, Math.round((aCals / pCals) * 100)) : 100;

    const logData = {
      ...dailyLog,
      userId: user.uid,
      date: todayStr,
      totals: {
        plannedCalories: pCals,
        actualCalories: aCals,
        plannedProtein: pProt,
        actualProtein: aProt,
        plannedCarbs: pCarbs,
        actualCarbs: aCarbs,
        plannedFat: pFat,
        actualFat: aFat,
        mealAdherencePercentage: mealAdherencePct,
        adherencePercentage: macroAdherence
      },
      updatedAt: serverTimestamp()
    };

    await setDoc(doc(db, 'dailyLogs', docId), logData, { merge: true });
    setDailyLog(logData);
    setDailyLogStatus(t('dashboard.saved', 'Progress saved'));
  }

  function addMeal() {
    setDailyLog((prev) => ({
      ...prev,
      meals: [
        ...(prev.meals || []),
        {
          mealName: `Meal ${(prev.meals?.length || 0) + 1}`,
          planned: '',
          actual: '',
          status: 'as_planned',
          plannedCalories: 300,
          actualCalories: 300,
          plannedProtein: 20,
          actualProtein: 20
        }
      ]
    }));
  }

  function updateMeal(index, patch) {
    setDailyLog((prev) => {
      const meals = [...(prev.meals || [])];
      meals[index] = { ...meals[index], ...patch };
      return { ...prev, meals };
    });
  }

  function removeMeal(index) {
    setDailyLog((prev) => ({
      ...prev,
      meals: (prev.meals || []).filter((_, i) => i !== index)
    }));
  }

  useEffect(() => {
    if (!db || !user) {
      setMyChart(null);
      return undefined;
    }
    return onSnapshot(
      doc(db, 'progressCharts', user.uid),
      (snapshot) => {
        setMyChart(snapshot.exists() ? snapshot.data() : null);
      },
      () => {
        setMyChart(null);
      }
    );
  }, [user]);

  async function saveProgress(event) {
    event.preventDefault();
    setStatus('');
    if (submittedToday) {
      setStatus(t('dashboard.alreadySubmitted', 'You already sent today’s check-in. Come back tomorrow.'));
      return;
    }
    const metrics = progress.metrics
      .map((metric) => {
        const preset = getMetricPreset(metric.type);
        const value = Number.parseFloat(metric.value);
        return {
          type: preset.id,
          label: t(preset.labelKey, preset.id),
          unit: preset.unit,
          value: Number.isFinite(value) ? value : null
        };
      })
      .filter((metric) => metric.value != null);
    if (!metrics.length && !progress.note.trim()) {
      setStatus(t('dashboard.measurementRequired', 'Add at least one measurement or note before saving.'));
      return;
    }
    const metricMap = metrics.reduce((acc, metric) => ({ ...acc, [metric.type]: metric.value }), {});
    if (db && user) {
      await addDoc(collection(db, 'progress'), {
        userId: user.uid,
        metrics,
        energy: progress.energy,
        note: progress.note.trim(),
        reflection: progress.note.trim(),
        weight: metricMap.weight ?? '',
        waist: metricMap.waist ?? '',
        bodyFat: metricMap.bodyFat ?? '',
        createdAt: serverTimestamp()
      });
      await loadProgressHistory();
    }
    setProgress({ metrics: [createCheckinMetric('weight')], energy: '7', note: '' });
    setStatus(t('dashboard.saved'));
  }

  function addProgressMetric() {
    setProgress((current) => ({ ...current, metrics: [...current.metrics, createCheckinMetric('waist')] }));
  }

  function updateProgressMetric(metricId, patch) {
    setProgress((current) => ({
      ...current,
      metrics: current.metrics.map((metric) => (metric.id === metricId ? { ...metric, ...patch } : metric))
    }));
  }

  function removeProgressMetric(metricId) {
    setProgress((current) => ({
      ...current,
      metrics: current.metrics.length > 1 ? current.metrics.filter((metric) => metric.id !== metricId) : current.metrics
    }));
  }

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
          <button className="primary-action compact" type="button" onClick={handleResend}>
            {t('dashboard.resendVerification')}
          </button>
          {resendStatus && <p className="form-status">{resendStatus}</p>}
        </div>
      ) : !isAdmin && !hasActiveSubscription ? (
        <div className="verify-panel">
          <Lock size={26} />
          <h2>{t('dashboard.pendingTitle')}</h2>
          <p>{t('dashboard.pendingBody')}</p>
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
        </div>
      ) : !profile?.onboardingCompleted ? (
        <OnboardingWizard
          profile={profile}
          t={t}
          onComplete={async (updates) => {
            if (db && user) {
              await setDoc(doc(db, 'users', user.uid), updates, { merge: true });
              await refreshProfile();
            }
          }}
        />
      ) : (
      <div className="tabbed-dashboard-container">
        <nav className="dashboard-tabs-bar" aria-label="Dashboard Tabs">
          {[
            ['overview', t('dashboard.tabs.overview', 'Overview'), <LayoutDashboard key="ov" size={16} />],
            ['nutrition', t('dashboard.tabs.nutrition', 'Nutrition'), <Utensils key="nu" size={16} />],
            ['dailyTracking', t('dashboard.tabs.dailyTracking', 'Daily Tracking'), <BarChart3 key="dt" size={16} />],
            ['progress', t('dashboard.tabs.progress', 'Progress'), <Flame key="pr" size={16} />],
            ['gallery', t('dashboard.tabs.gallery', 'Before & After'), <ImageUp key="ba" size={16} />],
            ['training', t('dashboard.tabs.training', 'Training & Videos'), <Dumbbell key="tr" size={16} />],
            ['profile', t('dashboard.tabs.profile', 'Profile & Assessment'), <UserRound key="pf" size={16} />]
          ].map(([key, label, icon]) => (
            <button
              key={key}
              type="button"
              className={`tab-btn ${activeTab === key ? 'active' : ''}`}
              onClick={() => setActiveTab(key)}
            >
              {icon}
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="tab-content-wrapper">
          {activeTab === 'overview' && (
            <div className="dashboard-grid">
              <section className="tool-panel wide">
                <div className="panel-title">
                  <Flame size={20} />
                  <h2>{t('dashboard.tabs.overview', 'Overview')}</h2>
                </div>
                <div className="target-summary-cards">
                  <div className="target-summary-card highlight">
                    <span>{t('onboarding.calorieTargetLabel', 'Daily Calories Target')}</span>
                    <strong>{profile?.targetCaloriesMin || 2000} - {profile?.targetCaloriesMax || 2200} kcal</strong>
                  </div>
                  <div className="target-summary-card">
                    <span>{t('onboarding.proteinTargetLabel', 'Daily Protein Target')}</span>
                    <strong>{profile?.targetProteinMin || 140} - {profile?.targetProteinMax || 160} g</strong>
                  </div>
                  <div className="target-summary-card">
                    <span>{"Today's Adherence"}</span>
                    <strong>{dailyLog.totals?.adherencePercentage || 100}%</strong>
                  </div>
                </div>
              </section>

              <section className="tool-panel">
                <div className="panel-title">
                  <Utensils size={20} />
                  <h2>{t('dashboard.nutrition')}</h2>
                </div>
                <p className="nutrition-copy">{nutritionPlan || t('dashboard.planFallback')}</p>
              </section>

              {normalizeProgressChart(myChart, t).metrics.length > 0 && (
                <section className="tool-panel wide">
                  <div className="panel-title">
                    <BarChart3 size={20} />
                    <h2>{t('dashboard.myChart')}</h2>
                  </div>
                  <ProgressChart chart={myChart} language={language} t={t} />
                </section>
              )}
            </div>
          )}

          {activeTab === 'nutrition' && (
            <div className="dashboard-grid">
              {/* END OF DAY SUMMARY PANEL */}
              <section className="tool-panel wide summary-panel">
                <div className="panel-title">
                  <Flame size={20} />
                  <div>
                    <h2>{t('dashboard.endOfDaySummary', 'End-of-Day Nutrition Summary')}</h2>
                    <p className="admin-hint">{t('dashboard.supposedVsActual', 'Planned Targets vs Actual Consumption')}</p>
                  </div>
                </div>

                <div className="macro-summary-grid">
                  <div className="macro-card">
                    <span>{t('dashboard.calories', 'Calories')}</span>
                    <strong>{dailyLog.totals?.actualCalories || 0} <small>/ {dailyLog.totals?.plannedCalories || 0} kcal</small></strong>
                    <div className="macro-diff-pill">
                      {t('dashboard.difference', 'Difference')}: {(dailyLog.totals?.actualCalories || 0) - (dailyLog.totals?.plannedCalories || 0)} kcal
                    </div>
                  </div>

                  <div className="macro-card">
                    <span>{t('dashboard.protein', 'Protein')}</span>
                    <strong>{dailyLog.totals?.actualProtein || 0}g <small>/ {dailyLog.totals?.plannedProtein || 0}g</small></strong>
                    <div className="macro-diff-pill">
                      {t('dashboard.difference', 'Difference')}: {(dailyLog.totals?.actualProtein || 0) - (dailyLog.totals?.plannedProtein || 0)}g
                    </div>
                  </div>

                  <div className="macro-card">
                    <span>{t('dashboard.carbs', 'Carbohydrates')}</span>
                    <strong>{dailyLog.totals?.actualCarbs || 0}g <small>/ {dailyLog.totals?.plannedCarbs || 0}g</small></strong>
                    <div className="macro-diff-pill">
                      {t('dashboard.difference', 'Difference')}: {(dailyLog.totals?.actualCarbs || 0) - (dailyLog.totals?.plannedCarbs || 0)}g
                    </div>
                  </div>

                  <div className="macro-card">
                    <span>{t('dashboard.fat', 'Fat')}</span>
                    <strong>{dailyLog.totals?.actualFat || 0}g <small>/ {dailyLog.totals?.plannedFat || 0}g</small></strong>
                    <div className="macro-diff-pill">
                      {t('dashboard.difference', 'Difference')}: {(dailyLog.totals?.actualFat || 0) - (dailyLog.totals?.plannedFat || 0)}g
                    </div>
                  </div>
                </div>

                <div className="adherence-bar-wrap">
                  <div className="adherence-item">
                    <span>{t('dashboard.overallAdherence', 'Overall Daily Adherence')}</span>
                    <strong>{dailyLog.totals?.adherencePercentage || 100}%</strong>
                  </div>
                  <div className="adherence-item">
                    <span>{t('dashboard.mealAdherence', 'Meal Adherence')}</span>
                    <strong>{dailyLog.totals?.mealAdherencePercentage || 100}%</strong>
                  </div>
                </div>
              </section>

              {/* DAILY FOOD LOGGING FORM */}
              <section className="tool-panel wide">
                <div className="panel-title">
                  <Utensils size={20} />
                  <h2>{t('dashboard.nutrition')}</h2>
                </div>
                <p className="nutrition-copy">{nutritionPlan || t('dashboard.planFallback')}</p>
              </section>

              <section className="tool-panel wide">
                <div className="panel-title">
                  <Utensils size={20} />
                  <h2>{t('dashboard.dailyFoodLog', 'Daily Food Logging')} ({dailyLog.date})</h2>
                </div>
                <form onSubmit={saveDailyLog} className="daily-food-form">
                  <div className="water-tracker-row">
                    <label>
                      {t('dashboard.waterTracker', 'Water Intake Tracker')} (Liters)
                      <div className="measurement-input-wrap">
                        <input
                          type="number"
                          step="0.1"
                          value={dailyLog.waterIntakeLiters || 0}
                          onChange={(e) => setDailyLog({ ...dailyLog, waterIntakeLiters: Number(e.target.value) })}
                        />
                        <span>/ {dailyLog.waterGoalLiters || 3.0} L</span>
                      </div>
                    </label>
                  </div>

                  <div className="logged-meals-list">
                    {(dailyLog.meals || []).map((meal, idx) => (
                      <div key={idx} className="logged-meal-card">
                        <div className="meal-card-header">
                          <input
                            type="text"
                            value={meal.mealName}
                            onChange={(e) => updateMeal(idx, { mealName: e.target.value })}
                            className="meal-name-input"
                          />
                          <select
                            value={meal.status || 'as_planned'}
                            onChange={(e) => updateMeal(idx, { status: e.target.value })}
                            className="meal-status-select"
                          >
                            <option value="as_planned">{t('dashboard.statusOptions.as_planned', 'Ate as planned')}</option>
                            <option value="substituted">{t('dashboard.statusOptions.substituted', 'Ate a different food')}</option>
                            <option value="partial">{t('dashboard.statusOptions.partial', 'Ate only part')}</option>
                            <option value="skipped">{t('dashboard.statusOptions.skipped', 'Did not eat')}</option>
                          </select>
                          <button
                            type="button"
                            className="icon-button danger"
                            onClick={() => removeMeal(idx)}
                          >
                            <X size={16} />
                          </button>
                        </div>

                        <div className="meal-inputs-grid">
                          <label>
                            {t('dashboard.plannedFood', 'Planned Food')}
                            <input
                              type="text"
                              value={meal.planned || ''}
                              onChange={(e) => updateMeal(idx, { planned: e.target.value })}
                            />
                          </label>
                          <label>
                            {t('dashboard.actualFood', 'Actual Food')}
                            <input
                              type="text"
                              value={meal.actual || ''}
                              onChange={(e) => updateMeal(idx, { actual: e.target.value })}
                              placeholder={meal.status === 'as_planned' ? meal.planned : 'What did you actually eat?'}
                            />
                          </label>
                          <label>
                            {t('dashboard.planned', 'Planned')} (Cal / Prot / Carbs / Fat)
                            <div className="macro-inputs-pair">
                              <input
                                type="number"
                                placeholder="kcal"
                                value={meal.plannedCalories || ''}
                                onChange={(e) => updateMeal(idx, { plannedCalories: Number(e.target.value) })}
                              />
                              <input
                                type="number"
                                placeholder="p(g)"
                                value={meal.plannedProtein || ''}
                                onChange={(e) => updateMeal(idx, { plannedProtein: Number(e.target.value) })}
                              />
                              <input
                                type="number"
                                placeholder="c(g)"
                                value={meal.plannedCarbs || ''}
                                onChange={(e) => updateMeal(idx, { plannedCarbs: Number(e.target.value) })}
                              />
                              <input
                                type="number"
                                placeholder="f(g)"
                                value={meal.plannedFat || ''}
                                onChange={(e) => updateMeal(idx, { plannedFat: Number(e.target.value) })}
                              />
                            </div>
                          </label>
                          <label>
                            {t('dashboard.actual', 'Actual')} (Cal / Prot / Carbs / Fat)
                            <div className="macro-inputs-pair">
                              <input
                                type="number"
                                placeholder="kcal"
                                value={meal.actualCalories || ''}
                                onChange={(e) => updateMeal(idx, { actualCalories: Number(e.target.value) })}
                              />
                              <input
                                type="number"
                                placeholder="p(g)"
                                value={meal.actualProtein || ''}
                                onChange={(e) => updateMeal(idx, { actualProtein: Number(e.target.value) })}
                              />
                              <input
                                type="number"
                                placeholder="c(g)"
                                value={meal.actualCarbs || ''}
                                onChange={(e) => updateMeal(idx, { actualCarbs: Number(e.target.value) })}
                              />
                              <input
                                type="number"
                                placeholder="f(g)"
                                value={meal.actualFat || ''}
                                onChange={(e) => updateMeal(idx, { actualFat: Number(e.target.value) })}
                              />
                            </div>
                          </label>
                        </div>
                      </div>
                    ))}
                    <button type="button" className="switch-button" onClick={addMeal}>
                      <Plus size={16} /> {t('dashboard.addMeal', 'Add Meal')}
                    </button>
                  </div>

                  <button type="submit" className="primary-action compact" style={{ marginTop: '1rem' }}>
                    <Save size={18} /> {t('dashboard.saveDailyLog', 'Save Daily Food Log')}
                  </button>
                  {dailyLogStatus && <p className="form-status">{dailyLogStatus}</p>}
                </form>
              </section>

              <section className="tool-panel wide">
                <div className="panel-title">
                  <Flame size={20} />
                  <h2>{t('dashboard.proposedPlans', 'Proposed Nutrition Plans')}</h2>
                </div>
                {proposedPlans.length === 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                    <p className="nutrition-copy">{t('dashboard.noProposedPlans', 'No proposed plans pending review.')}</p>
                    <button
                      type="button"
                      className="switch-button"
                      onClick={async () => {
                        if (!db || !user) return;
                        const newDocRef = doc(collection(db, 'proposedPlans'));
                        const sampleProposedPlan = {
                          userId: user.uid,
                          clientName: profile?.displayName || user.email || 'Client',
                          proposedBody: `AI/Coach Suggested Plan for ${profile?.displayName || 'Client'}:\n- Breakfast: 3 eggs, 2 slices whole wheat toast, 1/2 avocado\n- Lunch: 200g grilled chicken breast, 150g cooked white rice, mixed greens\n- Dinner: 200g salmon fillet, roasted sweet potato, steamed broccoli\n- Daily Target: ~2000 kcal | 150g Protein`,
                          status: 'pending_review',
                          createdAt: serverTimestamp()
                        };
                        await setDoc(newDocRef, sampleProposedPlan);
                        setProposedPlans((prev) => [{ id: newDocRef.id, ...sampleProposedPlan }, ...prev]);
                      }}
                    >
                      <Plus size={16} /> {t('dashboard.proposePlanCta', 'Request AI Plan Proposal')}
                    </button>
                  </div>
                ) : (
                  <div className="proposed-plans-list">
                    {proposedPlans.map((plan) => (
                      <div key={plan.id} className="proposed-plan-card">
                        <span className={`status-tag ${plan.status}`}>
                          {t(`dashboard.planStatus.${plan.status}`, plan.status)}
                        </span>
                        <p style={{ whiteSpace: 'pre-line' }}>{plan.proposedBody || plan.body}</p>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="tool-panel wide">
                <AiNutritionCoach t={t} user={user} />
              </section>
            </div>
          )}

          {activeTab === 'dailyTracking' && (
            <div className="dashboard-grid">
              <section className="tool-panel wide">
                <div className="panel-title">
                  <BarChart3 size={20} />
                  <h2>{t('dashboard.progress')}</h2>
                </div>
                <form className="progress-form" onSubmit={saveProgress}>
                  <div className="checkin-metric-list">
                    {progress.metrics.map((metric) => {
                      const preset = getMetricPreset(metric.type);
                      return (
                        <div className="checkin-metric-row" key={metric.id}>
                          <label>
                            {t('dashboard.measurementType', 'Measurement')}
                            <select value={metric.type} onChange={(event) => updateProgressMetric(metric.id, { type: event.target.value })}>
                              {metricPresets
                                .filter((item) => item.id !== 'energy')
                                .map((item) => (
                                  <option key={item.id} value={item.id}>
                                    {t(item.labelKey)}
                                  </option>
                                ))}
                            </select>
                          </label>
                          <label>
                            {t('dashboard.measurementValue', 'Value')}
                            <div className="measurement-input-wrap">
                              <input
                                type="number"
                                inputMode="decimal"
                                value={metric.value}
                                onChange={(event) => updateProgressMetric(metric.id, { value: event.target.value })}
                                placeholder={preset.unit}
                              />
                              <span>{preset.unit}</span>
                            </div>
                          </label>
                          <button className="icon-button danger" type="button" onClick={() => removeProgressMetric(metric.id)} disabled={progress.metrics.length === 1} title={t('dashboard.removeMeasurement', 'Remove measurement')}>
                            <X size={16} />
                          </button>
                        </div>
                      );
                    })}
                    <button className="switch-button checkin-add-button" type="button" onClick={addProgressMetric}>
                      <Plus size={16} />
                      {t('dashboard.addMeasurement', 'Add another measurement')}
                    </button>
                  </div>
                  <label className="energy-control">
                    <span>
                      {t('dashboard.energy')}
                      <strong>{progress.energy}/10</strong>
                    </span>
                    <input type="range" min="1" max="10" value={progress.energy} onChange={(event) => setProgress({ ...progress, energy: event.target.value })} />
                  </label>
                  <label>
                    {t('dashboard.notes', 'Notes')}
                    <textarea
                      value={progress.note}
                      onChange={(event) => setProgress({ ...progress, note: event.target.value })}
                      placeholder={t('dashboard.notesPlaceholder', "Anything Malek should know about today's check-in?")}
                    />
                  </label>
                  <button className="primary-action compact" type="submit" disabled={submittedToday}>
                    <Save size={18} />
                    {submittedToday ? t('dashboard.submittedToday', 'Submitted today') : t('dashboard.save')}
                  </button>
                  {submittedToday && <p className="field-hint">{t('dashboard.alreadySubmitted', "You already sent today's check-in. Come back tomorrow.")}</p>}
                  {status && <p className="form-status">{status}</p>}
                </form>
              </section>

              {progressHistory.length > 0 && (
                <section className="tool-panel wide">
                  <div className="client-progress-list dashboard-history">
                    <p className="admin-hint">{t('dashboard.history')}</p>
                    {progressHistory.map((entry) => (
                      <div className="progress-entry" key={entry.id}>
                        <span className="progress-summary">{formatProgressSummary(entry, t, language)}</span>
                        {(entry.note || entry.reflection) && <p className="progress-note">{entry.note || entry.reflection}</p>}
                        <span>
                          {t('admin.weightLabel')}: {entry.weight || '—'} · {t('admin.energyLabel')}: {entry.energy || '—'}/10
                        </span>
                        {entry.reflection && <p>{entry.reflection}</p>}
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}

          {activeTab === 'progress' && (
            <div className="dashboard-grid">
              {/* GOAL TIMELINE PROJECTION CARD */}
              {(() => {
                const currentW = Number(profile?.weight || 0);
                const targetW = Number(profile?.targetWeight || 0);
                if (currentW && targetW) {
                  const diff = Math.abs(currentW - targetW);
                  const estWeeks = Math.ceil(diff / 0.5);
                  return (
                    <section className="tool-panel wide highlight-projection-panel">
                      <div className="panel-title">
                        <Flame size={20} />
                        <div>
                          <h2>{t('dashboard.estimatedTimeToTarget', 'Estimated Time to Target')}</h2>
                          <p className="admin-hint">{t('dashboard.ratePerWeek', 'Average progress rate')}: ~0.5 kg / {t('dashboard.weeks', 'week')}</p>
                        </div>
                      </div>
                      <div className="goal-timeline-grid">
                        <div className="timeline-stat-box">
                          <span>{t('onboarding.weight', 'Current Weight')}</span>
                          <strong>{currentW} kg</strong>
                        </div>
                        <div className="timeline-stat-box highlight">
                          <span>{t('onboarding.targetWeight', 'Target Weight')}</span>
                          <strong>{targetW} kg</strong>
                        </div>
                        <div className="timeline-stat-box">
                          <span>{t('dashboard.estimatedTimeToTarget', 'Estimated Time')}</span>
                          <strong>~{estWeeks} {t('dashboard.weeks', 'weeks')}</strong>
                        </div>
                      </div>
                    </section>
                  );
                }
                return null;
              })()}

              {/* AUTOMATIC PROGRESS CHARTS */}
              {(() => {
                const autoChart = buildAutoProgressChart(progressHistory, myChart, profile, t);
                return autoChart.metrics.length > 0 ? (
                  <section className="tool-panel wide">
                    <div className="panel-title">
                      <BarChart3 size={20} />
                      <h2>{t('dashboard.myChart')}</h2>
                    </div>
                    <ProgressChart chart={autoChart} language={language} t={t} />
                  </section>
                ) : (
                  <p className="nutrition-copy">{t('dashboard.noChartData')}</p>
                );
              })()}
            </div>
          )}

          {activeTab === 'gallery' && (
            <div className="dashboard-grid">
              <section className="tool-panel wide">
                <div className="panel-title">
                  <ImageUp size={20} />
                  <div>
                    <h2>{t('dashboard.myProgress', 'Before & After Progress Photos')}</h2>
                    <p className="admin-hint">{t('dashboard.myProgressHint', 'Upload and track your progress photos over time.')}</p>
                  </div>
                </div>

                {/* CLIENT UPLOAD FORM */}
                <form
                  className="client-photo-upload-box"
                  onSubmit={async (e) => {
                    e.preventDefault();
                    const formEl = e.target;
                    const dateVal = formEl.elements.photoDate?.value || todayStr;
                    const captionVal = formEl.elements.photoCaption?.value || '';
                    const beforeFile = formEl.elements.photoBefore?.files?.[0];
                    const afterFile = formEl.elements.photoAfter?.files?.[0];

                    if (!beforeFile && !afterFile) {
                      setStatus('Please select at least one photo.');
                      return;
                    }
                    setStatus('Uploading progress photos...');
                    try {
                      let beforePath = '';
                      let afterPath = '';
                      if (beforeFile) beforePath = await uploadToCloudinary(beforeFile, 'image', `clients/${user.uid}`);
                      if (afterFile) afterPath = await uploadToCloudinary(afterFile, 'image', `clients/${user.uid}`);

                      const updates = {
                        userId: user.uid,
                        caption: captionVal || `Progress Photo (${dateVal})`,
                        date: dateVal,
                        updatedAt: serverTimestamp()
                      };
                      if (beforePath) updates.beforePath = beforePath;
                      if (afterPath) updates.afterPath = afterPath;

                      if (db && user) {
                        await setDoc(doc(db, 'clientTransformations', user.uid), updates, { merge: true });
                      }
                      setStatus(t('dashboard.saved', 'Progress saved'));
                      formEl.reset();
                    } catch (err) {
                      setStatus(err.message || t('auth.errors.generic'));
                    }
                  }}
                >
                  <div className="photo-inputs-grid">
                    <label>
                      {t('dashboard.photoDate', 'Photo Date')}
                      <input type="date" name="photoDate" defaultValue={todayStr} required />
                    </label>
                    <label>
                      {t('dashboard.initialPhoto', 'Initial / Before Photo')}
                      <input type="file" name="photoBefore" accept="image/*" />
                    </label>
                    <label>
                      {t('dashboard.currentPhoto', 'Current / After Photo')}
                      <input type="file" name="photoAfter" accept="image/*" />
                    </label>
                    <label className="wide">
                      {t('admin.caption', 'Caption / Note')}
                      <input type="text" name="photoCaption" placeholder="E.g., Week 4 check-in comparison" />
                    </label>
                  </div>
                  <button type="submit" className="primary-action compact">
                    <Upload size={18} /> {t('dashboard.uploadProgressPhoto', 'Upload Progress Photo')}
                  </button>
                  {status && <p className="form-status">{status}</p>}
                </form>
              </section>

              {myPhotos.length > 0 ? (
                <section className="tool-panel wide">
                  <div className="panel-title">
                    <ImageUp size={20} />
                    <h2>{t('dashboard.historicalPhotos', 'Historical Progress Photos')}</h2>
                  </div>
                  <div className="transformation-grid">
                    {myPhotos.map((item) => (
                      <TransformationCard item={item} key={item.id} t={t} />
                    ))}
                  </div>
                </section>
              ) : (
                <p className="admin-hint">{t('dashboard.myProgressHint')}</p>
              )}
            </div>
          )}

          {activeTab === 'training' && (
            <div className="dashboard-grid">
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
                </div>
                <button
                  type="button"
                  className="switch-button"
                  style={{ marginTop: '1rem' }}
                  onClick={async () => {
                    if (db && user) {
                      await setDoc(doc(db, 'users', user.uid), { onboardingCompleted: false }, { merge: true });
                      await refreshProfile();
                    }
                  }}
                >
                  {t('onboarding.editProfile', 'Edit Profile & Onboarding Settings')}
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

function ReservationRow({ reservation, t, onConfirm, onDelete, onReject }) {
  const receiptUrl = useStorageUrl(reservation.receiptPath);
  return (
    <article className="client-row reservation-row">
      <div>
        <strong>{reservation.name || t('admin.unknownClient')}</strong>
        <span>
          {reservation.packageId} · {t(`checkout.methods.${reservation.paymentMethod}`, reservation.paymentMethod)}
        </span>
        {reservation.notes && <p className="reservation-notes">{reservation.notes}</p>}
        {receiptUrl ? (
          <a href={receiptUrl} target="_blank" rel="noopener noreferrer" className="receipt-thumb-link">
            <img src={receiptUrl} alt={t('admin.receipt')} className="receipt-thumb" />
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
          {beforeUrl ? <img src={beforeUrl} alt={t('gallery.before')} /> : <span>{t('gallery.before')}</span>}
        </div>
        <div className="result-slot-preview">
          {afterUrl ? <img src={afterUrl} alt={t('gallery.after')} /> : <span>{t('gallery.after')}</span>}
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

function ClientPhotoEditor({ clients, form, live, onChange, onClear, onClientChange, onSave, t, uploading }) {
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
              {beforeUrl ? <img src={beforeUrl} alt={t('gallery.before')} /> : <span>{t('gallery.before')}</span>}
            </div>
            <div className="result-slot-preview">
              {afterUrl ? <img src={afterUrl} alt={t('gallery.after')} /> : <span>{t('gallery.after')}</span>}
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
          <button className="primary-action compact" type="button" onClick={onSave} disabled={!form.clientId || uploading}>
            <Upload size={18} />
            {uploading ? t('admin.uploading') : t('admin.saveClientPhotos', 'Save client photos')}
          </button>
          <button className="icon-button danger" type="button" onClick={onClear} disabled={!form.clientId || !live} title={t('admin.clearClientPhotos', 'Clear this client photo pair')}>
            <Trash2 size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}

function AdminPanel({ language, onGo, overrides, t }) {
  const { isAdmin } = useAuth();
  const [clients, setClients] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [expandedClient, setExpandedClient] = useState(null);
  const [clientProgress, setClientProgress] = useState({});
  const [loadingProgress, setLoadingProgress] = useState(false);
  const liveResults = usePublicResults(fallbackTransformations);
  const [resultForms, setResultForms] = useState({
    result1: { caption: '', before: null, after: null },
    result2: { caption: '', before: null, after: null },
    result3: { caption: '', before: null, after: null }
  });
  const [captionsSeeded, setCaptionsSeeded] = useState(false);

  useEffect(() => {
    if (captionsSeeded) return;
    if (!liveResults.some((item) => item.caption)) return;
    setResultForms({
      result1: { caption: liveResults[0]?.caption || '', before: null, after: null },
      result2: { caption: liveResults[1]?.caption || '', before: null, after: null },
      result3: { caption: liveResults[2]?.caption || '', before: null, after: null }
    });
    setCaptionsSeeded(true);
  }, [liveResults, captionsSeeded]);
  const [videoForm, setVideoForm] = useState({ title: '', category: '', duration: '', packageId: 'momentum', file: null });
  const [packageForm, setPackageForm] = useState({ id: 'momentum', price: 4500, originalPrice: '', enName: 'Momentum', arName: 'Momentum' });
  const [nutritionForm, setNutritionForm] = useState({ clientId: '', body: '' });
  const [nutritionStatus, setNutritionStatus] = useState('');
  const [clientPhotoForm, setClientPhotoForm] = useState({ clientId: '', caption: '', before: null, after: null });
  const [clientPhotoLive, setClientPhotoLive] = useState(null);
  const [clientPhotoStatus, setClientPhotoStatus] = useState('');
  const [chartForm, setChartForm] = useState({ clientId: '', title: '', metrics: [createMetricFromPreset('weight', t)] });
  const [chartStatus, setChartStatus] = useState('');
  const [chartSaving, setChartSaving] = useState(false);
  const [packageStatus, setPackageStatus] = useState('');
  const [status, setStatus] = useState('');
  const [uploadingTasks, setUploadingTasks] = useState({});
  const [adminVideos, setAdminVideos] = useState([]);
  const [adminProposedPlans, setAdminProposedPlans] = useState([]);
  const [proposedPlanStatus, setProposedPlanStatus] = useState('');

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
      const snapshot = await getDocs(collection(db, 'users'));
      if (!cancelled) setClients(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })));
    }
    async function loadReservations() {
      if (!db || !isAdmin) return;
      const snapshot = await getDocs(collection(db, 'checkoutReservations'));
      if (!cancelled) {
        const rows = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
        rows.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
        setReservations(rows);
      }
    }
    async function loadVideos() {
      if (!db || !isAdmin) return;
      const snapshot = await getDocs(collection(db, 'videos'));
      if (!cancelled) {
        const rows = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
        rows.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
        setAdminVideos(rows);
      }
    }
    async function loadProposedPlans() {
      if (!db || !isAdmin) return;
      const snapshot = await getDocs(collection(db, 'proposedPlans'));
      if (!cancelled) {
        const rows = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
        rows.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
        setAdminProposedPlans(rows);
      }
    }
    loadClients();
    loadReservations();
    loadVideos();
    loadProposedPlans();
    return () => {
      cancelled = true;
    };
  }, [isAdmin]);

  async function approveProposedPlan(plan) {
    if (!db || !plan.userId) return;
    setProposedPlanStatus('');
    try {
      // Write to official client nutrition plan doc
      await setDoc(doc(db, 'nutritionPlans', plan.userId), {
        body: plan.proposedBody || plan.body || '',
        updatedAt: serverTimestamp()
      }, { merge: true });

      // Update proposed plan status to approved
      await updateDoc(doc(db, 'proposedPlans', plan.id), {
        status: 'approved',
        updatedAt: serverTimestamp()
      });

      setAdminProposedPlans((prev) => prev.map((p) => p.id === plan.id ? { ...p, status: 'approved' } : p));
      setProposedPlanStatus(t('admin.saved', 'Progress saved'));
    } catch (err) {
      setProposedPlanStatus(`${t('admin.saveFailed')} ${err?.message || ''}`.trim());
    }
  }

  async function rejectProposedPlan(plan) {
    if (!db || !plan.id) return;
    setProposedPlanStatus('');
    try {
      await updateDoc(doc(db, 'proposedPlans', plan.id), {
        status: 'rejected',
        updatedAt: serverTimestamp()
      });
      setAdminProposedPlans((prev) => prev.map((p) => p.id === plan.id ? { ...p, status: 'rejected' } : p));
      setProposedPlanStatus(t('admin.saved', 'Progress saved'));
    } catch (err) {
      setProposedPlanStatus(`${t('admin.saveFailed')} ${err?.message || ''}`.trim());
    }
  }

  function updateProposedPlanBody(planId, text) {
    setAdminProposedPlans((prev) => prev.map((p) => p.id === planId ? { ...p, proposedBody: text } : p));
  }

  async function confirmReservation(reservation) {
    if (!db) return;
    await updateDoc(doc(db, 'checkoutReservations', reservation.id), { status: 'confirmed', updatedAt: serverTimestamp() });
    setReservations((current) => current.map((item) => (item.id === reservation.id ? { ...item, status: 'confirmed' } : item)));

    if (reservation.userId) {
      await updateDoc(doc(db, 'users', reservation.userId), {
        subscriptionStatus: 'active',
        packageId: reservation.packageId,
        updatedAt: serverTimestamp()
      });
      setClients((current) =>
        current.map((item) =>
          item.id === reservation.userId ? { ...item, subscriptionStatus: 'active', packageId: reservation.packageId } : item
        )
      );
    }
  }

  async function rejectReservation(reservation) {
    if (!db) return;
    await updateDoc(doc(db, 'checkoutReservations', reservation.id), { status: 'rejected', updatedAt: serverTimestamp() });
    setReservations((current) => current.map((item) => (item.id === reservation.id ? { ...item, status: 'rejected' } : item)));
  }

  async function deleteReservation(reservation) {
    if (!db) return;
    if (!window.confirm(t('admin.confirmDeleteReservation'))) return;
    await deleteDoc(doc(db, 'checkoutReservations', reservation.id));
    setReservations((current) => current.filter((item) => item.id !== reservation.id));
  }

  async function toggleClientProgress(client) {
    if (expandedClient === client.id) {
      setExpandedClient(null);
      return;
    }
    setExpandedClient(client.id);
    if (clientProgress[client.id] || !db) return;
    setLoadingProgress(true);
    try {
      const snapshot = await getDocs(query(collection(db, 'progress'), where('userId', '==', client.id)));
      const rows = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
      rows.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      setClientProgress((current) => ({ ...current, [client.id]: rows }));
    } finally {
      setLoadingProgress(false);
    }
  }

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

  async function uploadFile(file, resourceType, folder) {
    if (!file) return '';
    return uploadToCloudinary(file, resourceType, folder);
  }

  async function saveResultSlot(slotId) {
    setTaskUploading(slotId, true);
    setStatus('');
    try {
      const form = resultForms[slotId];
      const updates = { caption: form.caption, updatedAt: serverTimestamp() };
      if (form.before) updates.beforePath = await uploadFile(form.before, 'image', 'transformations');
      if (form.after) updates.afterPath = await uploadFile(form.after, 'image', 'transformations');
      if (db) {
        await setDoc(doc(db, 'transformations', slotId), updates, { merge: true });
      }
      setResultForms((current) => ({ ...current, [slotId]: { ...current[slotId], before: null, after: null } }));
      setStatus(t('admin.saved'));
    } finally {
      setTaskUploading(slotId, false);
    }
  }

  async function clearResultSlot(slotId) {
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
    if (db) {
      await setDoc(
        doc(db, 'packages', packageForm.id),
        {
          price: Number(packageForm.price),
          originalPrice: packageForm.originalPrice === '' ? null : Number(packageForm.originalPrice),
          translations: {
            en: { name: packageForm.enName },
            ar: { name: packageForm.arName }
          },
          updatedAt: serverTimestamp()
        },
        { merge: true }
      );
    }
    setPackageStatus(t('admin.saved'));
  }

  function selectPackage(id) {
    const base = packages.find((pkg) => pkg.id === id);
    const override = overrides?.[id];
    setPackageForm({
      id,
      price: override?.price ?? base?.price ?? 0,
      originalPrice: override && Object.prototype.hasOwnProperty.call(override, 'originalPrice') ? override.originalPrice || '' : base?.originalPrice ?? '',
      enName: override?.translations?.en?.name || enTranslations.packages.items[id]?.name || '',
      arName: override?.translations?.ar?.name || arTranslations.packages.items[id]?.name || ''
    });
  }

  async function loadClientPlan(clientId) {
    setNutritionForm({ clientId, body: '' });
    if (!db || !clientId) return;
    const snapshot = await getDoc(doc(db, 'nutritionPlans', clientId));
    setNutritionForm({ clientId, body: snapshot.exists() ? snapshot.data().body || '' : '' });
  }

  async function saveNutritionPlan(event) {
    event.preventDefault();
    if (!nutritionForm.clientId) return;
    setNutritionStatus('');
    if (db) {
      await setDoc(
        doc(db, 'nutritionPlans', nutritionForm.clientId),
        { body: nutritionForm.body, updatedAt: serverTimestamp() },
        { merge: true }
      );
    }
    setNutritionStatus(t('admin.saved'));
  }

  async function clearNutritionPlan() {
    if (!nutritionForm.clientId || !db) return;
    if (!window.confirm(t('admin.confirmClearPlan'))) return;
    await deleteDoc(doc(db, 'nutritionPlans', nutritionForm.clientId));
    setNutritionForm((current) => ({ ...current, body: '' }));
    setNutritionStatus(t('admin.saved'));
  }

  async function loadClientChart(clientId) {
    setChartStatus('');
    setChartForm({ clientId, title: t('admin.chartDefaultTitle'), metrics: [createMetricFromPreset('weight', t)] });
    if (!db || !clientId) return;
    const snapshot = await getDoc(doc(db, 'progressCharts', clientId));
    if (snapshot.exists()) {
      const data = normalizeProgressChart(snapshot.data(), t);
      setChartForm({
        clientId,
        title: data.title || t('admin.chartDefaultTitle'),
        metrics: data.metrics.length ? data.metrics : [createMetricFromPreset('weight', t)]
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
      setChartStatus(`${t('admin.saveFailed')} ${error?.message || ''}`.trim());
    } finally {
      setChartSaving(false);
    }
  }

  async function activateClient(client) {
    if (!db) return;
    await updateDoc(doc(db, 'users', client.id), { subscriptionStatus: 'active', updatedAt: serverTimestamp() });
    setClients((current) => current.map((item) => (item.id === client.id ? { ...item, subscriptionStatus: 'active' } : item)));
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

  return (
    <main className="section admin-view">
      <button className="back-link" type="button" onClick={() => onGo('home')}>
        <ArrowLeft size={16} />
        {t('dashboard.backHome')}
      </button>
      <div className="dashboard-heading">
        <div>
          <p className="eyebrow">Elevate with Malek</p>
          <h1>{t('admin.title')}</h1>
          <p>{t('admin.subtitle')}</p>
        </div>
        <span className="subscription-pill active">{language.toUpperCase()}</span>
      </div>

      <div className="admin-grid">
        <section className="tool-panel">
          <div className="panel-title">
            <UserRound size={20} />
            <h2>{t('admin.clients')}</h2>
          </div>
          <div className="client-list">
            {clients.map((client) => (
              <article key={client.id} className="client-row-wrap">
                <div className="client-row">
                  <div>
                    <strong>{client.displayName || t('admin.unknownClient')}</strong>
                    <span>
                      {t(`admin.status.${client.subscriptionStatus || 'pending'}`, client.subscriptionStatus || 'pending')}
                      {client.packageId ? ` · ${getPackageText(t, client.packageId, overrides, language).name}` : ''}
                    </span>
                  </div>
                  <div className="reservation-actions">
                    <button className="icon-button" type="button" onClick={() => toggleClientProgress(client)} title={t('admin.viewCheckins')}>
                      <BarChart3 size={16} />
                    </button>
                    {client.subscriptionStatus !== 'active' && (
                      <button type="button" onClick={() => activateClient(client)} title={t('admin.activate')}>
                        <Check size={16} />
                      </button>
                    )}
                    {client.subscriptionStatus === 'active' && (
                      <button className="icon-button" type="button" onClick={() => pauseClient(client)} title={t('admin.pause')}>
                        <Lock size={16} />
                      </button>
                    )}
                    <button className="icon-button danger" type="button" onClick={() => removeClient(client)} title={t('admin.remove')}>
                      <X size={16} />
                    </button>
                  </div>
                </div>
                {expandedClient === client.id && (
                  <div className="client-progress-list">
                    {loadingProgress && !clientProgress[client.id] ? (
                      <p className="nutrition-copy">{t('admin.loading')}</p>
                    ) : !clientProgress[client.id] || clientProgress[client.id].length === 0 ? (
                      <p className="nutrition-copy">{t('admin.noCheckins')}</p>
                    ) : (
                      clientProgress[client.id].map((entry) => (
                        <div className="progress-entry" key={entry.id}>
                          <span className="progress-summary">{formatProgressSummary(entry, t, language)}</span>
                          {(entry.note || entry.reflection) && <p className="progress-note">{entry.note || entry.reflection}</p>}
                          <span>
                            {t('admin.weightLabel')}: {entry.weight || '—'} · {t('admin.energyLabel')}: {entry.energy || '—'}/10
                          </span>
                          {entry.reflection && <p>{entry.reflection}</p>}
                        </div>
                      ))
                    )}
                  </div>
                )}
              </article>
            ))}
          </div>
        </section>

        <section className="tool-panel wide">
          <div className="panel-title">
            <CircleDollarSign size={20} />
            <h2>{t('admin.reservations')}</h2>
          </div>
          {reservations.length === 0 ? (
            <p className="nutrition-copy">{t('admin.noReservations')}</p>
          ) : (
            <div className="client-list">
              {reservations.map((reservation) => (
                <ReservationRow key={reservation.id} reservation={reservation} t={t} onConfirm={confirmReservation} onReject={rejectReservation} onDelete={deleteReservation} />
              ))}
            </div>
          )}
        </section>

        <section className="tool-panel wide">
          <div className="panel-title">
            <ImageUp size={20} />
            <h2>{t('admin.clientPhotos', 'Client before/after photos')}</h2>
          </div>
          <p className="admin-hint">{t('admin.clientPhotosHint', 'Upload one private before/after pair for a selected client. Only that client and admin accounts can see it in the app.')}</p>
          <ClientPhotoEditor
            clients={clients}
            form={clientPhotoForm}
            live={clientPhotoLive}
            t={t}
            uploading={Boolean(uploadingTasks.clientPhotos)}
            onClientChange={loadClientPhotos}
            onChange={(patch) => setClientPhotoForm((current) => ({ ...current, ...patch }))}
            onSave={saveClientPhotos}
            onClear={clearClientPhotos}
          />
          {clientPhotoStatus && <p className="form-status client-photo-status">{clientPhotoStatus}</p>}
        </section>

        <section className="tool-panel wide">
          <div className="panel-title">
            <ImageUp size={20} />
            <h2>{t('admin.gallery')}</h2>
          </div>
          <p className="admin-hint">{t('admin.galleryHint')}</p>
          <div className="result-slots">
            {['result1', 'result2', 'result3'].map((slotId, index) => (
              <ResultSlotEditor
                key={slotId}
                slotId={slotId}
                index={index}
                live={liveResults[index]}
                form={resultForms[slotId]}
                t={t}
                uploading={Boolean(uploadingTasks[slotId])}
                onChange={(patch) => setResultForms((current) => ({ ...current, [slotId]: { ...current[slotId], ...patch } }))}
                onSave={() => saveResultSlot(slotId)}
                onClear={() => clearResultSlot(slotId)}
              />
            ))}
          </div>
        </section>

        <section className="tool-panel">
          <div className="panel-title">
            <Dumbbell size={20} />
            <h2>{t('admin.videos')}</h2>
          </div>
          <p className="admin-hint">{t('admin.videosHint')}</p>
          <form className="admin-form" onSubmit={saveVideo}>
            <label>
              {t('admin.videoTitle')}
              <input value={videoForm.title} onChange={(event) => setVideoForm({ ...videoForm, title: event.target.value })} />
            </label>
            <label>
              {t('admin.category')}
              <input placeholder={t('admin.categoryPlaceholder')} value={videoForm.category} onChange={(event) => setVideoForm({ ...videoForm, category: event.target.value })} />
            </label>
            <label>
              {t('admin.duration')}
              <input placeholder={t('admin.durationPlaceholder')} value={videoForm.duration} onChange={(event) => setVideoForm({ ...videoForm, duration: event.target.value })} />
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
              <input type="file" accept="video/*" onChange={(event) => setVideoForm({ ...videoForm, file: event.target.files?.[0] })} />
            </label>
            <button className="primary-action compact" type="submit" disabled={Boolean(uploadingTasks.video)}>
              <Upload size={18} />
              {uploadingTasks.video ? t('admin.uploading') : t('admin.save')}
            </button>
          </form>
          {adminVideos.length > 0 && (
            <div className="client-list admin-video-list">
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

        <section className="tool-panel wide">
          <div className="panel-title">
            <Flame size={20} />
            <h2>{t('admin.proposedPlans', 'Proposed Nutrition Plans Review')}</h2>
          </div>
          <p className="admin-hint">Review AI/Coach proposed nutrition plans. Edit details if needed and tap Approve & Activate to make it official for the client.</p>
          {adminProposedPlans.length === 0 ? (
            <p className="nutrition-copy">{t('dashboard.noProposedPlans', 'No proposed plans pending review.')}</p>
          ) : (
            <div className="proposed-plans-admin-list">
              {adminProposedPlans.map((plan) => {
                const clientObj = clients.find((c) => c.id === plan.userId);
                return (
                  <div key={plan.id} className="proposed-plan-admin-card">
                    <div className="proposed-plan-head">
                      <strong>{clientObj?.displayName || clientObj?.email || plan.clientName || 'Client Plan'}</strong>
                      <span className={`subscription-pill ${plan.status === 'approved' ? 'active' : ''}`}>
                        {plan.status || 'pending_review'}
                      </span>
                    </div>
                    <textarea
                      rows={4}
                      value={plan.proposedBody || plan.body || ''}
                      onChange={(e) => updateProposedPlanBody(plan.id, e.target.value)}
                    />
                    <div className="result-slot-actions">
                      <button
                        type="button"
                        className="primary-action compact"
                        onClick={() => approveProposedPlan(plan)}
                      >
                        <Check size={18} /> {t('admin.approvePlan', 'Approve & Activate Plan')}
                      </button>
                      <button
                        type="button"
                        className="icon-button danger"
                        onClick={() => rejectProposedPlan(plan)}
                        title={t('admin.reject', 'Reject Plan')}
                      >
                        <X size={18} />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {proposedPlanStatus && <p className="form-status">{proposedPlanStatus}</p>}
        </section>

        <section className="tool-panel">
          <div className="panel-title">
            <Utensils size={20} />
            <h2>{t('admin.nutrition')}</h2>
          </div>
          <form className="admin-form" onSubmit={saveNutritionPlan}>
            <select value={nutritionForm.clientId} onChange={(event) => loadClientPlan(event.target.value)}>
              <option value="">{t('admin.selectClient')}</option>
              {clients.map((client) => (
                <option key={client.id} value={client.id}>
                  {client.displayName || t('admin.unknownClient')}
                </option>
              ))}
            </select>
            <textarea
              placeholder={t('admin.nutritionPlaceholder')}
              value={nutritionForm.body}
              onChange={(event) => setNutritionForm({ ...nutritionForm, body: event.target.value })}
              rows={6}
              disabled={!nutritionForm.clientId}
            />
            <div className="result-slot-actions">
              <button className="primary-action compact" type="submit" disabled={!nutritionForm.clientId}>
                <Save size={18} />
                {t('admin.save')}
              </button>
              <button className="icon-button danger" type="button" onClick={clearNutritionPlan} disabled={!nutritionForm.clientId} title={t('admin.clearPlan')}>
                <Trash2 size={16} />
              </button>
            </div>
            {nutritionStatus && <p className="form-status">{nutritionStatus}</p>}
          </form>
        </section>

        <section className="tool-panel wide">
          <div className="panel-title">
            <BarChart3 size={20} />
            <h2>{t('admin.chart')}</h2>
          </div>
          <p className="admin-hint">{t('admin.chartHint')}</p>
          <form className="admin-form" onSubmit={saveChart}>
            <select value={chartForm.clientId} onChange={(event) => loadClientChart(event.target.value)}>
              <option value="">{t('admin.selectClient')}</option>
              {clients.map((client) => (
                <option key={client.id} value={client.id}>
                  {client.displayName || t('admin.unknownClient')}
                </option>
              ))}
            </select>
            {chartForm.clientId && (
              <>
                <label>
                  {t('admin.chartLabel')}
                  <input value={chartForm.title} onChange={(event) => setChartForm({ ...chartForm, title: event.target.value })} />
                </label>
                <div className="metric-preset-bar">
                  {metricPresets.map((preset) => (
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
                <button className="primary-action compact" type="submit" disabled={chartSaving}>
                  <Save size={18} />
                  {chartSaving ? t('admin.chartSaving', 'Saving...') : t('admin.save')}
                </button>
                {chartStatus && <p className={`form-status chart-save-status ${chartStatus === t('admin.chartSavedFor', 'Chart saved for client.') ? 'success' : ''}`}>{chartStatus}</p>}
              </>
            )}
          </form>
        </section>

        <section className="tool-panel">
          <div className="panel-title">
            <Flame size={20} />
            <h2>{t('admin.packages')}</h2>
          </div>
          <form className="admin-form" onSubmit={savePackage}>
            <label>
              {t('admin.selectPackage')}
              <select value={packageForm.id} onChange={(event) => selectPackage(event.target.value)}>
                {packages.map((pkg) => (
                  <option key={pkg.id} value={pkg.id}>
                    {getPackageText(t, pkg.id, overrides, language).name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t('admin.priceLabel')}
              <input type="number" value={packageForm.price} onChange={(event) => setPackageForm({ ...packageForm, price: event.target.value })} />
            </label>
            <label>
              {t('admin.originalPriceLabel')}
              <input type="number" value={packageForm.originalPrice} onChange={(event) => setPackageForm({ ...packageForm, originalPrice: event.target.value })} />
            </label>
            <label>
              {t('admin.nameEnLabel')}
              <input value={packageForm.enName} onChange={(event) => setPackageForm({ ...packageForm, enName: event.target.value })} />
            </label>
            <label>
              {t('admin.nameArLabel')}
              <input value={packageForm.arName} onChange={(event) => setPackageForm({ ...packageForm, arName: event.target.value })} />
            </label>
            <button className="primary-action compact" type="submit">
              <Save size={18} />
              {t('admin.save')}
            </button>
            {packageStatus && <p className="form-status">{packageStatus}</p>}
          </form>
        </section>
      </div>
      {status && <p className="form-status floating-status">{status}</p>}
    </main>
  );
}

function Footer({ t }) {
  return (
    <footer className="site-footer">
      <div className="brand-mark footer-brand">
        <span className="brand-symbol">E/M</span>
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

function OnboardingWizard({ onComplete, profile, t }) {
  const [step, setStep] = useState(1);
  const [form, setForm] = useState({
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
    setSaving(true);
    const updates = {
      onboardingCompleted: true,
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
      boostTrialAssessment: {
        workoutDaysPerWeek: Number(form.workoutDaysPerWeek),
        dietAdherenceLevel: form.dietAdherenceLevel,
        primaryObstacle: form.primaryObstacle,
        coachingCommitment: form.coachingCommitment
      },
      updatedAt: serverTimestamp()
    };
    await onComplete(updates);
    setSaving(false);
  };

  return (
    <div className="onboarding-wizard-container">
      <div className="onboarding-header">
        <p className="eyebrow">{t('onboarding.eyebrow')}</p>
        <h2>{t('onboarding.title')}</h2>
        <p className="onboarding-subtitle">{t('onboarding.subtitle')}</p>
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
          <div className="wizard-actions">
            <span />
            <button className="primary-action compact" type="button" onClick={() => setStep(2)}>
              {t('onboarding.nextStep')} <ArrowRight size={16} />
            </button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="wizard-step-panel">
          <h3>{t('onboarding.step2Title')}</h3>
          <p className="admin-hint">{t('onboarding.postureSubtitle')}</p>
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

function AiNutritionCoach({ t, user }) {
  const [prompt, setPrompt] = useState('');
  const [messages, setMessages] = useState([]);
  const [loading, setLoading] = useState(false);
  const [remaining, setRemaining] = useState(10);
  const [errorMsg, setErrorMsg] = useState('');
  const chatEndRef = useRef(null);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  useEffect(() => {
    if (!db || !user) return undefined;
    const unsub = onSnapshot(doc(db, 'aiUsage', user.uid), (snapshot) => {
      if (snapshot.exists()) {
        const data = snapshot.data();
        const todayStr = new Date().toISOString().split('T')[0];
        if (data.date === todayStr) {
          const limit = data.dailyLimit ?? 10;
          const used = data.questionsUsed ?? 0;
          setRemaining(Math.max(0, limit - used));
        } else {
          setRemaining(data.dailyLimit ?? 10);
        }
      }
    }, () => {});
    return () => unsub();
  }, [user]);

  const handleAsk = async (e) => {
    e.preventDefault();
    if (!prompt.trim() || loading || remaining <= 0) return;

    const userQ = prompt.trim();
    setPrompt('');
    setErrorMsg('');
    setMessages((prev) => [...prev, { role: 'user', text: userQ }]);
    setLoading(true);

    try {
      const res = await askAiCoach({ prompt: userQ });
      if (!res.allowed) {
        setErrorMsg(res.reply || t('aiCoach.limitReached'));
      } else {
        setMessages((prev) => [...prev, { role: 'ai', text: res.reply }]);
        if (res.remaining != null) setRemaining(res.remaining);
      }
    } catch (err) {
      setErrorMsg(err.message || t('auth.errors.generic'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="ai-coach-panel">
      <div className="panel-title">
        <Flame size={20} />
        <div>
          <h2>{t('aiCoach.title')}</h2>
          <span className="ai-remaining-badge">
            {remaining} {t('aiCoach.remaining')}
          </span>
        </div>
      </div>

      <div className="ai-chat-history">
        {messages.length === 0 ? (
          <div className="ai-chat-placeholder">
            <p>💡 {t('aiCoach.subtitle', 'Ask quick nutrition or workout questions')}</p>
            <small>{"E.g., \"I didn't have chicken today. What should I substitute?\" or \"How can I improve my water intake?\""}</small>
          </div>
        ) : (
          messages.map((msg, idx) => (
            <div key={idx} className={`ai-chat-bubble ${msg.role}`}>
              <strong>{msg.role === 'user' ? 'You' : 'Coach AI'}:</strong>
              <p style={{ whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>{msg.text}</p>
            </div>
          ))
        )}
        {loading && (
          <div className="ai-chat-bubble ai thinking">
            <strong>Coach AI:</strong>
            <p>{t('aiCoach.asking', 'Thinking...')}</p>
          </div>
        )}
        <div ref={chatEndRef} />
      </div>

      {errorMsg && <p className="form-error">{errorMsg}</p>}

      <form onSubmit={handleAsk} className="ai-chat-form">
        <input
          type="text"
          value={prompt}
          onChange={(e) => setPrompt(e.target.value)}
          placeholder={remaining > 0 ? t('aiCoach.askPlaceholder') : t('aiCoach.limitReached')}
          disabled={loading || remaining <= 0}
        />
        <button className="primary-action compact" type="submit" disabled={loading || remaining <= 0 || !prompt.trim()}>
          {loading ? t('aiCoach.asking') : t('aiCoach.send')}
        </button>
      </form>
    </div>
  );
}
