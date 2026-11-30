// Shared, dependency-free route helpers. Used by the client router and by the
// edge Worker that renders route metadata into the SPA shell.

export const ADMIN_TABS = [
  'overview',
  'website',
  'clients',
  'subscriptions',
  'nutrition',
  'progress',
  'videos',
  'requests',
  'notifications',
  'settings',
];

export const DASHBOARD_TAB_SLUGS = {
  overview: 'overview',
  tracking: 'daily-loops',
  nutrition: 'nutrition',
  progress: 'progress',
  training: 'training',
  ai: 'ai-coach',
  transformations: 'transformations',
  files: 'files',
  profile: 'profile',
};

export const DASHBOARD_SLUG_TO_TAB = Object.fromEntries(
  Object.entries(DASHBOARD_TAB_SLUGS).map(([tab, slug]) => [slug, tab])
);

export const LEGAL_TYPES = new Set(['privacy', 'terms', 'refund']);

export const normalizeRoutePath = (pathname) => {
  const clean = String(pathname || '/').split('?')[0].split('#')[0].replace(/\/+$/, '');
  return clean === '' ? '/' : clean;
};

export const parseRoute = (pathname) => {
  const path = normalizeRoutePath(pathname);
  if (path === '/') return { view: 'home', tab: null, notFound: false };
  const segments = path.slice(1).split('/');
  if (LEGAL_TYPES.has(segments[0])) {
    return { view: 'legal', tab: segments[0], notFound: segments.length !== 1 };
  }
  if (segments[0] === 'dashboard') {
    if (segments.length === 1) return { view: 'dashboard', tab: 'overview', notFound: false };
    const tab = DASHBOARD_SLUG_TO_TAB[segments[1]];
    if (segments.length === 2 && tab) return { view: 'dashboard', tab, notFound: false };
    return { view: 'home', tab: null, notFound: true };
  }
  if (segments[0] === 'admin') {
    if (segments.length === 1) return { view: 'admin', tab: 'overview', notFound: false };
    if (segments.length === 2 && ADMIN_TABS.includes(segments[1])) {
      return { view: 'admin', tab: segments[1], notFound: false };
    }
    return { view: 'home', tab: null, notFound: true };
  }
  return { view: 'home', tab: null, notFound: true };
};

export const buildRoutePath = (view, tab) => {
  if (view === 'dashboard') return `/dashboard/${DASHBOARD_TAB_SLUGS[tab] || 'overview'}`;
  if (view === 'admin') return `/admin/${ADMIN_TABS.includes(tab) ? tab : 'overview'}`;
  if (view === 'legal') return `/${LEGAL_TYPES.has(tab) ? tab : 'privacy'}`;
  return '/';
};

export const getSeoRouteKey = ({ view, legalTab, routeNotFound }) => {
  if (routeNotFound) return 'notFound';
  if (view === 'legal') return LEGAL_TYPES.has(legalTab) ? legalTab : 'privacy';
  if (view === 'dashboard' || view === 'admin') return view;
  return 'home';
};
