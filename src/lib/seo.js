const SITE_NAME = 'Elevate with Malek';

export const ROUTE_CONTENT = {
  home: {
    en: {
      title: `${SITE_NAME} | Online Fitness Coaching (AR/EN)`,
      description:
        'Bilingual online fitness coaching from Egypt: personal training, nutrition plans, daily habit tracking, and weekly check-ins with Coach Malek.',
    },
    ar: {
      title: 'إليفيت مع مالك | كوتشينج فتنس أونلاين (عربي/إنجليزي)',
      description:
        'كوتشينج فتنس أونلاين مع الكوتش مالك من مصر: برنامج تمرين مخصص، خطة تغذية، متابعة عادات يومية، ومراجعة أسبوعية بالعربي والإنجليزي.',
    },
  },
  privacy: {
    en: {
      title: `Privacy Policy · ${SITE_NAME}`,
      description: `How ${SITE_NAME} collects, uses, and protects your data, and the rights you have over it.`,
    },
    ar: {
      title: `سياسة الخصوصية · ${SITE_NAME}`,
      description: 'كيف يجمع إليفيت مع مالك بياناتك ويستخدمها ويحميها، والحقوق المتاحة لك.',
    },
  },
  terms: {
    en: {
      title: `Terms of Service · ${SITE_NAME}`,
      description: `The terms that apply when you use ${SITE_NAME}, including subscriptions, payments, and account rules.`,
    },
    ar: {
      title: `شروط الخدمة · ${SITE_NAME}`,
      description: 'الشروط التي تحكم استخدامك لإليفيت مع مالك، بما في ذلك الاشتراكات والمدفوعات وقواعد الحساب.',
    },
  },
    refund: {
    en: {
      title: `Refund Policy — ${SITE_NAME}`,
      description: `When refunds are available for ${SITE_NAME} plans and how to request one.`,
    },
    ar: {
      title: `سياسة الاسترداد — ${SITE_NAME}`,
      description: 'متى يمكن استرداد مبلغ الاشتراك في Elevate with Malek وكيف تطلب ذلك.',
    },
  },
  support: {
    en: {
      title: `Support — ${SITE_NAME}`,
      description: 'Contact Elevate with Malek support. Send your name, email, phone number, and message and we will get back to you.',
    },
    ar: {
      title: `الدعم — ${SITE_NAME}`,
      description: 'تواصل مع دعم Elevate with Malek. ابعت اسمك وإيميلك ورقمك ورسالتك وهنرد عليك.',
    },
  },
dashboard: {
    en: {
      title: `Client Dashboard · ${SITE_NAME}`,
      description: 'Private client area for daily loops, meal plans, progress, files, and subscriptions.',
      robots: 'noindex, nofollow',
    },
    ar: {
      title: `لوحة العميل · ${SITE_NAME}`,
      description: 'منطقة عميل خاصة للمتابعة اليومية والوجبات والتقدم والملفات والاشتراكات.',
      robots: 'noindex, nofollow',
    },
  },
  admin: {
    en: {
      title: `Admin Control Center · ${SITE_NAME}`,
      description: 'Private administration area for coaches. Not intended for public search results.',
      robots: 'noindex, nofollow',
    },
    ar: {
      title: `لوحة التحكم · ${SITE_NAME}`,
      description: 'منطقة إدارة خاصة بالكوتش غير مخصصة لنتائج البحث العامة.',
      robots: 'noindex, nofollow',
    },
  },
  notFound: {
    en: {
      title: `Page not found · ${SITE_NAME}`,
      description: 'The requested page could not be found.',
      robots: 'noindex, follow',
    },
    ar: {
      title: `الصفحة غير موجودة · ${SITE_NAME}`,
      description: 'الصفحة المطلوبة غير موجودة.',
      robots: 'noindex, follow',
    },
  },
};

import { getSeoRouteKey } from './routes.js';

export { getSeoRouteKey };

function setMeta(selector, attribute, value) {
  const node = document.head.querySelector(selector);
  if (node) node.setAttribute(attribute, value);
}

export function applySeoMeta({ view, legalTab, routeNotFound, language }) {
  if (typeof document === 'undefined') return undefined;

  const lang = language === 'ar' ? 'ar' : 'en';
  const routeKey = getSeoRouteKey({ view, legalTab, routeNotFound });
  const content = ROUTE_CONTENT[routeKey][lang];
  const canonicalUrl = new URL(window.location.pathname, window.location.origin).href;
  const imageUrl = new URL('/cover-og.jpg', window.location.origin).href;

  document.title = content.title;
  setMeta('meta[name="description"]', 'content', content.description);
  setMeta('link[rel="canonical"]', 'href', canonicalUrl);

  let robots = document.head.querySelector('meta[name="robots"]');
  if (!robots) {
    robots = document.createElement('meta');
    robots.setAttribute('name', 'robots');
    document.head.appendChild(robots);
  }
  robots.setAttribute('content', content.robots || 'index, follow');

  setMeta('meta[property="og:url"]', 'content', canonicalUrl);
  setMeta('meta[property="og:title"]', 'content', content.title);
  setMeta('meta[property="og:description"]', 'content', content.description);
  setMeta('meta[property="og:image"]', 'content', imageUrl);
  setMeta('meta[name="twitter:url"]', 'content', canonicalUrl);
  setMeta('meta[name="twitter:title"]', 'content', content.title);
  setMeta('meta[name="twitter:description"]', 'content', content.description);
  setMeta('meta[name="twitter:image"]', 'content', imageUrl);

  return { routeKey, canonicalUrl, robots: robots.getAttribute('content') };
}
