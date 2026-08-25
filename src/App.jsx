import React, { useEffect, useId, useRef, useState } from 'react';
import {
  Activity,
  Apple,
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Bot,
  Calendar,
  Check,
  ChevronRight,
  CircleDollarSign,
  Dumbbell,
  Flame,
  Globe2,
  Image as ImageIcon,
  ImageUp,
  Info,
  LayoutDashboard,
  Lock,
  LogIn,
  LogOut,
  MessageCircle,
  Moon,
  Play,
  Plus,
  RotateCcw,
  Save,
  Send,
  Shield,
  Sparkles,
  Sun,
  Target,
  Trash2,
  Upload,
  UserRound,
  Utensils,
  Video,
  X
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
  doc,
  getDoc,
  getDocs,
  hasFirebaseConfig,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where
} from './firebase';
import { uploadToCloudinary } from './cloudinary.js';
import { contactInfo, fallbackTransformations, fallbackVideos, packages, paymentDetails, paymentMethods, stats } from './data/content.js';
import { useCMSContent, useFirestoreCollection, usePackageOverrides, usePublicResults, useStorageUrl } from './hooks/useFirestoreCollection.js';
import { createNotification } from './hooks/useNotifications.js';
import coachPhoto from './assets/coachPhoto.jpg';
import enTranslations from './i18n/en.json';
import arTranslations from './i18n/ar.json';
import { PhoneInput } from "react-international-phone";
import "react-international-phone/style.css";
import { DailyTrackerComponent } from './components/DailyTrackerComponent.jsx';
import { NotificationBell } from './components/NotificationBell.jsx';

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

