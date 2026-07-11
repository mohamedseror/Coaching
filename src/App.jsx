import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BarChart3,
  Check,
  ChevronRight,
  CircleDollarSign,
  Dumbbell,
  Facebook,
  Flame,
  Globe2,
  ImageUp,
  Instagram,
  LayoutDashboard,
  Lock,
  LogIn,
  LogOut,
  MessageCircle,
  Play,
  Save,
  Shield,
  Sparkles,
  Upload,
  UserRound,
  Utensils,
  Video,
  WalletCards,
  X
} from 'lucide-react';
import { useAuth } from './providers/AuthProvider.jsx';
import { useLanguage } from './providers/LanguageProvider.jsx';
import {
  addDoc,
  collection,
  createPaymobPayment,
  db,
  doc,
  getDocs,
  hasFirebaseConfig,
  query,
  ref,
  serverTimestamp,
  setDoc,
  storage,
  updateDoc,
  uploadBytesResumable,
  where
} from './firebase';
import { contactInfo, fallbackTransformations, fallbackVideos, packages, paymentDetails, paymentMethods, stats } from './data/content.js';
import { useFirestoreCollection, useStorageUrl } from './hooks/useFirestoreCollection.js';

const formatEgp = (value, language) =>
  new Intl.NumberFormat(language === 'ar' ? 'ar-EG' : 'en-EG', {
    style: 'currency',
    currency: 'EGP',
    maximumFractionDigits: 0
  }).format(value);

const getPackageText = (t, id) => t(`packages.items.${id}`);

