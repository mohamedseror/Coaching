import { buildRoutePath, normalizeRoutePath, parseRoute } from './lib/routes.js';
import { getSeoRouteKey, ROUTE_CONTENT } from './lib/seo.js';

const LEGACY_ORIGIN = 'https://coachmalek.mohamedredaa1999.workers.dev';
const DYNAMIC_TEXT_ASSETS = new Set(['/sitemap.xml', '/robots.txt', '/llms.txt']);
// Hosts where there is no TLS listener to upgrade to (local dev / preview).
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

const escapeHtml = (value) =>
  String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

function replaceTag(html, regex, replacement) {
  return regex.test(html) ? html.replace(regex, replacement) : html.replace('</head>', `  ${replacement}\n  </head>`);
}

function renderHtml(html, { origin, pathname, route, status, method }) {
  const key = getSeoRouteKey({
    view: route.view,
    legalTab: route.tab,
    routeNotFound: route.notFound,
  });
  const content = ROUTE_CONTENT[key].en;
  const canonicalPath = route.notFound ? normalizeRoutePath(pathname) : buildRoutePath(route.view, route.tab);
  const canonicalUrl = `${origin}${canonicalPath}`;
  const imageUrl = `${origin}/cover-og.jpg`;

  let output = html.replaceAll(LEGACY_ORIGIN, origin);

  output = replaceTag(output, /<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(content.title)}</title>`);
  output = replaceTag(
    output,
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="description" content="${escapeHtml(content.description)}" />`
  );
  output = replaceTag(
    output,
    /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/i,
    `<link rel="canonical" href="${escapeHtml(canonicalUrl)}" />`
  );

  output = replaceTag(
    output,
    /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:url" content="${escapeHtml(canonicalUrl)}" />`
  );
  output = replaceTag(
    output,
    /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:title" content="${escapeHtml(content.title)}" />`
  );
  output = replaceTag(
    output,
    /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:description" content="${escapeHtml(content.description)}" />`
  );
  output = replaceTag(
    output,
    /<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/i,
    `<meta property="og:image" content="${escapeHtml(imageUrl)}" />`
  );

  output = replaceTag(
    output,
    /<meta\s+name="twitter:url"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:url" content="${escapeHtml(canonicalUrl)}" />`
  );
  output = replaceTag(
    output,
    /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:title" content="${escapeHtml(content.title)}" />`
  );
  output = replaceTag(
    output,
    /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:description" content="${escapeHtml(content.description)}" />`
  );
  output = replaceTag(
    output,
    /<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="twitter:image" content="${escapeHtml(imageUrl)}" />`
  );

  const robotsTag = `<meta name="robots" content="${escapeHtml(content.robots || 'index, follow')}" />`;
  if (/<meta\s+name="robots"/i.test(output)) {
    output = output.replace(/<meta\s+name="robots"\s+content="[^"]*"\s*\/?>/i, robotsTag);
  } else {
    output = output.replace('</head>', `  ${robotsTag}\n  </head>`);
  }

  // The body is rewritten per route, so none of the asset entity headers
  // (Content-Length, ETag, Last-Modified, Content-Encoding, ...) describe it.
  // Copying them let Cloudflare cache an empty HEAD variant under the static
  // asset ETag and serve it to browsers at "/". Build fresh headers instead.
  const responseHeaders = new Headers();
  responseHeaders.set('Content-Type', 'text/html; charset=UTF-8');
  responseHeaders.set('Cache-Control', 'no-store');

  return new Response(method === 'HEAD' ? null : output, { status, headers: responseHeaders });
}

function withStaticCache(response) {
  const cacheControl = response.headers.get('Cache-Control') || '';
  if (cacheControl.includes('immutable')) return response;

  const headers = new Headers(response.headers);
  headers.set('Cache-Control', 'public, max-age=3600');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function withDynamicOrigin(request, env, origin) {
  const response = await env.ASSETS.fetch(new URL(request.url).toString());
  if (!response.ok) return response;

  const body = (await response.text()).replaceAll(LEGACY_ORIGIN, origin);
  const headers = new Headers(response.headers);
  // The text was rewritten, so the asset's length/validator no longer apply.
  headers.delete('content-length');
  headers.delete('etag');
  headers.delete('last-modified');
  headers.delete('content-encoding');
  headers.set('Cache-Control', 'public, max-age=3600');
  return new Response(body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const forwardedProto = request.headers.get('x-forwarded-proto');

    // Workers.dev is served over both HTTP and HTTPS. Canonical traffic must
    // be HTTPS, especially before a custom domain and zone-level redirect.
    // Loopback hosts are exempt so `npm run dev` / `wrangler dev` can serve
    // locally: there is no TLS listener to upgrade to there.
    const isSecure = url.protocol === 'https:' || forwardedProto === 'https';
    const origin = isSecure ? `https://${url.host}` : `${url.protocol}//${url.host}`;
    if (!isSecure && !LOOPBACK_HOSTS.has(url.hostname)) {
      return new Response(null, {
        status: 301,
        headers: {
          Location: `https://${url.host}${url.pathname}${url.search}`,
          'Cache-Control': 'public, max-age=31536000, immutable',
          'Strict-Transport-Security': 'max-age=31536000; includeSubDomains; preload',
        },
      });
    }

    if (DYNAMIC_TEXT_ASSETS.has(url.pathname)) {
      return withDynamicOrigin(request, env, origin);
    }

    const assetResponse = await env.ASSETS.fetch(request);
    const contentType = (assetResponse.headers.get('content-type') || '').toLowerCase();

    // Real files (JS/CSS/images/fonts/etc.) are served untouched. The only
    // text/html response here is either the real index or the SPA fallback.
    if (!contentType.includes('text/html')) {
      return withStaticCache(assetResponse);
    }

    const pathname = url.pathname === '/index.html' ? '/' : url.pathname;
    const route = parseRoute(pathname);
    const html = await assetResponse.text();

    return renderHtml(html, {
      origin,
      pathname,
      route,
      status: route.notFound ? 404 : 200,
      method: request.method,
    });
  },
};