const calcPackageDiscount = (oldPrice, newPrice, isManual = false, manualDiscount = null) => {
  if (isManual && manualDiscount != null && manualDiscount !== '') {
    const val = Number(manualDiscount);
    if (!Number.isFinite(val) || val < 0) return 0;
    if (val > 100) return 100;
    return Math.round(val);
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
  const [dashboardTab, setDashboardTab] = useState('overview');
  const [adminTab, setAdminTab] = useState('overview');
  const [theme, setTheme] = useState(() => localStorage.getItem('elevate-theme') || 'light');
  const [selectedPackage, setSelectedPackage] = useState('momentum');
  const [authOpen, setAuthOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [pendingCheckout, setPendingCheckout] = useState(null);
  const [showIntro, setShowIntro] = useState(() => !window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
  const [activeSection, setActiveSection] = useState('home');
  const packageOverrides = usePackageOverrides();
  const cmsImages = useCMSContent();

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

      {view === 'dashboard' ? (
        <Dashboard t={t} language={language} onGo={goTo} activeTab={dashboardTab} setActiveTab={setDashboardTab} />
      ) : view === 'admin' ? (
        <AdminPanel cmsImages={cmsImages} t={t} language={language} onGo={goTo} overrides={packageOverrides} activeTab={adminTab} setActiveTab={setAdminTab} />
      ) : (
        <main>
          <Hero cmsImages={cmsImages} t={t} onCheckout={() => startCheckout('momentum')} />
          <About cmsImages={cmsImages} t={t} />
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

function Nav({ activeSection, isAdmin, language, onAuth, onGo, onLanguage, onLogout, onNavigate, onTheme, t, theme, user, view }) {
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
        {user && (
          <NotificationBell
            isAdmin={isAdmin}
            language={language}
            onNavigate={onNavigate}
            t={t}
            user={user}
          />
        )}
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

function Hero({ cmsImages, onCheckout, t }) {
  const markers = t('hero.markers', []);
  const systemItems = t('hero.systemItems', []);
  const stageRef = useRef(null);
  const [stageVisible, setStageVisible] = useState(false);
  const cmsHeroUrl = useStorageUrl(cmsImages?.heroImage);
  const heroDisplayImage = cmsHeroUrl || coachPhoto;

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
            <img src={heroDisplayImage} alt={t('about.coachLabel')} loading="lazy" decoding="async" />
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

function About({ cmsImages, t }) {
  const [portraitFailed, setPortraitFailed] = useState(false);
  const cmsAboutUrl = useStorageUrl(cmsImages?.aboutImage);
  const aboutDisplayImage = cmsAboutUrl || coachPhoto;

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
                src={aboutDisplayImage}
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
          const discountPct = getPackageDiscount(pkg, overrides);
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

      const resRef = await addDoc(collection(db, 'checkoutReservations'), {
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

      await createNotification({
        id: `payment_${resRef.id}`,
        type: receipt ? 'receipt' : 'payment',
        title: receipt ? 'Payment Receipt Uploaded' : 'New Payment Reservation',
        body: receipt
          ? `${name} uploaded a payment receipt for ${selectedPackage.toUpperCase()} package verification.`
          : `${name} submitted a new payment reservation for ${selectedPackage.toUpperCase()}.`,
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
                  <img className="payment-qr" src={paymentDetails[method].qr} alt={`${paymentDetails[method].label} QR code`} loading="lazy" decoding="async" />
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

function Dashboard({ activeTab: propActiveTab, language, onGo, setActiveTab: propSetActiveTab, t }) {
  const { user, profile, hasActiveSubscription, isAdmin, resendVerification, refreshProfile } = useAuth();
  const { items: allVideos } = useFirestoreCollection('videos', fallbackVideos, 24);
  const videos = isAdmin ? allVideos : allVideos.filter((video) => !video.packageId || video.packageId === profile?.packageId);
  const [internalTab, setInternalTab] = useState('overview');
  const activeTab = propActiveTab !== undefined ? propActiveTab : internalTab;
  const setActiveTab = propSetActiveTab !== undefined ? propSetActiveTab : setInternalTab;
  const [resendStatus, setResendStatus] = useState('');

  // Active Assigned Nutrition Plan & Proposed Plan State
  const [assignedPlan, setAssignedPlan] = useState('');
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

  // Progress & Client Transformations State
  const [chartData, setChartData] = useState(null);
  const [clientTransformation, setClientTransformation] = useState(null);
  const [loadingProgress, setLoadingProgress] = useState(false);

  const isPasswordAccount = user?.providerData?.[0]?.providerId === 'password';
  const needsVerification = !isAdmin && isPasswordAccount && !user?.emailVerified;

  const todayStr = new Date().toISOString().split('T')[0];

  // Load User Nutrition Plan & Proposed Plans
  useEffect(() => {
    let active = true;
    async function loadPlanData() {
      if (!db || !user?.uid) return;
      setLoadingPlan(true);
      try {
        const planSnap = await getDoc(doc(db, 'nutritionPlans', user.uid));
        if (active && planSnap.exists()) {
          setAssignedPlan(planSnap.data().body || '');
        }
      } catch (err) {
        console.warn('Error loading nutrition plan:', err);
      } finally {
        if (active) setLoadingPlan(false);
      }
    }
    loadPlanData();
    return () => { active = false; };
  }, [user?.uid]);

  // Load Progress Charts, Client Transformations, & Daily Weight Logs for Rolling Average
  const [weightLogs, setWeightLogs] = useState([]);
  useEffect(() => {
    let active = true;
    async function loadProgressAndTransformations() {
      if (!db || !user?.uid) return;
      setLoadingProgress(true);
      try {
        const [chartSnap, transSnap, logsSnap] = await Promise.all([
          getDoc(doc(db, 'progressCharts', user.uid)),
          getDoc(doc(db, 'clientTransformations', user.uid)),
          getDocs(query(collection(db, 'dailyLogs'), where('userId', '==', user.uid)))
        ]);
        if (active) {
          if (chartSnap.exists()) setChartData(chartSnap.data());
          if (transSnap.exists()) setClientTransformation(transSnap.data());

          if (!logsSnap.empty) {
            const series = logsSnap.docs
              .map((d) => d.data())
              .filter((d) => d.morningWeight && !isNaN(Number(d.morningWeight)))
              .map((d) => ({ date: d.date, w: Number(d.morningWeight) }))
              .sort((a, b) => a.date.localeCompare(b.date));
            setWeightLogs(series);
          }
        }
      } catch (err) {
        console.warn('Error loading progress data:', err);
      } finally {
        if (active) setLoadingProgress(false);
      }
    }
    loadProgressAndTransformations();
    return () => { active = false; };
  }, [user?.uid]);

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
      const response = await askAiCoach({ prompt: userMsg });
      const replyText = response?.reply || response?.data?.reply;
      const remainingVal = typeof response?.remaining === 'number' ? response.remaining : response?.data?.remaining;
      const limitVal = response?.dailyLimit || response?.data?.dailyLimit || 10;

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
    ['overview', t('dashboard.tabs.overview', 'Overview'), <LayoutDashboard key="ov" size={16} />],
    ['nutrition', t('dashboard.tabs.nutrition', 'Nutrition'), <Apple key="nu" size={16} />],
    ['ai', t('dashboard.tabs.ai', 'AI Coach'), <Sparkles key="ai" size={16} />],
    ['tracking', t('dashboard.tabs.tracking', 'Daily Log'), <Calendar key="tr" size={16} />],
    ['progress', t('dashboard.tabs.progress', 'Progress'), <BarChart3 key="pr" size={16} />],
    ['transformations', t('dashboard.tabs.transformations', 'Before & After'), <ImageIcon key="tf" size={16} />],
    ['training', t('dashboard.tabs.training', 'Training'), <Dumbbell key="tg" size={16} />],
    ['profile', t('dashboard.tabs.profile', 'Profile'), <UserRound key="pf" size={16} />]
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
          {tabsConfig.map(([key, label, icon]) => (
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
                  <button type="button" className="action-tile" onClick={() => setActiveTab('nutrition')}>
                    <Apple size={24} />
                    <strong>{t('dashboard.overview.viewPlan', 'View Meal Plan')}</strong>
                    <p>{t('dashboard.overview.viewPlanDesc', 'Check your assigned nutrition and macros.')}</p>
                  </button>
                  <button type="button" className="action-tile" onClick={() => setActiveTab('tracking')}>
                    <Calendar size={24} />
                    <strong>{t('dashboard.overview.logToday', "Log Today's Meals")}</strong>
                    <p>{t('dashboard.overview.logTodayDesc', 'Track water, actual intake, and adherence.')}</p>
                  </button>
                  <button type="button" className="action-tile" onClick={() => setActiveTab('ai')}>
                    <Sparkles size={24} />
                    <strong>{t('dashboard.overview.askAi', 'Ask AI Coach')}</strong>
                    <p>{t('dashboard.overview.askAiDesc', 'Get instant food substitution advice.')}</p>
                  </button>
                  <button type="button" className="action-tile" onClick={() => setActiveTab('training')}>
                    <Dumbbell size={24} />
                    <strong>{t('dashboard.overview.watchVideos', 'Watch Workouts')}</strong>
                    <p>{t('dashboard.overview.watchVideosDesc', 'Access video execution library.')}</p>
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
                  <h2>{t('dashboard.nutrition.guideTitle', 'Personalized Nutrition & Meal Plan')}</h2>
                </div>
                <div className="guide-box">
                  <p><strong>{t('dashboard.nutrition.whatIsThisTitle', 'What is this?')}</strong> {t('dashboard.nutrition.whatIsThisBody', 'This is your custom nutrition program designed by Coach Malek based on your weight goals, metabolism, and posture requirements.')}</p>
                  <p><strong>{t('dashboard.nutrition.whyUsefulTitle', 'Why is it useful?')}</strong> {t('dashboard.nutrition.whyUsefulBody', 'Following your calibrated macronutrients ensures steady fat loss, muscle preservation, and optimal workout recovery.')}</p>
                  <p><strong>{t('dashboard.nutrition.whatToDoTitle', 'What should I do?')}</strong> {t('dashboard.nutrition.whatToDoBody', 'Follow your daily plan below. If you prefer alternative foods, propose a plan variation to your coach or ask the AI Coach for quick substitutions.')}</p>
                </div>
              </section>

              <section className="tool-panel wide">
                <div className="panel-title">
                  <Apple size={20} />
                  <h2>{t('dashboard.nutrition.assignedPlanTitle', 'Active Assigned Meal Plan')}</h2>
                </div>
                {loadingPlan ? (
                  <p className="admin-hint">{t('dashboard.loading', 'Loading plan...')}</p>
                ) : assignedPlan ? (
                  <div className="assigned-plan-display">
                    <pre className="markdown-plan-text">{assignedPlan}</pre>
                  </div>
                ) : (
                  <div className="empty-state-box">
                    <Apple size={32} />
                    <p>{t('dashboard.nutrition.noPlanAssigned', 'No active meal plan assigned yet. Coach Malek will publish your custom plan shortly!')}</p>
                  </div>
                )}
              </section>

              <section className="tool-panel wide">
                <div className="panel-title">
                  <Send size={20} />
                  <h2>{t('dashboard.nutrition.proposeTitle', 'Propose a Meal Plan Variation')}</h2>
                </div>
                <form onSubmit={handleSubmitProposedPlan} className="proposal-form">
                  <p className="admin-hint">{t('dashboard.nutrition.proposeHint', "Would you like to swap certain foods or meal schedules? Enter your proposed plan below for Coach Malek's review.")}</p>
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
                      {submittingProposed ? t('admin.uploading', 'Submitting...') : t('dashboard.nutrition.submitProposal', 'Submit Proposal to Coach')}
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

          {/* DAILY TRACKING TAB */}
          {activeTab === 'tracking' && (
            <DailyTrackerComponent db={db} profile={profile} t={t} user={user} />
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
                  <h2>14-Day Rolling Average Weight (`basisWeight`)</h2>
                </div>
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
                {loadingProgress ? (
                  <p className="admin-hint">{t('dashboard.loading', 'Loading charts...')}</p>
                ) : chartData ? (
                  <ProgressChart chart={chartData} label={chartData.title || t('dashboard.progressChart')} language={language} t={t} />
                ) : (
                  <div className="empty-state-box">
                    <BarChart3 size={32} />
                    <p>{t('dashboard.progress.noChartsYet', 'No progress chart configured for your account yet. Coach Malek will publish your tracking metrics soon!')}</p>
                  </div>
                )}
              </section>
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

  const purchasedPkgId = clientObj.purchasedPackageId || currentPackageId;
  const purchasedPkgText = getPackageText(t, purchasedPkgId, overrides, language);
  const activePkgText = getPackageText(t, currentPackageId, overrides, language);
  const targetPkgText = getPackageText(t, selectedNewPackage, overrides, language);

  const purchasedDateStr = clientObj.purchasedAt?.seconds
    ? new Date(clientObj.purchasedAt.seconds * 1000).toLocaleDateString(language === 'ar' ? 'ar-EG' : 'en-US', {
        year: 'numeric',
        month: 'long',
        day: 'numeric'
      })
    : clientObj.createdAt?.seconds
    ? new Date(clientObj.createdAt.seconds * 1000).toLocaleDateString(language === 'ar' ? 'ar-EG' : 'en-US', {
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
            <span className="summary-label">{t('admin.clientMgmt.paidAmount', 'Amount Paid')}</span>
            <strong>{clientObj.paidAmount != null ? formatEgp(clientObj.paidAmount, language) : t('admin.clientMgmt.notRecorded', 'N/A')}</strong>
            <span className="summary-sub">{purchasedDateStr ? `${t('admin.clientMgmt.purchaseDate', 'Date')}: ${purchasedDateStr}` : ''}</span>
          </div>
          <div className="summary-card">
            <span className="summary-label">{t('admin.clientMgmt.purchaseDiscount', 'Purchase Discount')}</span>
            <strong>{clientObj.purchaseDiscount != null ? `${clientObj.purchaseDiscount}% OFF` : t('admin.clientMgmt.notRecorded', 'N/A')}</strong>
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

function AdminPanel({ activeTab: propActiveTab, cmsImages, language, onGo, overrides, setActiveTab: propSetActiveTab, t }) {
  const { isAdmin, user } = useAuth();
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
    setHeroStatus('');
    try {
      const storagePath = await uploadToCloudinary(heroFile, 'image', 'cms');
      if (db) {
        await setDoc(doc(db, 'websiteCMS', 'images'), { heroImage: storagePath, updatedAt: serverTimestamp() }, { merge: true });
      }
      setHeroStatus(t('admin.saved', 'Home hero image updated!'));
      setHeroFile(null);
    } catch (err) {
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
    setAboutStatus('');
    try {
      const storagePath = await uploadToCloudinary(aboutFile, 'image', 'cms');
      if (db) {
        await setDoc(doc(db, 'websiteCMS', 'images'), { aboutImage: storagePath, updatedAt: serverTimestamp() }, { merge: true });
      }
      setAboutStatus(t('admin.saved', 'About page image updated!'));
      setAboutFile(null);
    } catch (err) {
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

  const [clients, setClients] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [expandedClient, setExpandedClient] = useState(null);
  const [clientProgress, setClientProgress] = useState({});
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
  const [packageForm, setPackageForm] = useState({
    id: 'momentum',
    price: 4500,
    originalPrice: 5500,
    isManualDiscount: false,
    manualDiscount: '',
    enName: 'Momentum',
    arName: 'Momentum'
  });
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
    setStatus('');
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
      setStatus(t('admin.saved', 'Progress saved'));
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
    } catch (err) {
      setStatus(`${t('admin.saveFailed')} ${err?.message || ''}`.trim());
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
      const userRef = doc(db, 'users', reservation.userId);
      const userSnap = await getDoc(userRef);
      const userData = userSnap.exists() ? userSnap.data() : {};

      const pkg = packages.find((p) => p.id === reservation.packageId) || packages[1];
      const paidAmount = getPackagePrice(pkg, overrides);
      const purchaseDiscount = getPackageDiscount(pkg, overrides);

      const userUpdates = {
        subscriptionStatus: 'active',
        packageId: reservation.packageId,
        updatedAt: serverTimestamp()
      };

      if (!userData.purchasedPackageId) {
        userUpdates.purchasedPackageId = reservation.packageId;
        userUpdates.paidAmount = paidAmount;
        userUpdates.purchaseDiscount = purchaseDiscount;
        userUpdates.purchasedAt = reservation.createdAt || serverTimestamp();
      }

      await updateDoc(userRef, userUpdates);
      setClients((current) =>
        current.map((item) =>
          item.id === reservation.userId ? { ...item, ...userUpdates } : item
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
    try {
      const snapshot = await getDocs(query(collection(db, 'progress'), where('userId', '==', client.id)));
      const rows = snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
      rows.sort((a, b) => (b.createdAt?.seconds || 0) - (a.createdAt?.seconds || 0));
      setClientProgress((current) => ({ ...current, [client.id]: rows }));
    } catch (err) {
      console.warn('Error fetching client progress:', err);
    }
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
    const computedDiscount = calcPackageDiscount(
      packageForm.originalPrice,
      packageForm.price,
      packageForm.isManualDiscount,
      packageForm.manualDiscount
    );
    if (db) {
      await setDoc(
        doc(db, 'packages', packageForm.id),
        {
          price: Number(packageForm.price),
          originalPrice: packageForm.originalPrice === '' ? null : Number(packageForm.originalPrice),
          isManualDiscount: Boolean(packageForm.isManualDiscount),
          manualDiscount: packageForm.isManualDiscount ? Number(packageForm.manualDiscount) : null,
          discountPercentage: computedDiscount,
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
      isManualDiscount: Boolean(override?.isManualDiscount),
      manualDiscount: override?.manualDiscount ?? '',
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

  const [clientSearchTerm, setClientSearchTerm] = useState('');
  const [clientStatusFilter, setClientStatusFilter] = useState('all');
  const [clientPackageFilter, setClientPackageFilter] = useState('all');

  const pendingReservations = reservations.filter((r) => r.status === 'pending');
  const pendingProposedPlans = adminProposedPlans.filter((p) => p.status === 'pending');
  const thirtyDaysAgo = new Date();
  thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
  const newClients = clients.filter((c) => c.createdAt?.seconds && new Date(c.createdAt.seconds * 1000) > thirtyDaysAgo);
  const activeClients = clients.filter((c) => c.subscriptionStatus === 'active');
  const expiredClients = clients.filter((c) => c.subscriptionStatus === 'paused' || c.subscriptionStatus === 'expired');

  const filteredClients = clients.filter((client) => {
    const nameEmail = `${client.displayName || ''} ${client.email || ''}`.toLowerCase();
    const matchesSearch = !clientSearchTerm || nameEmail.includes(clientSearchTerm.toLowerCase().trim());
    const matchesStatus = clientStatusFilter === 'all' || (client.subscriptionStatus || 'pending') === clientStatusFilter;
    const matchesPackage = clientPackageFilter === 'all' || client.packageId === clientPackageFilter;
    return matchesSearch && matchesStatus && matchesPackage;
  });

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
    ['overview', t('admin.nav.overview', 'Overview'), <LayoutDashboard key="ov" size={16} />],
    ['website', t('admin.nav.website', 'Website / CMS'), <Globe2 key="web" size={16} />],
    ['clients', t('admin.nav.clients', 'Clients'), <UserRound key="cl" size={16} />],
    ['subscriptions', t('admin.nav.subscriptions', 'Packages & Subscriptions'), <CircleDollarSign key="sub" size={16} />],
    ['nutrition', t('admin.nav.nutrition', 'Nutrition'), <Apple key="nu" size={16} />],
    ['progress', t('admin.nav.progress', 'Progress & Analytics'), <BarChart3 key="pr" size={16} />],
    ['videos', t('admin.nav.videos', 'Videos / Media'), <Video key="vid" size={16} />],
    ['requests', t('admin.nav.requests', 'Requests / Inbox'), <Send key="req" size={16} />],
    ['notifications', t('admin.nav.notifications', 'Notifications'), <Sparkles key="notif" size={16} />],
    ['settings', t('admin.nav.settings', 'Settings'), <Bot key="st" size={16} />]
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
    <main className="section admin-view">
      <button className="back-link" type="button" onClick={() => onGo('home')}>
        <ArrowLeft size={16} />
        {t('dashboard.backHome')}
      </button>
      <div className="dashboard-heading">
        <div>
          <p className="eyebrow">Elevate with Malek</p>
          <h1>{t('admin.title', 'Admin Control Center')}</h1>
          <p>{t('admin.subtitle', 'Complete management and oversight for clients, content, subscriptions, and AI coaching.')}</p>
        </div>
        <span className="subscription-pill active">{language.toUpperCase()}</span>
      </div>

      <nav className="dashboard-tabs-bar admin-nav-bar" aria-label="Admin Sections">
        {navTabs.map(([key, label, icon]) => (
          <button
            key={key}
            type="button"
            className={`tab-btn ${adminTab === key ? 'active' : ''}`}
            onClick={() => setAdminTab(key)}
          >
            {icon}
            <span>{label}</span>
            {key === 'requests' && (pendingReservations.length + pendingProposedPlans.length > 0) && (
              <span className="nav-badge">{pendingReservations.length + pendingProposedPlans.length}</span>
            )}
          </button>
        ))}
      </nav>

      {adminTab === 'overview' && (
        <div className="dashboard-grid">
          <div className="overview-summary-grid">
            <div className="summary-card">
              <div className="summary-card-icon"><UserRound size={20} /></div>
              <div className="summary-card-content">
                <span className="summary-label">{t('admin.overview.totalClients', 'Total Clients')}</span>
                <strong>{clients.length}</strong>
                <span className="summary-sub">{newClients.length} {t('admin.overview.newClients', 'New in last 30d')}</span>
              </div>
            </div>

            <div className="summary-card">
              <div className="summary-card-icon"><CircleDollarSign size={20} /></div>
              <div className="summary-card-content">
                <span className="summary-label">{t('admin.overview.pendingApprovals', 'Pending Approvals')}</span>
                <strong>{pendingReservations.length}</strong>
                <span className="summary-sub">{t('admin.overview.recentPurchases', 'Awaiting payment verification')}</span>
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
          </div>

          <section className="tool-panel wide">
            <div className="panel-title">
              <Info size={20} className="text-accent" />
              <h2>{t('admin.overview.attentionTitle', 'What needs your attention right now?')}</h2>
            </div>
            {pendingReservations.length === 0 && pendingProposedPlans.length === 0 ? (
              <div className="empty-state-box">
                <Check size={32} />
                <p>{t('admin.overview.noAlerts', 'All caught up! No urgent pending actions requiring your attention.')}</p>
              </div>
            ) : (
              <div className="urgent-alerts-list">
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
        </div>
      )}

      {adminTab === 'clients' && selectedClientId && (
        <div className="dashboard-grid">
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

                <nav className="dashboard-tabs-bar sub-tabs-bar" aria-label="Client Detail Sections">
                  {[
                    ['overview', t('admin.clientMgmt.detailTabs.overview', 'Overview')],
                    ['subscription', t('admin.clientMgmt.detailTabs.subscription', 'Subscription & Package')],
                    ['profile', t('admin.clientMgmt.detailTabs.profile', 'Profile & Assessment')],
                    ['nutrition', t('admin.clientMgmt.detailTabs.nutrition', 'Nutrition Plan')],
                    ['dailyTracking', t('admin.clientMgmt.detailTabs.dailyTracking', 'Daily Tracking')],
                    ['progress', t('admin.clientMgmt.detailTabs.progress', 'Progress & Analytics')],
                    ['beforeAfter', t('admin.clientMgmt.detailTabs.beforeAfter', 'Before & After')],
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
                      <button className="primary-action compact" type="submit">
                        <Save size={18} /> {t('admin.save')}
                      </button>
                    </form>
                  </section>
                )}

                {clientDetailTab === 'nutrition' && (
                  <section className="tool-panel wide">
                    <div className="panel-title">
                      <Apple size={20} />
                      <h2>{t('admin.clientMgmt.detailTabs.nutrition', 'Nutrition Plan')}</h2>
                    </div>
                    <form className="admin-form" onSubmit={saveNutritionPlan}>
                      <textarea
                        placeholder={t('admin.nutritionPlaceholder')}
                        value={nutritionForm.body}
                        onChange={(event) => setNutritionForm({ clientId: selectedClientId, body: event.target.value })}
                        rows={8}
                      />
                      <div className="result-slot-actions">
                        <button className="primary-action compact" type="submit">
                          <Save size={18} /> {t('admin.save')}
                        </button>
                        <button className="icon-button danger" type="button" onClick={clearNutritionPlan} title={t('admin.clearPlan')}>
                          <Trash2 size={16} />
                        </button>
                      </div>
                      {nutritionStatus && <p className="form-status">{nutritionStatus}</p>}
                    </form>
                  </section>
                )}

                {clientDetailTab === 'dailyTracking' && (
                  <DailyTrackerComponent db={db} profile={clientObj} t={t} user={{ uid: selectedClientId }} />
                )}

                {clientDetailTab === 'progress' && (
                  <section className="tool-panel wide">
                    <div className="panel-title">
                      <BarChart3 size={20} />
                      <h2>{t('admin.chart')}</h2>
                    </div>
                    <form className="admin-form" onSubmit={saveChart}>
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
                        const fd = new FormData(e.target);
                        const limitVal = Number(fd.get('dailyLimit')) || 10;
                        await setDoc(doc(db, 'aiUsage', selectedClientId), { dailyLimit: limitVal, updatedAt: serverTimestamp() }, { merge: true });
                        setStatus(t('admin.saved'));
                      }}
                    >
                      <label>
                        {t('admin.aiAdmin.setDailyLimit', 'Daily Question Limit')}
                        <input name="dailyLimit" type="number" defaultValue={10} min={1} max={100} />
                      </label>
                      <button className="primary-action compact" type="submit">
                        <Save size={18} /> {t('admin.aiAdmin.saveLimit', 'Update Limit')}
                      </button>
                    </form>
                  </section>
                )}
              </div>
            );
          })()}
        </div>
      )}

      {adminTab === 'clients' && !selectedClientId && (
        <div className="dashboard-grid">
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
              {filteredClients.length === 0 ? (
                <p className="nutrition-copy">{t('admin.noCheckins', 'No clients matching the selected search or filter criteria.')}</p>
              ) : (
                filteredClients.map((client) => (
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
                  </article>
                ))
              )}
            </div>
          </section>
        </div>
      )}

      {adminTab === 'website' && (
        <div className="dashboard-grid">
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
            <div className="dashboard-grid">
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
                      <button className="primary-action compact" type="submit" disabled={!heroFile || uploadingHero}>
                        <Upload size={18} />
                        {uploadingHero ? t('admin.uploading') : t('admin.save', 'Save Hero Image')}
                      </button>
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
            <div className="dashboard-grid">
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
                      <button className="primary-action compact" type="submit" disabled={!aboutFile || uploadingAbout}>
                        <Upload size={18} />
                        {uploadingAbout ? t('admin.uploading') : t('admin.save', 'Save About Image')}
                      </button>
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

                <div className="discount-indicator-card">
                  <div>
                    <span style={{ fontSize: '0.82rem', color: 'var(--muted)', display: 'block' }}>
                      {t('admin.packageDiscountLabel', 'Calculated Discount Percentage')}
                    </span>
                    <strong className="discount-value">{calcPackageDiscount(packageForm.originalPrice, packageForm.price, packageForm.isManualDiscount, packageForm.manualDiscount)}% OFF</strong>
                  </div>
                  <span className={`status-badge ${packageForm.isManualDiscount ? 'manual' : 'auto'}`}>
                    {packageForm.isManualDiscount
                      ? t('admin.manualOverride', 'Manual Override')
                      : t('admin.automaticCalc', 'Automatic')}
                  </span>
                </div>

                <label className="checkbox-field-label" style={{ fontWeight: 600 }}>
                  <input
                    type="checkbox"
                    checked={packageForm.isManualDiscount}
                    onChange={(e) => setPackageForm({ ...packageForm, isManualDiscount: e.target.checked })}
                    style={{ width: 'auto', minHeight: 'auto' }}
                  />
                  <span>{t('admin.enableManualDiscount', 'Override calculated discount percentage manually')}</span>
                </label>

                {packageForm.isManualDiscount && (
                  <label>
                    {t('admin.manualDiscountLabel', 'Custom Discount Percentage (0 - 100%)')}
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={packageForm.manualDiscount}
                      onChange={(e) => setPackageForm({ ...packageForm, manualDiscount: e.target.value })}
                      placeholder="e.g. 25"
                    />
                  </label>
                )}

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
          )}

          {websiteTab === 'transformations' && (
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
          )}
        </div>
      )}

      {adminTab === 'subscriptions' && (
        <div className="dashboard-grid">
          <section className="tool-panel wide">
            <div className="panel-title">
              <Flame size={20} />
              <h2>{t('admin.packages', 'Packages & Subscriptions')}</h2>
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

              <div className="discount-indicator-card">
                <div>
                  <span style={{ fontSize: '0.82rem', color: 'var(--muted)', display: 'block' }}>
                    {t('admin.packageDiscountLabel', 'Calculated Discount Percentage')}
                  </span>
                  <strong className="discount-value">{calcPackageDiscount(packageForm.originalPrice, packageForm.price, packageForm.isManualDiscount, packageForm.manualDiscount)}% OFF</strong>
                </div>
                <span className={`status-badge ${packageForm.isManualDiscount ? 'manual' : 'auto'}`}>
                  {packageForm.isManualDiscount
                    ? t('admin.manualOverride', 'Manual Override')
                    : t('admin.automaticCalc', 'Automatic')}
                </span>
              </div>

              <label className="checkbox-field-label" style={{ fontWeight: 600 }}>
                <input
                  type="checkbox"
                  checked={packageForm.isManualDiscount}
                  onChange={(e) => setPackageForm({ ...packageForm, isManualDiscount: e.target.checked })}
                  style={{ width: 'auto', minHeight: 'auto' }}
                />
                <span>{t('admin.enableManualDiscount', 'Override calculated discount percentage manually')}</span>
              </label>

              {packageForm.isManualDiscount && (
                <label>
                  {t('admin.manualDiscountLabel', 'Custom Discount Percentage (0 - 100%)')}
                  <input
                    type="number"
                    min={0}
                    max={100}
                    value={packageForm.manualDiscount}
                    onChange={(e) => setPackageForm({ ...packageForm, manualDiscount: e.target.value })}
                    placeholder="e.g. 25"
                  />
                </label>
              )}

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
        </div>
      )}

      {adminTab === 'nutrition' && (
        <div className="dashboard-grid">
          <section className="tool-panel wide">
            <div className="panel-title">
              <Apple size={20} />
              <h2>{t('admin.nutrition', 'Nutrition Plans Management')}</h2>
            </div>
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

            {nutritionForm.clientId && (
              <form className="admin-form" onSubmit={saveNutritionPlan} style={{ marginTop: '1rem' }}>
                <textarea
                  placeholder={t('admin.nutritionPlaceholder')}
                  value={nutritionForm.body}
                  onChange={(event) => setNutritionForm({ ...nutritionForm, body: event.target.value })}
                  rows={8}
                />
                <div className="result-slot-actions">
                  <button className="primary-action compact" type="submit">
                    <Save size={18} /> {t('admin.save')}
                  </button>
                  <button className="icon-button danger" type="button" onClick={clearNutritionPlan} title={t('admin.clearPlan')}>
                    <Trash2 size={16} />
                  </button>
                </div>
                {nutritionStatus && <p className="form-status">{nutritionStatus}</p>}
              </form>
            )}
          </section>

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
        <div className="dashboard-grid">
          <section className="tool-panel wide">
            <div className="panel-title">
              <BarChart3 size={20} />
              <h2>{t('admin.chart', 'Progress & Analytics Management')}</h2>
            </div>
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
                {chartStatus && <p className="form-status">{chartStatus}</p>}
              </form>
            )}
          </section>
        </div>
      )}

      {adminTab === 'settings' && (
        <div className="dashboard-grid">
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
                const fd = new FormData(e.target);
                const limitVal = Number(fd.get('globalDailyLimit')) || 10;
                await setDoc(doc(db, 'systemSettings', 'aiConfig'), { globalDailyLimit: limitVal, updatedAt: serverTimestamp() }, { merge: true });
                setStatus(t('admin.saved'));
              }}
            >
              <label>
                {t('admin.aiAdmin.setDailyLimit', 'Default Daily Question Limit')}
                <input name="globalDailyLimit" type="number" defaultValue={10} min={1} max={100} />
              </label>
              <button className="primary-action compact" type="submit">
                <Save size={18} /> {t('admin.save', 'Save Settings')}
              </button>
            </form>
          </section>
        </div>
      )}

      {adminTab === 'requests' && (
        <div className="dashboard-grid">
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
        <div className="dashboard-grid">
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
              <button className="primary-action compact" type="submit" disabled={Boolean(uploadingTasks.video)}>
                <Upload size={18} />
                {uploadingTasks.video ? t('admin.uploading') : t('admin.save')}
              </button>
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
        <div className="dashboard-grid">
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
                      <option value="nutrition">{t('dashboard.tabs.nutrition', 'Nutrition')}</option>
                      <option value="ai">{t('dashboard.tabs.ai', 'AI Coach')}</option>
                      <option value="tracking">{t('dashboard.tabs.tracking', 'Daily Log')}</option>
                      <option value="progress">{t('dashboard.tabs.progress', 'Progress')}</option>
                      <option value="transformations">{t('dashboard.tabs.transformations', 'Before & After')}</option>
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

