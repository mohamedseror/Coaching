import React, { useEffect, useState } from 'react';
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
  Play,
  Save,
  Shield,
  Sparkles,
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
  collection,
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
import coachphoto from './assets/coachphoto.jpg';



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
              src={coachphoto}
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
  const [receipt, setReceipt] = useState(null);
  const [status, setStatus] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const currentPackage = packages.find((pkg) => pkg.id === selectedPackage) || packages[1];
  const text = getPackageText(t, currentPackage.id);

  async function submitReservation(event) {
    event.preventDefault();
    setStatus('');
    setSubmitError('');
    setSubmitting(true);
    try {
      if (!db) throw new Error(t('checkout.notConfigured'));

      let receiptPath = '';
      if (receipt && storage) {
        const slug = `${Date.now()}-${name || 'client'}`.replace(/\s+/g, '-').toLowerCase();
        receiptPath = `receipts/${slug}.jpg`;
        const uploadRef = ref(storage, receiptPath);
        await uploadBytesResumable(uploadRef, receipt);
      }

      await addDoc(collection(db, 'checkoutReservations'), {
        name,
        contact,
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

function ReservationRow({ reservation, t, onConfirm }) {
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
          <button type="button" onClick={() => onConfirm(reservation)}>
            <Check size={16} />
          </button>
        )}
      </div>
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
                <ReservationRow key={reservation.id} reservation={reservation} t={t} onConfirm={confirmReservation} />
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
