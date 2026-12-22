import React, { lazy, Suspense, useEffect, useRef, useState } from 'react';
import { ArrowRight, Check, CircleDollarSign, Globe2, LayoutDashboard, Lock, LogIn, LogOut, Menu, MessageCircle, Mail, Moon, Shield, Sun, UserRound, X, Smartphone, Eye, EyeOff } from 'lucide-react';
import { useAuth } from './providers/AuthProvider.jsx';
import { useLanguage } from './providers/LanguageProvider.jsx';

import { addDoc, collection, db, getDocs, hasFirebaseConfig, query, serverTimestamp, startFreeWeek, where } from './firebase';
import { uploadToCloudinary } from './cloudinary.js';

import { contactInfo, packages, paymentDetails, paymentMethods } from './data/content.js';
import { usePackageOverrides } from './hooks/useFirestoreCollection.js';

import { createNotification } from './hooks/useNotifications.js';
import { useHeaderVisibility } from './hooks/useHeaderVisibility.js';

import { PhoneInput } from "react-international-phone";
import "react-international-phone/style.css";
import AnimatedBackground from './components/AnimatedBackground.jsx';

import { NotificationBell } from './components/NotificationBell.jsx';

import { formatEgp, getPackageText, parseRoute, buildRoutePath, timestampToMillis, getPackageDurationMonths, getPackageDurationText, isPackageActive, getActivePackagePromotion, getPackageFriendsOffer, getPromotionCopy, getFriendsOfferCopy, OfferCountdown, OfferSubscriberProgress, createPackageSnapshot, isSubscriptionExpired } from './lib/appHelpers.jsx';
import { applySeoMeta } from './lib/seo.js';
import { getFreeDaysLeft, getFreeStartNoticeKey, hasCompletedProfileAssessment, hasContactPhone, resolveFreeBannerAction, shouldShowFreeBanner } from './lib/access.js';
import { Settle } from '@lucasmarkes/hairline/react';
import { Modal, EmMark, Hero, About, Packages, Gallery, HowItWorks, Faq } from './components/shared.jsx';
const Dashboard = lazy(() => import('./pages/Dashboard.jsx'));
const AdminPanel = lazy(() => import('./pages/AdminPanel.jsx'));
const Legal = lazy(() => import('./pages/Legal.jsx'));
const SupportPage = lazy(() => import('./pages/SupportPage.jsx'));
function App() {
  const { t, language, dir, setLanguage } = useLanguage();
  const { user, profile, isAdmin, loading: authLoading, profileLoading, logout, refreshProfile } = useAuth();
  const [view, setView] = useState(() => parseRoute(window.location.pathname).view);
  const [dashboardTab, setDashboardTab] = useState(() => {
    const route = parseRoute(window.location.pathname);
    return route.view === 'dashboard' ? route.tab : 'overview';
  });
  const [adminTab, setAdminTab] = useState(() => {
    const route = parseRoute(window.location.pathname);
    return route.view === 'admin' ? route.tab : 'overview';
  });
  const [legalTab, setLegalTab] = useState(() => {
    const route = parseRoute(window.location.pathname);
    return route.view === 'legal' ? route.tab : 'privacy';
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
  const [authIntent, setAuthIntent] = useState(null);
  const [activeSection, setActiveSection] = useState('home');
  const [freeBannerNow, setFreeBannerNow] = useState(() => Date.now());
  const [freeBannerNoticeKey, setFreeBannerNoticeKey] = useState('');
  const [freeStartPending, setFreeStartPending] = useState(false);
  const [freeAssessmentPending, setFreeAssessmentPending] = useState(() => {
    try {
      return window.sessionStorage.getItem('elevate.freeAssessmentPending') === '1';
    } catch {
      return false;
    }
  });
  const [freeBannerDismissed, setFreeBannerDismissed] = useState(() => {
    try {
      return window.sessionStorage.getItem('elevate.freeBannerDismissed') === '1';
    } catch {
      return false;
    }
  });
  const profileRef = useRef(profile);
  const userRef = useRef(user);
  const authHandledRef = useRef(null);
  const { overrides: packageOverrides, pricesLoading: packagePricesLoading } = usePackageOverrides();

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

  // Auth modal callbacks must read the newest profile even when the account
  // was still loading at the moment the banner button was pressed.
  useEffect(() => {
    profileRef.current = profile;
  }, [profile]);

  useEffect(() => {
    userRef.current = user;
  }, [user]);

  // Keep the "days left" copy honest as time passes; access itself is still
  // decided from server time in rules and in the callable.
  useEffect(() => {
    const timer = window.setInterval(() => setFreeBannerNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  // Mirror view state to the URL (covers every tab switch, including
  // notification deep-links and inner tab bars, with no per-site changes).
  useEffect(() => {
    if (routeNotFound) return undefined;
    const path = buildRoutePath(view, view === 'dashboard' ? dashboardTab : view === 'admin' ? adminTab : view === 'legal' ? legalTab : null);
    if (window.location.pathname !== path) window.history.pushState(null, '', path);
    return undefined;
  }, [view, dashboardTab, adminTab, legalTab, routeNotFound]);

  // Browser back/forward buttons feed the URL back into view state.
  useEffect(() => {
    const onPopState = () => {
      const route = parseRoute(window.location.pathname);
      setRouteNotFound(route.notFound);
      setView(route.view);
      if (route.view === 'dashboard') setDashboardTab(route.tab);
      if (route.view === 'admin') setAdminTab(route.tab);
      if (route.view === 'legal') setLegalTab(route.tab);
      window.scrollTo(0, 0);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  useEffect(() => {
    applySeoMeta({ view, legalTab, routeNotFound, language });
  }, [view, legalTab, routeNotFound, language]);

  const goTo = (target) => {
    if (target === 'dashboard' && !user) {
      setAuthOpen(true);
      return;
    }
    setRouteNotFound(false);
    setView(target);
    if (target === 'support') {
      window.history.pushState(null, '', buildRoutePath('support'));
      window.scrollTo({ top: 0, behavior: 'instant' });
      return;
    }
    if (target === 'home') window.setTimeout(() => document.getElementById('home')?.scrollIntoView({ behavior: 'smooth' }), 0);
    else window.scrollTo(0, 0);
  };

  const goToPackages = () => {
    setRouteNotFound(false);
    setView('home');
    window.setTimeout(() => document.getElementById('packages')?.scrollIntoView({ behavior: 'smooth' }), 20);
  };

  const openAuth = () => {
    authHandledRef.current = null;
    setAuthIntent(null);
    setPendingCheckout(null);
    setFreeBannerNoticeKey('');
    setAuthOpen(true);
  };

  const openFreeWeekAuth = () => {
    authHandledRef.current = null;
    setPendingCheckout(null);
    setAuthIntent('free-week');
    setFreeBannerNoticeKey('');
    setAuthOpen(true);
  };

  // AuthSection unmounts as soon as Firebase publishes the new user, so the
  // hand-off is handled by an App-level effect. Closing the outer modal
  // (Escape / backdrop / X) abandons the pending intent.
  const abandonAuth = () => {
    authHandledRef.current = null;
    setAuthOpen(false);
    setAuthIntent(null);
    setPendingCheckout(null);
  };

  const startCheckout = (packageId) => {
    setSelectedPackage(packageId);
    if (!user) {
      authHandledRef.current = null;
      setAuthIntent('checkout');
      setFreeBannerNoticeKey('');
      setAuthOpen(true);
      setPendingCheckout(packageId);
      return;
    }
    setCheckoutOpen(true);
  };

  const dismissFreeBanner = () => {
    setFreeBannerDismissed(true);
    try {
      window.sessionStorage.setItem('elevate.freeBannerDismissed', '1');
    } catch {
      /* private mode — the banner stays hidden for this render/session only */
    }
  };

  const followFreeBannerDecision = (decision) => {
    if (decision.action === 'dashboard') {
      setRouteNotFound(false);
      setView('dashboard');
      return;
    }
    if (decision.action === 'packages') {
      goToPackages();
      return;
    }
    setFreeBannerNoticeKey(decision.reason === 'no_profile' ? 'refresh' : 'generic');
  };

  const setAssessmentPending = (value) => {
    setFreeAssessmentPending(value);
    try {
      if (value) window.sessionStorage.setItem('elevate.freeAssessmentPending', '1');
      else window.sessionStorage.removeItem('elevate.freeAssessmentPending');
    } catch {
      /* private mode — in-memory state still drives the current session */
    }
  };

  const activateFreeWeek = async (
    latestProfile = profileRef.current,
    latestUser = userRef.current,
    accountIsAdmin = isAdmin
  ) => {
    // Re-decide from the live profile: a paid/admin/expired account must never
    // reach the callable, even if the UI was rendered from stale state.
    const decision = resolveFreeBannerAction(latestProfile, {
      isAdmin: accountIsAdmin || latestProfile?.role === 'admin',
      nowMs: Date.now()
    });
    if (decision.action !== 'start') {
      followFreeBannerDecision(decision);
      return;
    }

    if (!latestUser) {
      setFreeBannerNoticeKey('loginAgain');
      authHandledRef.current = null;
      setAuthIntent('free-week');
      setAuthOpen(true);
      return;
    }
    // Keep the intent across an email-verification refresh so finishing the
    // assessment can start the free week without clicking the banner again.
    setAssessmentPending(true);

    if (!latestUser.emailVerified && !latestUser.phoneNumber) {
      setFreeBannerNoticeKey('verifyIdentity');
      return;
    }

    // Name and phone live in the profile assessment, so signup (especially
    // Google signup) stays frictionless. Send the client there first and start
    // the free week as soon as the assessment is saved.
    if (!hasCompletedProfileAssessment(latestProfile) || !hasContactPhone(latestProfile)) {
      setFreeBannerNoticeKey('');
      setView('dashboard');
      return;
    }

    setAssessmentPending(false);
    setFreeStartPending(true);
    setFreeBannerNoticeKey('');
    let activated = false;
    try {
      await startFreeWeek();
      activated = true;
    } catch (error) {
      // Never surface Firebase's raw English message in the public banner.
      setFreeBannerNoticeKey(getFreeStartNoticeKey(error));
    } finally {
      setFreeStartPending(false);
    }
    if (!activated) return;

    // The callable already wrote the profile. A failed refresh is not a failed
    // activation, so navigate either way and let the dashboard re-read it.
    try {
      await refreshProfile();
    } catch {
      /* best effort — the server write already succeeded */
    }
    setFreeBannerNoticeKey('');
    setView('dashboard');
  };

  const handleFreeBannerAction = () => {
    if (freeStartPending) return;
    setFreeBannerNoticeKey('');
    if (!user) {
      openFreeWeekAuth();
      return;
    }
    void activateFreeWeek();
  };

  const handleFreeWeekAfterAuth = async ({ profile: signedInProfile, user: signedInUser }) => {
    // Use the values published by AuthProvider: refs in this component may not
    // have been flushed yet in the same effect cycle.
    const latestProfile = signedInProfile || profileRef.current;
    const decision = resolveFreeBannerAction(latestProfile, {
      isAdmin: isAdmin || latestProfile?.role === 'admin',
      nowMs: Date.now()
    });
    if (decision.action === 'start') {
      await activateFreeWeek(latestProfile, signedInUser || userRef.current, isAdmin);
      return;
    }
    followFreeBannerDecision(decision);
  };

  const finishFreeAssessment = async (assessedProfile) => {
    if (!freeAssessmentPending) return;
    setAssessmentPending(false);
    await activateFreeWeek(assessedProfile || profileRef.current, userRef.current, isAdmin);
  };

  const handleAuthSuccess = (signedIn = {}) => {
    const intent = authIntent;
    const checkoutAfterLogin = pendingCheckout;
    setRouteNotFound(false);
    setAuthOpen(false);
    setAuthIntent(null);
    setPendingCheckout(null);

    if (checkoutAfterLogin) {
      setCheckoutOpen(true);
      return;
    }
    if (intent === 'free-week') {
      void handleFreeWeekAfterAuth({
        profile: signedIn.profile || profileRef.current,
        user: signedIn.user || userRef.current
      });
      return;
    }
    setView('dashboard');
  };

  // AuthSection unmounts as soon as Firebase publishes the new user, so the
  // success hand-off lives here and waits for the profile before acting. A
  // logged-out subscriber must never reach startFreeWeek through the banner.
  useEffect(() => {
    if (!authOpen) {
      authHandledRef.current = null;
      return undefined;
    }
    if (!user || profileLoading || !profile) return undefined;
    const key = `${user.uid}:${authIntent || 'auth'}:${pendingCheckout || ''}`;
    if (authHandledRef.current === key) return undefined;
    authHandledRef.current = key;
    handleAuthSuccess({ profile, user });
    return undefined;
    // handleAuthSuccess is intentionally read fresh on every render; the ref
    // guard makes repeated runs harmless.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authOpen, authIntent, pendingCheckout, profile, profileLoading, user]);

  const isPublicView = view !== 'dashboard' && view !== 'admin';
  const freeBannerDecision = shouldShowFreeBanner(profile, { isLoggedIn: Boolean(user), isAdmin, nowMs: freeBannerNow });
  const showFreeBanner = isPublicView
    && !routeNotFound
    && !authLoading
    && (user ? Boolean(profile) : true)
    && !freeBannerDismissed
    && freeBannerDecision.show;
  const freeDaysLeft = freeBannerDecision.state === 'free_active' ? getFreeDaysLeft(profile, freeBannerNow) : 0;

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

      {showFreeBanner && (
        <FreeWeekBanner
          state={freeBannerDecision.state}
          daysLeft={freeDaysLeft}
          language={language}
          notice={freeBannerNoticeKey ? t(`freeBanner.notice.${freeBannerNoticeKey}`) : ''}
          pending={freeStartPending}
          onAction={handleFreeBannerAction}
          onClose={dismissFreeBanner}
          t={t}
        />
      )}

      {routeNotFound ? (
        <main className="section">
          <div className="guard-panel">
            <Settle
              className="figure-stage figure-stage--sm"
              intensity={0.6}
              play
              aria-label={t('common.figureSettleLabel', 'An isometric diagram of twelve crooked tiles sliding into a tree as the pointer nears.')}
            />
            <h1>{t('notFound.title', 'Page not found')}</h1>
            <p>{t('notFound.body', "This page doesn't exist or was moved.")}</p>
            <button className="primary-action" type="button" onClick={() => { setRouteNotFound(false); goTo('home'); }}>
              {t('dashboard.backHome')}
            </button>
          </div>
        </main>
      ) : view === 'support' ? (
        <Suspense fallback={<main className="section"><div className="guard-panel"><p>{t('admin.loading')}</p></div></main>}>
          <SupportPage onBack={() => goTo('home')} t={t} language={language} />
        </Suspense>
      ) : view === 'legal' ? (
        <Suspense fallback={<main className="section"><div className="guard-panel"><p>{t('admin.loading')}</p></div></main>}>
          <Legal
            type={legalTab}
            language={language}
            onBack={() => { setRouteNotFound(false); goTo('home'); }}
            onSupport={() => { setRouteNotFound(false); setView('support'); window.history.pushState(null, '', buildRoutePath('support')); window.scrollTo({ top: 0, behavior: 'instant' }); }}
        onLegal={(type) => { setRouteNotFound(false); setLegalTab(type); window.history.pushState(null, '', buildRoutePath('legal', type)); }}
            t={t}
          />
        </Suspense>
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
          <Suspense fallback={<main className="section"><div className="guard-panel"><p>{t('dashboard.loading')}</p></div></main>}><Dashboard t={t} language={language} forceAssessment={freeAssessmentPending} onAssessmentComplete={finishFreeAssessment} onGo={goTo} onRenew={() => startCheckout(profile?.purchasedPackageId || 'momentum')} activeTab={dashboardTab} setActiveTab={setDashboardTab} /></Suspense>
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
          <Suspense fallback={<main className="section"><div className="guard-panel"><p>{t('admin.loading')}</p></div></main>}><AdminPanel t={t} language={language} onGo={goTo} onLanguage={setLanguage} onTheme={() => setTheme((current) => (current === 'dark' ? 'light' : 'dark'))} overrides={packageOverrides} activeTab={adminTab} setActiveTab={setAdminTab} theme={theme} /></Suspense>
        )
      ) : (
        <main>
          <Hero t={t} onCheckout={goToPackages} />
          <About t={t} />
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

      {authOpen && (!user || profileLoading || !profile) && (
        <Modal onClose={abandonAuth} labelledBy="auth-title">
          <AuthSection
            key={authIntent || 'auth'}
            initialMode={authIntent === 'free-week' ? 'signup' : 'login'}
            t={t}
          />
        </Modal>
      )}

      <Footer
        t={t}
        onSupport={() => { setRouteNotFound(false); setView('support'); window.history.pushState(null, '', buildRoutePath('support')); window.scrollTo({ top: 0, behavior: 'instant' }); }}
        onLegal={(type) => {
          setRouteNotFound(false);
          setLegalTab(type);
          setView('legal');
        }}
      />
      <WhatsAppButton t={t} />
    </div>
  );
}

function toLocaleCount(count, language) {
  if (language !== 'ar') return String(count);
  const arabicDigits = ['٠', '١', '٢', '٣', '٤', '٥', '٦', '٧', '٨', '٩'];
  return String(count).replace(/\d/g, (digit) => arabicDigits[Number(digit)]);
}

function getFreeBannerCopy(state, daysLeft, language, t) {
  if (state === 'free_active') {
    const remaining = daysLeft === 1
      ? t('freeBanner.freeActive.oneDay')
      : t('freeBanner.freeActive.days').replace('{{count}}', toLocaleCount(daysLeft, language));
    return {
      title: t('freeBanner.freeActive.title'),
      detail: `${remaining} ${t('freeBanner.freeActive.body')}`,
      short: remaining,
      cta: t('freeBanner.freeActive.cta')
    };
  }
  if (state === 'free_expired') {
    return {
      title: t('freeBanner.freeExpired.title'),
      detail: t('freeBanner.freeExpired.body'),
      short: t('freeBanner.freeExpired.short'),
      cta: t('freeBanner.freeExpired.cta')
    };
  }
  if (state === 'eligible') {
    return {
      title: t('freeBanner.eligible.title'),
      detail: t('freeBanner.eligible.body'),
      short: t('freeBanner.eligible.short'),
      cta: t('freeBanner.eligible.cta')
    };
  }
  return {
    title: t('freeBanner.loggedOut.title'),
    detail: t('freeBanner.loggedOut.body'),
    short: t('freeBanner.loggedOut.short'),
    cta: t('freeBanner.loggedOut.cta')
  };
}

function FreeWeekBanner({ daysLeft, language, notice, onAction, onClose, pending, state, t }) {
  const copy = getFreeBannerCopy(state, daysLeft, language, t);
  return (
    <aside className="public-free-banner" data-state={state} role="status" aria-live="polite">
      <span className="public-free-banner__corner public-free-banner__corner--top" aria-hidden="true">NEW</span>
      <span className="public-free-banner__corner public-free-banner__corner--bottom" aria-hidden="true">NEW</span>
      <div className="public-free-banner__text">
        <strong>{copy.title}</strong>
        <span className="public-free-banner__detail">{copy.detail}</span>
        <span className="public-free-banner__short">{copy.short}</span>
        {notice && <span className="public-free-banner__notice">{notice}</span>}
      </div>
      <span className="public-free-banner__marker" aria-hidden="true">•</span>
      <button className="public-free-banner__action" type="button" onClick={onAction} disabled={pending}>
        <span>{pending ? t('freeBanner.starting') : copy.cta}</span>
        <ArrowRight size={18} aria-hidden="true" />
      </button>
      <button
        className="public-free-banner__close"
        type="button"
        onClick={onClose}
        aria-label={t('freeBanner.close')}
        title={t('freeBanner.close')}
      >
        <X size={16} aria-hidden="true" />
      </button>
    </aside>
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
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);
  const headerRef = useRef(null);
  // Keep the header pinned open while the drawer is visible; otherwise hide it
  // on scroll down and reveal it on the slightest scroll up.
  const headerHidden = useHeaderVisibility(headerRef, menuOpen);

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
    <header ref={headerRef} className={`site-header${headerHidden ? ' site-header--hidden' : ''}`}>
      <a className="brand-mark" href="/" onClick={(event) => { event.preventDefault(); onGo('home'); }} aria-label="Elevate with Malek">
        <EmMark />
        <span>
          <strong>Elevate</strong>
          <small>with Malek</small>
        </span>
      </a>

      <nav className="main-nav" aria-label="Primary navigation">
        {navItems.map(([id, label]) => (
          <a
            href={`/#${id}`}
            key={id}
            onClick={(event) => { event.preventDefault(); handleAnchor(id); }}
            className={view === 'home' && activeSection === id ? 'active' : ''}
            aria-current={view === 'home' && activeSection === id ? 'page' : undefined}
          >
            {label}
          </a>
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
              <a
                href={`/#${id}`}
                key={id}
                className={`text-button mobile-nav-item ${view === 'home' && activeSection === id ? 'active' : ''}`}
                onClick={(event) => { event.preventDefault(); handleAnchor(id); }}
              >
                {label}
              </a>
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
            <button className="text-button mobile-nav-item" type="button" onClick={() => { closeMenu(); onGo('support'); }}>
              <MessageCircle size={18} />
              {t('footer.support', 'Support')}
            </button>
            <button className="text-button mobile-nav-item" type="button" onClick={() => onLanguage(language === 'ar' ? 'en' : 'ar')}>
              <Globe2 size={18} />
              {language === 'ar' ? 'EN' : 'AR'}
            </button>
            {!user && (
              <button
                className="text-button dark mobile-nav-item auth-cta"
                type="button"
                onClick={() => {
                  closeMenu();
                  onAuth();
                }}
              >
                <LogIn size={18} />
                {t('nav.signin')}
              </button>
            )}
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
  const [agreeTerms, setAgreeTerms] = useState(false);
  // "Already on a plan" guard. blockState: 'loading' | 'none' | 'active' | 'pending'
  const [blockState, setBlockState] = useState('loading');
  const [planChangeRequesting, setPlanChangeRequesting] = useState(false);
  const [planChangeSent, setPlanChangeSent] = useState(false);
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

  // "Already on a plan" guard: a client who has an active subscription or a
  // receipt awaiting review cannot start a new checkout. Once the plan is
  // expired (or paused and past its end), they may renew normally.
  useEffect(() => {
    if (!db || !user?.uid) {
      setBlockState('none');
      return undefined;
    }
    let active = true;
    const activePlan = profile?.subscriptionStatus === 'active' && !isSubscriptionExpired({
      purchasedAt: profile?.purchasedAt,
      purchasedPackageDurationMonths: profile?.purchasedPackageDurationMonths
    });
    (async () => {
      try {
        const snap = await getDocs(query(collection(db, 'checkoutReservations'), where('userId', '==', user.uid)));
        let hasPending = false;
        snap.forEach((item) => {
          if ((item.data() || {}).status === 'pending') hasPending = true;
        });
        if (!active) return;
        if (hasPending) setBlockState('pending');
        else if (activePlan) setBlockState('active');
        else setBlockState('none');
      } catch {
        if (!active) return;
        // Fail safe toward "active" if we cannot verify and the profile shows an
        // active plan; otherwise allow checkout.
        setBlockState(activePlan ? 'active' : 'none');
      }
    })();
    return () => {
      active = false;
    };
  }, [user?.uid, profile?.subscriptionStatus, profile?.purchasedAt, profile?.purchasedPackageDurationMonths]);

  // Client asks to change plan: notify the admin instead of starting a checkout.
  async function requestPlanChange() {
    if (!user?.uid || planChangeRequesting) return;
    setPlanChangeRequesting(true);
    try {
      const desiredId = selectedPackageId;
      const desiredText = getPackageText(t, desiredId, overrides, language);
      await createNotification({
        id: `plan_change_${user.uid}_${Date.now()}`,
        type: 'plan_change',
        title: 'Plan Change Request',
        body: `${name || profile?.displayName || user.email || 'Client'} is already on a plan and requested to change to ${desiredText.name} (${desiredId.toUpperCase()}). Current: ${(profile?.purchasedPackageName || profile?.purchasedPackageId || '—')}.`,
        recipientType: 'admin',
        priority: 'high',
        actionType: 'nav_tab',
        actionTarget: 'clients',
        createdBy: user.uid
      });
      setPlanChangeSent(true);
    } catch {
      setSubmitError(t('checkout.submitError'));
    } finally {
      setPlanChangeRequesting(false);
    }
  }

  async function submitReservation(event) {
    event.preventDefault();
    setStatus('');
    setSubmitError('');

    if (!agreeTerms) {
      setSubmitError(t('checkout.agreeTermsRequired', 'You must agree to the Terms of Service and Refund Policy to continue.'));
      return;
    }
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

      // Idempotency guard (rate limiting): a client with an active plan or one
      // pending review cannot submit again. Checked BEFORE the receipt upload
      // so spam attempts cost nothing. Expired users pass (renewal).
      if (blockState === 'active' || blockState === 'pending') {
        setSubmitError(blockState === 'pending' ? t('checkout.alreadyPending') : t('checkout.alreadyOnPlanBody'));
        return;
      }
      if (user?.uid) {
        try {
          const existing = await getDocs(query(collection(db, 'checkoutReservations'), where('userId', '==', user.uid)));
          let hasPending = false;
          existing.forEach((item) => {
            if ((item.data() || {}).status === 'pending') hasPending = true;
          });
          const planActive = profile?.subscriptionStatus === 'active' && !isSubscriptionExpired(profile);
          if (hasPending) {
            setBlockState('pending');
            setSubmitError(t('checkout.alreadyPending'));
            return;
          }
          if (planActive) {
            setBlockState('active');
            setSubmitError(t('checkout.alreadyOnPlanBody'));
            return;
          }
        } catch {
          // Non-fatal: if the check itself fails, let the submission proceed.
        }
      }

      const receiptPath = await uploadToCloudinary(receipt, 'image', 'receipts');
      const fullContact = `+${phone}`;

      // Never send pricing to the server: the reservation document is written by
      // the browser, so a forged durationMonths/paidPrice would be honoured at
      // confirm time. The admin confirm flow derives the real package pricing
      // from /packages + overrides. `pricingSnapshot` above is for on-screen
      // display only.
      const resRef = await addDoc(collection(db, 'checkoutReservations'), {
        name,
        contact: fullContact,
        userId: user?.uid || null,
        packageId: selectedPackageId,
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
        createdBy: user.uid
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

      {blockState === 'active' || blockState === 'pending' ? (
        <div className="plan-guard">
          <div className="plan-guard-icon"><Lock size={26} /></div>
          <h3>{t('checkout.alreadyOnPlanTitle', 'You already have a plan')}</h3>
          <p>
            {blockState === 'pending'
              ? t('checkout.alreadyOnPlanPending', 'Your payment is under review. You cannot submit another purchase until this one is resolved.')
              : t('checkout.alreadyOnPlanBody', 'You are currently on a plan. You can subscribe again once your current plan expires.')}
          </p>
          <p className="plan-guard-current">
            {t('checkout.currentPlan', 'Current plan')}: <strong>{profile?.purchasedPackageName || profile?.purchasedPackageId || '—'}</strong>
          </p>
          {planChangeSent ? (
            <p className="form-status">{t('checkout.planChangeSent', 'Your change request was sent. The coach will contact you.')}</p>
          ) : (
            <button className="primary-action" type="button" onClick={requestPlanChange} disabled={planChangeRequesting}>
              <MessageCircle size={16} /> {planChangeRequesting ? t('checkout.processing', 'Processing…') : t('checkout.requestPlanChange', 'Request a plan change')}
            </button>
          )}
          <p className="checkout-followup">{t('checkout.planChangeHint', 'Want to switch packages now? Send a request and the coach will reach out.')}</p>
          <button className="switch-button" type="button" onClick={onClose}>
            {t('checkout.close', 'Close')}
          </button>
        </div>
      ) : !submitted ? (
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
          <label className="terms-agree">
            <input type="checkbox" checked={agreeTerms} onChange={(event) => setAgreeTerms(event.target.checked)} />
            <span>
              {t('checkout.agreePrefix', 'I agree to the')}{' '}
              <a href="/terms" target="_blank" rel="noopener noreferrer">
                {t('footer.terms', 'Terms of Service')}
              </a>{' '}
              {t('checkout.and', 'and')}{' '}
              <a href="/refund" target="_blank" rel="noopener noreferrer">
                {t('footer.refund', 'Refund Policy')}
              </a>
              {t('checkout.agreeSuffix', '.')}
            </span>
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

function AuthSection({ initialMode = 'login', t }) {
  const auth = useAuth();
  const [mode, setMode] = useState(initialMode);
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
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);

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
    // Bypass email validation for known admin
    if (form.email && (form.email.toLowerCase() === 'malekanss924@gmail.com' || form.email.toLowerCase() === 'mohamedredaa1999@gmail.com')) {
      // proceed
    }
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
      if (mode === 'login') {
        const email = (form.email || '').trim();
        await auth.login(email, form.password);
      }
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
            <input type="text" inputMode="email" value={form.email} onChange={(event) => setForm({ ...form, email: event.target.value })} autoComplete="email" />
          </span>
        </label>
        <label className="auth-field">
          <span className="auth-field-label">{t('auth.password')}</span>
          <span className="auth-field-wrap">
            <Lock size={18} />
            <input type={showPassword ? 'text' : 'password'} value={form.password} onChange={(event) => setForm({ ...form, password: event.target.value })} required minLength={6} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} />
            {form.password && (
              <button type="button" className="password-toggle" onClick={() => setShowPassword((prev) => !prev)} aria-label={showPassword ? t('auth.hidePassword', 'Hide password') : t('auth.showPassword', 'Show password')}>
                {showPassword ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            )}
          </span>
        </label>
        {mode === 'signup' && (
          <label className="auth-field">
            <span className="auth-field-label">{t('auth.confirmPassword')}</span>
            <span className="auth-field-wrap">
              <Lock size={18} />
              <input type={showConfirmPassword ? 'text' : 'password'} value={form.confirm} onChange={(event) => setForm({ ...form, confirm: event.target.value })} required minLength={6} autoComplete="new-password" />
              {form.confirm && (
                <button type="button" className="password-toggle" onClick={() => setShowConfirmPassword((prev) => !prev)} aria-label={showConfirmPassword ? t('auth.hidePassword', 'Hide password') : t('auth.showPassword', 'Show password')}>
                  {showConfirmPassword ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              )}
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

function Footer({ t, onLegal, onSupport }) {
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

            <div className="footer-legal">
        <a href="/support" onClick={(event) => { event.preventDefault(); onSupport?.(); }}>{t('footer.support', 'Support')}</a>
        <span>·</span>
        <a href="/privacy" onClick={(event) => { event.preventDefault(); onLegal?.('privacy'); }}>{t('footer.privacy', 'Privacy Policy')}</a>
        <span>·</span>
        <a href="/terms" onClick={(event) => { event.preventDefault(); onLegal?.('terms'); }}>{t('footer.terms', 'Terms of Service')}</a>
        <span>·</span>
        <a href="/refund" onClick={(event) => { event.preventDefault(); onLegal?.('refund'); }}>{t('footer.refund', 'Refund Policy')}</a>
      </div>
      <span>© 2026 Elevate with Malek. {t('footer.rights')}</span>
    </footer>
  );
}

export default App;
