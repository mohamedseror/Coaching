// Shared UI used by the public site and one or more app screens.

import React, { useEffect, useRef, useState } from 'react';
import { ArrowRight, BadgePercent, Calendar, Check, ChevronRight, Gift, X } from 'lucide-react';
import { fallbackTransformations, packages, stats } from '../data/content.js';
import { usePublicResults, useStorageUrl } from '../hooks/useFirestoreCollection.js';
import { useReveal } from '../hooks/useReveal.js';
import { formatEgp, getPackageText, getPackagePrice, getPackageDurationMonths, getPackageDurationText, isPackageActive, getPackageOriginalPrice, getPackageDiscount, getActivePackagePromotion, getPackageFriendsOffer, getPromotionCopy, getFriendsOfferCopy, OfferCountdown, OfferSubscriberProgress } from '../lib/appHelpers.jsx';
import { Plot, Query, Relay } from '@lucasmarkes/hairline/react';

export const coachPhoto = '/coach-hero.jpg';
export const coachAboutPhoto = '/coAbout.jpeg';



export function Modal({ children, labelledBy, onClose }) {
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


export function EmMark() {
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


export function Hero({ onCheckout, t }) {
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
            <picture>
              <source
                type="image/webp"
                srcSet={'/coach-hero-sm.webp 640w, /coach-hero-800.webp 800w, /coach-hero.webp 1050w'}
                sizes={'(max-width: 760px) 94vw, 400px'}
              />
              <img
                src={coachPhoto}
                srcSet={'/coach-hero-sm.jpg 640w, /coach-hero-800.jpg 800w, /coach-hero.jpg 1050w'}
                sizes={'(max-width: 760px) 94vw, 400px'}
                alt={t('about.coachLabel')}
                loading="eager"
                fetchPriority="high"
                decoding="async"
              />
            </picture>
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


function CountUpStat({ value }) {
  const elementRef = useRef(null);
  const [display, setDisplay] = useState(value);

  useEffect(() => {
    const node = elementRef.current;
    const match = String(value).match(/^(\d+(?:\.\d+)?)(.*)$/);
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!node || !match || motion.matches || !('IntersectionObserver' in window)) return undefined;

    const target = Number(match[1]);
    const decimals = (match[1].split('.')[1] || '').length;
    const suffix = match[2];
    let frame = 0;
    let startedAt;
    setDisplay(`${(0).toFixed(decimals)}${suffix}`);

    const tick = (time) => {
      startedAt ??= time;
      const progress = Math.min((time - startedAt) / 1600, 1);
      const eased = 1 - (1 - progress) ** 3;
      setDisplay(progress === 1 ? value : `${(target * eased).toFixed(decimals)}${suffix}`);
      if (progress < 1) frame = requestAnimationFrame(tick);
    };
    const observer = new IntersectionObserver(([entry]) => {
      if (!entry.isIntersecting) return;
      observer.disconnect();
      frame = requestAnimationFrame(tick);
    }, { threshold: 0.5 });
    observer.observe(node);

    const finish = () => {
      if (!motion.matches) return;
      observer.disconnect();
      cancelAnimationFrame(frame);
      setDisplay(value);
    };
    motion.addEventListener('change', finish);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame);
      motion.removeEventListener('change', finish);
    };
  }, [value]);

  return (
    <dd ref={elementRef} aria-label={value} style={{ fontVariantNumeric: 'tabular-nums' }}>
      <span aria-hidden="true">{display}</span>
    </dd>
  );
}

export function About({ t }) {
  const [portraitFailed, setPortraitFailed] = useState(false);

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
              <picture>
                <source type="image/webp" srcSet={'/coAbout.webp'} />
                <img
                  src={coachAboutPhoto}
                  alt={t('about.coachLabel')}
                  width="720"
                  height="1032"
                  loading="lazy"
                  decoding="async"
                  onError={() => setPortraitFailed(true)}
                />
              </picture>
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
                <CountUpStat value={stat.value} />
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}


export function Packages({ t, language, onCheckout, overrides, pricesLoading = false }) {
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
            <div className="package-grid-item" role="listitem" key={pkg.id}>
            <article className={`package-card ${pkg.popular ? 'popular' : ''} ${pkg.accent}`}>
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
            </div>
          );
        })}
      </Reveal>
    </section>
  );
}


export function Gallery({ t }) {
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
        <Reveal className="gallery-empty">
          <Plot
            className="figure-stage"
            intensity={0.55}
            play
            aria-label={t('gallery.emptyFigureLabel', 'A bar chart with no data yet: seven flat tabs that lift as the pointer brushes them.')}
          />
          <p>{t('gallery.empty', 'Results will appear here soon.')}</p>
        </Reveal>
      ) : (
        <Reveal className="transformation-slider-reveal">
          <TransformationSlider items={results} t={t} />
        </Reveal>
      )}
    </section>
  );
}


export function TransformationCard({ item, t }) {
  const beforeUrl = useStorageUrl(item.beforePath || item.beforeUrl);
  const afterUrl = useStorageUrl(item.afterPath || item.afterUrl);
  return (
    <article className="transformation-card">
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


export function TransformationSlider({ items, t }) {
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
          <div className="transformation-grid-item" role="listitem" key={item.id}>
            <TransformationCard item={item} t={t} />
          </div>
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


export function ImagePanel({ after, label, src }) {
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


export function Reveal({ as: Tag = 'div', className = '', children, ...rest }) {
  const [ref, visible] = useReveal();
  return (
    <Tag ref={ref} className={`${className} reveal${visible ? ' is-visible' : ''}`} {...rest}>
      {children}
    </Tag>
  );
}


export function HowItWorks({ t }) {
  const items = t('how.items', []);
  return (
    <section className="section how-section" aria-labelledby="how-heading">
      <Reveal className="section-heading narrow">
        <p className="eyebrow">{t('how.eyebrow')}</p>
        <h2 id="how-heading">{t('how.title')}</h2>
      </Reveal>
      <div className="how-layout">
        <Reveal className="how-figure-panel">
          <Relay
            className="how-figure"
            intensity={0.62}
            play
            aria-label={t('how.figureLabel')}
          />
          <div className="how-figure-meta">
            <span className="how-figure-caption">{t('how.figureCaption')}</span>
            <span className="how-figure-hint">{t('how.figureHint')}</span>
          </div>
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
      </div>
    </section>
  );
}


export function Faq({ t }) {
  const items = t('faq.items', []);
  return (
    <section id="faq" className="section faq-section" aria-labelledby="faq-heading">
      <Reveal className="section-heading narrow">
        <p className="eyebrow">{t('faq.eyebrow')}</p>
        <h2 id="faq-heading">{t('faq.title')}</h2>
      </Reveal>
      <div className="faq-layout">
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
        <Reveal className="faq-figure-panel">
          <Query
            className="faq-figure"
            intensity={0.6}
            play
            aria-label={t('faq.figureLabel')}
          />
          <div className="faq-figure-meta">
            <span className="faq-figure-caption">{t('faq.figureCaption')}</span>
            <span className="faq-figure-hint">{t('faq.figureHint')}</span>
          </div>
        </Reveal>
      </div>
    </section>
  );
}

