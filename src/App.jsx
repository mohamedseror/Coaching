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
  WalletCards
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
import { contactInfo, fallbackTransformations, fallbackVideos, packages, paymentMethods, stats } from './data/content.js';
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

  const goTo = (target) => {
    if (target === 'dashboard' && !user) {
      setAuthOpen(true);
      window.setTimeout(() => document.getElementById('auth')?.scrollIntoView({ behavior: 'smooth' }), 20);
      return;
    }
    setView(target);
    setAuthOpen(false);
    if (target === 'home') window.setTimeout(() => document.getElementById('home')?.scrollIntoView({ behavior: 'smooth' }), 0);
  };

  const openAuth = () => {
    setAuthOpen(true);
    window.setTimeout(() => document.getElementById('auth')?.scrollIntoView({ behavior: 'smooth' }), 20);
  };

  const startCheckout = (packageId) => {
    setSelectedPackage(packageId);
    setView('checkout');
    window.setTimeout(() => document.getElementById('checkout')?.scrollIntoView({ behavior: 'smooth' }), 0);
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
        <Dashboard t={t} language={language} />
      ) : view === 'admin' ? (
        <AdminPanel t={t} language={language} />
      ) : (
        <main>
          <Hero t={t} onCheckout={() => startCheckout('momentum')} />
          <About t={t} />
          <Packages t={t} language={language} onCheckout={startCheckout} />
          <Gallery t={t} />
          <HowItWorks t={t} />
          <Checkout t={t} language={language} selectedPackage={selectedPackage} setSelectedPackage={setSelectedPackage} />
          <AuthSection t={t} open={authOpen} setOpen={setAuthOpen} onDashboard={() => setView('dashboard')} />
        </main>
      )}

      <Footer t={t} />
      <WhatsAppButton t={t} />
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
        <div className="map-card">
          <div className="topographic-lines" />
          <div className="ascent-bars">
            <span />
            <span />
            <span />
            <span />
          </div>
          <div className="map-pin pin-one" />
          <div className="map-pin pin-two" />
          <div className="map-copy">
            <p>{t('hero.visualTitle')}</p>
            <strong>{t('hero.visualNote')}</strong>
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

function Checkout({ language, selectedPackage, setSelectedPackage, t }) {
  const [method, setMethod] = useState('instapay');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState('');
  const currentPackage = packages.find((pkg) => pkg.id === selectedPackage) || packages[1];
  const text = getPackageText(t, currentPackage.id);

  async function submitReservation(event) {
    event.preventDefault();
    setStatus('');
    if (db) {
      await addDoc(collection(db, 'checkoutReservations'), {
        packageId: selectedPackage,
        paymentMethod: method,
        notes,
        status: 'pending',
        createdAt: serverTimestamp()
      });
    }
    setStatus(t('checkout.success'));
  }

  return (
    <section id="checkout" className="section checkout-section">
      <div className="checkout-panel">
        <div>
          <p className="eyebrow">{t('checkout.eyebrow')}</p>
          <h2>{t('checkout.title')}</h2>
          <p>{t('checkout.body')}</p>
          <div className="checkout-summary">
            <span>{t('checkout.selected')}</span>
            <strong>
              {text.name} · {formatEgp(currentPackage.price, language)}
            </strong>
          </div>
        </div>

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
          </fieldset>
          <label>
            {t('checkout.notes')}
            <textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder={t('checkout.notesPlaceholder')} />
          </label>
          <button className="primary-action" type="submit">
            <Save size={18} />
            {t('checkout.submit')}
          </button>
          {status && <p className="form-status">{status}</p>}
        </form>
      </div>
    </section>
  );
}

function AuthSection({ onDashboard, open, setOpen, t }) {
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
      setError(err.message);
    }
  }

  async function handleGoogle() {
    setError('');
    try {
      if (!auth.configured) throw new Error(t('auth.configMissing'));
      await auth.loginWithGoogle();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <section id="auth" className={`section auth-section ${open ? 'is-open' : ''}`}>
      <div className="auth-panel">
        <div>
          <p className="eyebrow">{t('nav.signin')}</p>
          <h2>{t('auth.title')}</h2>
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
    </section>
  );
}

function Dashboard({ language, t }) {
  const { user, profile, hasActiveSubscription } = useAuth();
  const { items: videos } = useFirestoreCollection('videos', fallbackVideos, 24);
  const [nutritionPlan, setNutritionPlan] = useState('');
  const [progress, setProgress] = useState({ weight: '', energy: '7', reflection: '' });
  const [status, setStatus] = useState('');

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
      <div className="dashboard-heading">
        <div>
          <p className="eyebrow">{profile?.displayName || user?.email}</p>
          <h1>{t('dashboard.title')}</h1>
          <p>{t('dashboard.subtitle')}</p>
        </div>
        <span className={`subscription-pill ${hasActiveSubscription ? 'active' : ''}`}>
          {hasActiveSubscription ? t('dashboard.active') : t('dashboard.inactive')}
        </span>
      </div>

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

function AdminPanel({ language, t }) {
  const { isAdmin } = useAuth();
  const [clients, setClients] = useState([]);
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
    loadClients();
    return () => {
      cancelled = true;
    };
  }, [isAdmin]);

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
              <article key={client.id} className="client-row">
                <div>
                  <strong>{client.displayName || client.email}</strong>
                  <span>{client.subscriptionStatus || 'pending'}</span>
                </div>
                <button type="button" onClick={() => activateClient(client)}>
                  <Check size={16} />
                </button>
              </article>
            ))}
          </div>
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
