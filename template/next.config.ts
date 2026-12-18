import type { NextConfig } from 'next';
import { PHASE_PRODUCTION_BUILD, PHASE_PRODUCTION_SERVER } from 'next/constants';

const isProduction = process.env.NODE_ENV === 'production';

const API_BASE_URL_HINT = 'Set it to the API base URL, for example https://api.example.com.';

// connect-src holds one entry per vendor (ACCESS-011). The product's own API is the first one.
// A value that is set but not a URL fails in every phase. An unset or empty value gives null, and the caller decides.
function parseApiOrigin(value: string | undefined): string | null {
  if (!value) return null;
  try {
    return new URL(value).origin;
  } catch {
    throw new Error(
      `NEXT_PUBLIC_API_BASE_URL is not a valid URL: "${value}". ${API_BASE_URL_HINT}`,
    );
  }
}

// A build or a server without the API origin would silently drop it from connect-src, so both fail.
function requireApiOrigin(origin: string | null): string {
  if (origin === null) {
    throw new Error(
      `NEXT_PUBLIC_API_BASE_URL is required to build or start the app. ${API_BASE_URL_HINT}`,
    );
  }
  return origin;
}

// The enforced Content-Security-Policy. A new third-party script, frame or connect origin is added here in the same
// change that adds the vendor, and recorded in docs/architecture/third-party-origins.md (ACCESS-014).
// It never contains 'unsafe-eval', `img-src` allows https: and not http:, and `upgrade-insecure-requests` is set.
const buildContentSecurityPolicy = (apiOrigin: string | null): string =>
  [
    // Anything not listed below may only load from this origin.
    "default-src 'self'",
    // Scripts from this origin plus the inline bootstrap scripts Next.js writes; a nonce would need a header per request, which makes every page dynamic.
    // Trade-off (owner-approved): 'unsafe-inline' stays because nonces would force dynamic rendering, against static-first pages (ACCESS-011).
    "script-src 'self' 'unsafe-inline'",
    // Styles from this origin plus inline style attributes that React and next/font emit.
    "style-src 'self' 'unsafe-inline'",
    // Images from this origin, data and blob URLs, and any https origin; plain http images are blocked.
    "img-src 'self' data: blob: https:",
    // Fonts from this origin and inlined data URLs.
    "font-src 'self' data:",
    // Fetch, XHR and WebSocket targets: this origin and the API origin.
    ['connect-src', "'self'", apiOrigin].filter(Boolean).join(' '),
    // No page may embed a frame from anywhere.
    "frame-src 'none'",
    // No other site may embed this app in a frame (clickjacking).
    "frame-ancestors 'none'",
    // No plugins (Flash, Java applets, embedded objects).
    "object-src 'none'",
    // An injected <base> tag cannot redirect relative URLs.
    "base-uri 'self'",
    // Forms post only to this origin.
    "form-action 'self'",
    // Every http subresource request is rewritten to https.
    'upgrade-insecure-requests',
  ].join('; ');

const buildSecurityHeaders = (apiOrigin: string | null) => [
  // The policy above. It is sent in production only: the development server needs 'unsafe-eval' and plain http for hot reload.
  ...(isProduction
    ? [{ key: 'Content-Security-Policy', value: buildContentSecurityPolicy(apiOrigin) }]
    : []),
  // No Strict-Transport-Security here (CF-019): HSTS is set in the Cloudflare zone settings, which add it to every response.
  // The browser trusts the declared Content-Type and never guesses a script type.
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  // Older browsers that ignore frame-ancestors still refuse to frame the app.
  { key: 'X-Frame-Options', value: 'DENY' },
  // Cross-origin requests get the origin only, and nothing over an https to http downgrade.
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  // The app asks for no camera, microphone or location.
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
  // Other sites that open the app in a window get no handle on it.
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
];

// The config is a function of the phase. `next typegen` and `storybook build` load this file with the same phase as
// `next build` but never call headers(), so the build phase checks for the API origin inside headers(), where only a real
// build reaches it. `next start` fails at load. Every other phase, `next dev` included, runs without the origin.
export default function nextConfig(phase: string): NextConfig {
  const apiOrigin = parseApiOrigin(process.env.NEXT_PUBLIC_API_BASE_URL);
  if (phase === PHASE_PRODUCTION_SERVER) requireApiOrigin(apiOrigin);

  return {
    cacheComponents: false,
    reactCompiler: true,
    poweredByHeader: false,
    async headers() {
      const connectOrigin =
        phase === PHASE_PRODUCTION_BUILD ? requireApiOrigin(apiOrigin) : apiOrigin;
      return [
        { source: '/:path*', headers: buildSecurityHeaders(connectOrigin) },
        // CF-007: immutable only in production. In development a chunk keeps its URL while its content changes.
        ...(isProduction
          ? [
              {
                source: '/_next/static/:path*',
                headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
              },
            ]
          : []),
      ];
    },
  };
}
