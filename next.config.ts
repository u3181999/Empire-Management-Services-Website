import type { NextConfig } from "next";

const isProd = process.env.NODE_ENV === 'production'

// Stop a live deployment going out with a sign-in address that points at a developer's computer. With
// NEXTAUTH_URL=http://localhost:3000 left in the Vercel settings, admin sign-in would bounce visitors to localhost.
// Only checked for real production deployments on Vercel (VERCEL_ENV), never for local builds or previews.
if (process.env.VERCEL_ENV === 'production') {
  for (const name of ['NEXTAUTH_URL', 'AUTH_URL', 'NEXT_PUBLIC_SITE_URL']) {
    if (/localhost|127\.0\.0\.1/.test(process.env[name] ?? '')) {
      throw new Error(
        `${name} is "${process.env[name]}" in this production deployment. Set it to the live address ` +
          '(for example https://empiremanagementservices.com.au) in Vercel > Settings > Environment Variables, then redeploy.',
      )
    }
  }
}

// Content-Security-Policy (production only: the dev server needs eval and websockets for hot reload).
//
// 'unsafe-inline' is kept for scripts and styles because Next.js writes small inline <script> blocks
// to hydrate pages and a nonce-based policy would force every page to render dynamically (no static
// pages, slower, costlier). The other directives still do real work: no plugins, no framing of this
// site, no base-tag or form hijacking, and frames/connections only to the places we use.
//
// What each source is for:
//   img-src https:   OpenStreetMap map tiles (Leaflet), blog images, link previews
//   frame-src google the Google Maps embed on the NSW location page
//   connect-src self Vercel Web Analytics reports to our own domain (/_vercel/insights)
// Cloudflare Turnstile is only allowed when it is switched on (see lib/turnstile.ts).
const turnstile = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ? ' https://challenges.cloudflare.com' : ''

const contentSecurityPolicy = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline'" + turnstile,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self'",
  "frame-src https://www.google.com https://maps.google.com" + turnstile,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "upgrade-insecure-requests",
].join('; ')

// Old page address -> its replacement. Taken from the old site's own navigation (it has no sitemap).
const OLD_SITE_PAGES: Record<string, string> = {
  '/index.html': '/',
  '/index-2.html': '/',
  '/about.html': '/about',
  '/services.html': '/services',
  '/contact.html': '/contact',
  '/employment.html': '/employment',
  '/commercialresidential.html': '/services/commercial-residential-strata',
  '/commercialbuildings.html': '/services/commercial-buildings',
  '/governmentdepartments.html': '/services/government-departments',
  '/medicalcentres.html': '/services/medical-centres',
  '/shoppingcentres.html': '/services/shopping-centres',
  '/shoppingcentres%20.html': '/services/shopping-centres', // the old page name really did end in a space
  '/commercialwindowcleaning.html': '/services/commercial-window-cleaning',
  '/highpressurecleaning.html': '/services/high-pressure-cleaning',
  '/wasteremovalhygieneservices.html': '/services/waste-removal-hygiene',
  '/carpetcleaning.html': '/services/carpet-cleaning',
  '/carparkwarehousesweeping.html': '/services/car-park-warehouse-sweeping',
  '/graffitiremoval.html': '/services/graffiti-removal',
  '/industrialcleaning.html': '/services', // no longer offered
}
const OLD_SITE_REDIRECTS = Object.entries(OLD_SITE_PAGES).map(([source, destination]) => ({
  source,
  destination,
  permanent: true,
}))

const nextConfig: NextConfig = {
  serverExternalPackages: ['@prisma/client', 'prisma'],
  poweredByHeader: false, // don't advertise "X-Powered-By: Next.js"
  // Forms are small text; the admin blog editor is the largest thing sent. Anything bigger is refused.
  experimental: { serverActions: { bodySizeLimit: '200kb' } },
  async redirects() {
    // The news now lives under Blog > Industry News.
    return [
      { source: '/industry-news', destination: '/blog?category=industry-news', permanent: false },
      // The old case-study page made claims we could not substantiate, so it was removed.
      { source: '/commercial', destination: '/services', permanent: true },
      // Industrial Cleaning is no longer offered; keep any old link or search result working.
      { source: '/services/industrial-cleaning', destination: '/services', permanent: true },
      // The service was renamed: the business does building management, not strata management.
      { source: '/services/strata-management', destination: '/services/building-management', permanent: true },
      // The previous empiremanagementservices.com.au website used .html addresses (Google has them indexed). Without
      // these permanent redirects every one of them becomes a 404 the day the DNS moves, and the rankings go with them.
      ...OLD_SITE_REDIRECTS,
    ]
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          // No `preload`: that is a long-lived commitment for the domain and every subdomain.
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
          { key: 'X-Permitted-Cross-Domain-Policies', value: 'none' },
          ...(isProd ? [{ key: 'Content-Security-Policy', value: contentSecurityPolicy }] : []),
        ],
      },
      // Admin pages show customer details: never keep a copy in any cache, and never list them in search.
      {
        source: '/admin/:path*',
        headers: [
          { key: 'Cache-Control', value: 'no-store' },
          { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
        ],
      },
      // The same site is also reachable at Vercel's own *.vercel.app addresses (the project address, and one per
      // deployment). Search engines found them and list them beside the real domain, which splits the ranking. This
      // tells them to leave every vercel.app address out of results. The real domain is never affected.
      {
        source: '/:path*',
        has: [{ type: 'host', value: '.*[.]vercel[.]app' }],
        headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }],
      },
    ]
  },
};

export default nextConfig;