function App() {
  const { t, language, dir, setLanguage } = useLanguage();
  const { user, profile, isAdmin, logout } = useAuth();
  const [view, setView] = useState('home');
  const [selectedPackage, setSelectedPackage] = useState('momentum');
  const [authOpen, setAuthOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);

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
    setCheckoutOpen(true);
  };

  return (
    <div className="app-shell" data-dir={dir}>
      <Nav
        isAdmin={isAdmin}
        language={language}
        onAuth={openAuth}
        onGo={goTo}
        onLanguage={setLanguage}
        onLogout={logout}
        t={t}
        user={user}
        view={view}
      />

      {view === 'dashboard' ? (
        <Dashboard t={t} language={language} onGo={goTo} />
      ) : view === 'admin' ? (
        <AdminPanel t={t} language={language} onGo={goTo} />
      ) : (
        <main>
          <Hero t={t} onCheckout={() => startCheckout('momentum')} />
          <About t={t} />
          <Packages t={t} language={language} onCheckout={startCheckout} />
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
          />
        </Modal>
      )}

      {authOpen && !user && (
        <Modal onClose={() => setAuthOpen(false)} labelledBy="auth-title">
          <AuthSection t={t} setOpen={setAuthOpen} onDashboard={() => setView('dashboard')} />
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

function Nav({ isAdmin, language, onAuth, onGo, onLanguage, onLogout, t, user, view }) {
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
          <button type="button" key={id} onClick={() => handleAnchor(id)} className={view === id ? 'active' : ''}>
            {label}
          </button>
        ))}
      </nav>

      <div className="nav-actions">
        <button className="icon-button" type="button" onClick={() => onLanguage(language === 'ar' ? 'en' : 'ar')} title="Language">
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
  return (
    <section id="home" className="hero-section">
      <div className="hero-copy">
        <p className="eyebrow">{t('hero.eyebrow')}</p>
        <h1>{t('hero.title')}</h1>
        <p className="hero-body">{t('hero.body')}</p>
        <div className="hero-actions">
          <button className="primary-action angular" type="button" onClick={onCheckout}>
            <Sparkles size={20} />
            {t('hero.primary')}
          </button>
          <a className="quiet-link" href="#gallery">
            {t('hero.secondary')}
            <ChevronRight className="logical-chevron" size={18} />
          </a>
        </div>
      </div>

      <div className="elevation-visual" aria-label={t('hero.visualTitle')}>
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
  return (
    <section id="about" className="section about-section">
      <div className="section-heading">
        <p className="eyebrow">{t('about.eyebrow')}</p>
        <h2>{t('about.title')}</h2>
      </div>
      <div className="about-grid">
        <div className="coach-card">
          <div className="portrait-frame">
            <img
              src="/coach-photo.jpg"
              alt="Coach Malek"
              onError={(event) => {
                event.currentTarget.style.display = 'none';
                event.currentTarget.nextSibling.style.display = 'block';
              }}
            />
            <span>Malek</span>
          </div>
          <blockquote>{t('about.quote')}</blockquote>
        </div>
        <div className="about-copy">
          <p>{t('about.body')}</p>
          <div className="stats-grid">
            {stats.map((stat) => (
              <div className="stat-tile" key={stat.key}>
                <strong>{stat.value}</strong>
                <span>{t(`about.stats.${stat.key}`)}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function Packages({ t, language, onCheckout }) {
  return (
    <section id="packages" className="section packages-section">
      <div className="section-heading narrow">
        <p className="eyebrow">{t('packages.eyebrow')}</p>
        <h2>{t('packages.title')}</h2>
      </div>
      <div className="package-grid">
        {packages.map((pkg) => {
          const text = getPackageText(t, pkg.id);
          return (
            <article className={`package-card ${pkg.popular ? 'popular' : ''} ${pkg.accent}`} key={pkg.id}>
              {pkg.popular && <span className="popular-badge">{t('packages.popular')}</span>}
              <div>
                <h3>{text.name}</h3>
                <p>{text.tagline}</p>
              </div>
              <div className="price-line">
                <strong>{formatEgp(pkg.price, language)}</strong>
                <span>{t('packages.monthly')}</span>
              </div>
              <ul>
                {text.features.map((feature) => (
                  <li key={feature}>
                    <Check size={18} />
                    <span>{feature}</span>
                  </li>
                ))}
              </ul>
              <button className="package-action" type="button" onClick={() => onCheckout(pkg.id)}>
                {t('packages.cta')}
                <ArrowRight className="logical-arrow" size={18} />
              </button>
            </article>
          );
        })}
      </div>
    </section>
  );
}

function Gallery({ t }) {
  const { items } = useFirestoreCollection('transformations', fallbackTransformations, 9);
  return (
    <section id="gallery" className="section gallery-section">
      <div className="section-heading split">
        <div>
          <p className="eyebrow">{t('gallery.eyebrow')}</p>
          <h2>{t('gallery.title')}</h2>
        </div>
        <p>{t('gallery.body')}</p>
      </div>
      <div className="transformation-grid">
        {items.map((item) => (
          <TransformationCard item={item} key={item.id} t={t} />
        ))}
      </div>
    </section>
  );
}

function TransformationCard({ item, t }) {
  const beforeUrl = useStorageUrl(item.beforePath || item.beforeUrl);
  const afterUrl = useStorageUrl(item.afterPath || item.afterUrl);
  return (
    <article className="transformation-card">
      <div className="before-after">
        <ImagePanel src={beforeUrl} label={t('gallery.before')} />
        <ImagePanel src={afterUrl} label={t('gallery.after')} after />
      </div>
      <div className="transformation-copy">
        <strong>{item.name || t('gallery.fallbackCaption')}</strong>
        <span>
          {item.duration} · {item.packageId}
        </span>
        <p>{item.caption || t('gallery.fallbackCaption')}</p>
      </div>
    </article>
  );
}

function ImagePanel({ after, label, src }) {
  return (
    <div className={`image-panel ${after ? 'after' : 'before'}`}>
      {src ? <img src={src} alt={label} /> : <span>{label}</span>}
    </div>
  );
}

function HowItWorks({ t }) {
  const items = t('how.items', []);
  return (
    <section className="section how-section">
      <div className="section-heading narrow">
        <p className="eyebrow">{t('how.eyebrow')}</p>
        <h2>{t('how.title')}</h2>
      </div>
      <div className="rhythm-list">
        {items.map((item, index) => (
          <article key={item.title}>
            <span className="rhythm-dot">{index + 1}</span>
            <div>
              <h3>{item.title}</h3>
              <p>{item.body}</p>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

function Checkout({ language, onClose, selectedPackage, setSelectedPackage, t }) {
  const { user } = useAuth();
  const [method, setMethod] = useState('instapay');
  const [notes, setNotes] = useState('');
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [status, setStatus] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [iframeUrl, setIframeUrl] = useState('');
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState('');
  const currentPackage = packages.find((pkg) => pkg.id === selectedPackage) || packages[1];
  const text = getPackageText(t, currentPackage.id);

  async function submitReservation(event) {
    event.preventDefault();
    setStatus('');
    setPayError('');
    let reservationId = null;
    if (db) {
      const docRef = await addDoc(collection(db, 'checkoutReservations'), {
        name,
        contact,
        userId: user?.uid || null,
        packageId: selectedPackage,
        paymentMethod: method,
        notes,
        status: 'pending',
        createdAt: serverTimestamp()
      });
      reservationId = docRef.id;
    }

    if (method === 'card') {
      setPaying(true);
      try {
        const result = await createPaymobPayment({
          amountEgp: currentPackage.price,
          packageId: selectedPackage,
          name,
          email: contact.includes('@') ? contact : '',
          phone: contact.includes('@') ? '' : contact,
          reservationId
        });
        setIframeUrl(result.iframeUrl);
        setSubmitted(true);
      } catch (err) {
        setPayError(t('checkout.cardError'));
      } finally {
        setPaying(false);
      }
      return;
    }

    setStatus(t('checkout.success'));
    setSubmitted(true);
  }

  const whatsappMessage = encodeURIComponent(
    `${t('checkout.whatsappPrefix')} ${name || ''} — ${text.name} (${formatEgp(currentPackage.price, language)}) — ${t(`checkout.methods.${method}`)}`
  );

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
            {text.name} · {formatEgp(currentPackage.price, language)}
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
                  {getPackageText(t, pkg.id).name}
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
            <input value={contact} onChange={(event) => setContact(event.target.value)} placeholder={t('checkout.contactPlaceholder')} required />
          </label>
          <fieldset>
            <legend>{t('checkout.method')}</legend>
            <div className="payment-grid">
              {paymentMethods.map((item) => (
                <button className={method === item ? 'selected' : ''} type="button" key={item} onClick={() => setMethod(item)}>
                  {item === 'card' ? <WalletCards size={18} /> : <CircleDollarSign size={18} />}
                  <span>{t(`checkout.methods.${item}`)}</span>
                </button>
              ))}
            </div>
            {method === 'card' ? (
              <p className="payment-detail-box card-note">{t('checkout.cardNote')}</p>
            ) : (
              paymentDetails[method] && (
                <div className="payment-detail-box">
                  <span>{t('checkout.sendTo')}</span>
                  <strong>{paymentDetails[method].label}: {paymentDetails[method].value}</strong>
                </div>
              )
            )}
          </fieldset>
          <label>
            {t('checkout.notes')}
            <textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder={t('checkout.notesPlaceholder')} />
          </label>
          <button className="primary-action" type="submit" disabled={paying}>
            <Save size={18} />
            {paying ? t('checkout.processing') : method === 'card' ? t('checkout.payNow') : t('checkout.submit')}
          </button>
          {payError && <p className="form-error">{payError}</p>}
        </form>
      ) : method === 'card' && iframeUrl ? (
        <div className="checkout-success">
          <iframe src={iframeUrl} className="paymob-iframe" title="Paymob secure payment" />
          <button className="switch-button" type="button" onClick={onClose}>
            {t('checkout.close')}
          </button>
        </div>
      ) : (
        <div className="checkout-success">
          <p className="form-status">{status}</p>
          <a
            className="primary-action whatsapp-cta"
            href={`${contactInfo.whatsappLink}?text=${whatsappMessage}`}
            target="_blank"
            rel="noopener noreferrer"
          >
            <MessageCircle size={18} />
            {t('checkout.whatsappCta')}
          </a>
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
  const { user, profile, hasActiveSubscription, resendVerification } = useAuth();
  const { items: videos } = useFirestoreCollection('videos', fallbackVideos, 24);
  const [nutritionPlan, setNutritionPlan] = useState('');
  const [progress, setProgress] = useState({ weight: '', energy: '7', reflection: '' });
  const [status, setStatus] = useState('');
  const [resendStatus, setResendStatus] = useState('');

  const isPasswordAccount = user?.providerData?.[0]?.providerId === 'password';
  const needsVerification = isPasswordAccount && !user?.emailVerified;

  async function handleResend() {
    setResendStatus('');
    try {
      await resendVerification();
      setResendStatus(t('dashboard.verificationSent'));
    } catch (err) {
      setResendStatus(t('auth.errors.generic'));
    }
  }

  useEffect(() => {
    let cancelled = false;
    async function loadPlan() {
      if (!db || !user) return;
      const snapshot = await getDocs(query(collection(db, 'nutritionPlans'), where('userId', '==', user.uid)));
      if (!cancelled && !snapshot.empty) setNutritionPlan(snapshot.docs[0].data().body || '');
    }
    loadPlan();
    return () => {
      cancelled = true;
    };
  }, [user]);

  async function saveProgress(event) {
    event.preventDefault();
    setStatus('');
    if (db && user) {
      await addDoc(collection(db, 'progress'), {
        userId: user.uid,
        ...progress,
        createdAt: serverTimestamp()
      });
    }
    setStatus(t('dashboard.saved'));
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
          {hasActiveSubscription ? t('dashboard.active') : t('dashboard.inactive')}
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
      ) : (
      <div className="dashboard-grid">
        <section className="tool-panel wide">
          <div className="panel-title">
            <Video size={20} />
            <h2>{t('dashboard.videos')}</h2>
          </div>
          {!hasActiveSubscription ? (
            <div className="locked-state">
              <Lock size={24} />
              <p>{t('dashboard.locked')}</p>
            </div>
          ) : (
            <div className="video-list">
              {videos.map((video) => (
                <VideoRow key={video.id} video={video} language={language} />
              ))}
            </div>
          )}
        </section>

        <section className="tool-panel">
          <div className="panel-title">
            <Utensils size={20} />
            <h2>{t('dashboard.nutrition')}</h2>
          </div>
          <p className="nutrition-copy">{nutritionPlan || t('dashboard.planFallback')}</p>
        </section>

        <section className="tool-panel">
          <div className="panel-title">
            <BarChart3 size={20} />
            <h2>{t('dashboard.progress')}</h2>
          </div>
          <form className="progress-form" onSubmit={saveProgress}>
            <label>
              {t('dashboard.weight')}
              <input value={progress.weight} onChange={(event) => setProgress({ ...progress, weight: event.target.value })} />
            </label>
            <label>
              {t('dashboard.energy')}
              <input type="range" min="1" max="10" value={progress.energy} onChange={(event) => setProgress({ ...progress, energy: event.target.value })} />
            </label>
            <label>
              {t('dashboard.reflection')}
              <textarea value={progress.reflection} onChange={(event) => setProgress({ ...progress, reflection: event.target.value })} />
            </label>
            <button className="primary-action compact" type="submit">
              <Save size={18} />
              {t('dashboard.save')}
            </button>
            {status && <p className="form-status">{status}</p>}
          </form>
        </section>
      </div>
      )}
    </main>
  );
}

function VideoRow({ language, video }) {
  const url = useStorageUrl(video.storagePath || video.videoPath);
  return (
    <article className="video-row">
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
        <a href={url} target="_blank" rel="noreferrer">
          {language === 'ar' ? <ArrowLeft size={18} /> : <ArrowRight size={18} />}
        </a>
      ) : (
        <Lock size={18} />
      )}
    </article>
  );
}

function AdminPanel({ language, onGo, t }) {
  const { isAdmin } = useAuth();
  const [clients, setClients] = useState([]);
  const [reservations, setReservations] = useState([]);
  const [expandedClient, setExpandedClient] = useState(null);
  const [clientProgress, setClientProgress] = useState({});
  const [loadingProgress, setLoadingProgress] = useState(false);
  const [galleryForm, setGalleryForm] = useState({ name: '', duration: '', packageId: 'Momentum', caption: '', before: null, after: null });
  const [videoForm, setVideoForm] = useState({ title: '', category: '', duration: '', file: null });
  const [packageForm, setPackageForm] = useState({ id: 'momentum', price: 4500, enName: 'Momentum', arName: 'Momentum' });
  const [status, setStatus] = useState('');
  const [uploading, setUploading] = useState(false);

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
    loadClients();
    loadReservations();
    return () => {
      cancelled = true;
    };
  }, [isAdmin]);

  async function confirmReservation(reservation) {
    if (!db) return;
    await updateDoc(doc(db, 'checkoutReservations', reservation.id), { status: 'confirmed', updatedAt: serverTimestamp() });
    setReservations((current) => current.map((item) => (item.id === reservation.id ? { ...item, status: 'confirmed' } : item)));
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

  async function uploadFile(file, path) {
    if (!file || !storage) return '';
    const uploadRef = ref(storage, path);
    await uploadBytesResumable(uploadRef, file);
    return path;
  }

  async function saveTransformation(event) {
    event.preventDefault();
    setUploading(true);
    setStatus('');
    try {
      const slug = `${Date.now()}-${galleryForm.name || 'client'}`.replace(/\s+/g, '-').toLowerCase();
      const beforePath = await uploadFile(galleryForm.before, `public/transformations/${slug}-before.jpg`);
      const afterPath = await uploadFile(galleryForm.after, `public/transformations/${slug}-after.jpg`);
      if (db) {
        await addDoc(collection(db, 'transformations'), {
          name: galleryForm.name,
          duration: galleryForm.duration,
          packageId: galleryForm.packageId,
          caption: galleryForm.caption,
          beforePath,
          afterPath,
          createdAt: serverTimestamp()
        });
      }
      setStatus(t('admin.saved'));
    } finally {
      setUploading(false);
    }
  }

  async function saveVideo(event) {
    event.preventDefault();
    setUploading(true);
    setStatus('');
    try {
      const slug = `${Date.now()}-${videoForm.title || 'video'}`.replace(/\s+/g, '-').toLowerCase();
      const storagePath = await uploadFile(videoForm.file, `videos/${slug}.mp4`);
      if (db) {
        await addDoc(collection(db, 'videos'), {
          title: videoForm.title,
          category: videoForm.category,
          duration: videoForm.duration,
          storagePath,
          createdAt: serverTimestamp()
        });
      }
      setStatus(t('admin.saved'));
    } finally {
      setUploading(false);
    }
  }

  async function savePackage(event) {
    event.preventDefault();
    if (db) {
      await setDoc(
        doc(db, 'packages', packageForm.id),
        {
          price: Number(packageForm.price),
          translations: {
            en: { name: packageForm.enName },
            ar: { name: packageForm.arName }
          },
          updatedAt: serverTimestamp()
        },
        { merge: true }
      );
    }
    setStatus(t('admin.saved'));
  }

  async function activateClient(client) {
    if (!db) return;
    await updateDoc(doc(db, 'users', client.id), { subscriptionStatus: 'active', updatedAt: serverTimestamp() });
    setClients((current) => current.map((item) => (item.id === client.id ? { ...item, subscriptionStatus: 'active' } : item)));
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
                    <span>{client.subscriptionStatus || 'pending'}</span>
                  </div>
                  <div className="reservation-actions">
                    <button className="icon-button" type="button" onClick={() => toggleClientProgress(client)}>
                      <BarChart3 size={16} />
                    </button>
                    <button type="button" onClick={() => activateClient(client)}>
                      <Check size={16} />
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
                <article key={reservation.id} className="client-row reservation-row">
                  <div>
                    <strong>{reservation.name || t('admin.unknownClient')}</strong>
                    <span>
                      {reservation.packageId} · {t(`checkout.methods.${reservation.paymentMethod}`, reservation.paymentMethod)}
                    </span>
                    {reservation.notes && <p className="reservation-notes">{reservation.notes}</p>}
                  </div>
                  <div className="reservation-actions">
                    <span className={`subscription-pill ${reservation.status === 'confirmed' ? 'active' : ''}`}>
                      {reservation.status === 'confirmed' ? t('admin.confirmed') : t('admin.pending')}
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
                      <button type="button" onClick={() => confirmReservation(reservation)}>
                        <Check size={16} />
                      </button>
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="tool-panel">
          <div className="panel-title">
            <ImageUp size={20} />
            <h2>{t('admin.gallery')}</h2>
          </div>
          <form className="admin-form" onSubmit={saveTransformation}>
            <input placeholder={t('admin.clientName')} value={galleryForm.name} onChange={(event) => setGalleryForm({ ...galleryForm, name: event.target.value })} />
            <input placeholder={t('admin.duration')} value={galleryForm.duration} onChange={(event) => setGalleryForm({ ...galleryForm, duration: event.target.value })} />
            <input placeholder={t('admin.package')} value={galleryForm.packageId} onChange={(event) => setGalleryForm({ ...galleryForm, packageId: event.target.value })} />
            <textarea placeholder={t('admin.caption')} value={galleryForm.caption} onChange={(event) => setGalleryForm({ ...galleryForm, caption: event.target.value })} />
            <label>
              {t('admin.before')}
              <input type="file" accept="image/*" onChange={(event) => setGalleryForm({ ...galleryForm, before: event.target.files?.[0] })} />
            </label>
            <label>
              {t('admin.after')}
              <input type="file" accept="image/*" onChange={(event) => setGalleryForm({ ...galleryForm, after: event.target.files?.[0] })} />
            </label>
            <button className="primary-action compact" type="submit">
              <Upload size={18} />
              {uploading ? t('admin.uploading') : t('admin.save')}
            </button>
          </form>
        </section>

        <section className="tool-panel">
          <div className="panel-title">
            <Dumbbell size={20} />
            <h2>{t('admin.videos')}</h2>
          </div>
          <form className="admin-form" onSubmit={saveVideo}>
            <input placeholder={t('admin.videoTitle')} value={videoForm.title} onChange={(event) => setVideoForm({ ...videoForm, title: event.target.value })} />
            <input placeholder={t('admin.category')} value={videoForm.category} onChange={(event) => setVideoForm({ ...videoForm, category: event.target.value })} />
            <input placeholder={t('admin.duration')} value={videoForm.duration} onChange={(event) => setVideoForm({ ...videoForm, duration: event.target.value })} />
            <label>
              {t('admin.videoFile')}
              <input type="file" accept="video/*" onChange={(event) => setVideoForm({ ...videoForm, file: event.target.files?.[0] })} />
            </label>
            <button className="primary-action compact" type="submit">
              <Upload size={18} />
              {uploading ? t('admin.uploading') : t('admin.save')}
            </button>
          </form>
        </section>

        <section className="tool-panel">
          <div className="panel-title">
            <Flame size={20} />
            <h2>{t('admin.packages')}</h2>
          </div>
          <form className="admin-form" onSubmit={savePackage}>
            <select value={packageForm.id} onChange={(event) => setPackageForm({ ...packageForm, id: event.target.value })}>
              {packages.map((pkg) => (
                <option key={pkg.id} value={pkg.id}>
                  {getPackageText(t, pkg.id).name}
                </option>
              ))}
            </select>
            <input type="number" value={packageForm.price} onChange={(event) => setPackageForm({ ...packageForm, price: event.target.value })} />
            <input value={packageForm.enName} onChange={(event) => setPackageForm({ ...packageForm, enName: event.target.value })} />
            <input value={packageForm.arName} onChange={(event) => setPackageForm({ ...packageForm, arName: event.target.value })} />
            <button className="primary-action compact" type="submit">
              <Save size={18} />
              {t('admin.save')}
            </button>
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
        <a href={contactInfo.whatsappLink} target="_blank" rel="noopener noreferrer" className="social-link">
          <MessageCircle size={18} />
          <span>{t('footer.whatsapp')}</span>
        </a>
        <a href={contactInfo.instagramLink} target="_blank" rel="noopener noreferrer" className="social-link">
          <Instagram size={18} />
          <span>{t('footer.instagram')}</span>
        </a>
        <a href={contactInfo.facebookLink} target="_blank" rel="noopener noreferrer" className="social-link">
          <Facebook size={18} />
          <span>{t('footer.facebook')}</span>
        </a>
      </div>

      <span>© 2026 Elevate with Malek. {t('footer.rights')}</span>
    </footer>
  );
}

export default App;
