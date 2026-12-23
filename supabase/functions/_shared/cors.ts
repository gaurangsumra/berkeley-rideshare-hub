// Shared CORS + origin-allowlist helper for edge functions.
//
// Replaces the previous `Access-Control-Allow-Origin: *`. Because the browser
// sends Supabase auth as a Bearer token (not a cookie), classic CSRF doesn't
// apply, but reflecting any origin still invites cross-site abuse of these
// privileged endpoints. We echo back only allow-listed origins and reject
// browser requests from anywhere else. Configure via the ALLOWED_ORIGINS env
// var (comma-separated); the defaults cover local dev and the deployed app.

const ENV_ORIGINS = (Deno.env.get('ALLOWED_ORIGINS') ?? '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

// The deployed frontend origin is already configured as FRONTEND_URL for link
// building; trust it automatically so production never has to be listed twice.
const FRONTEND_ORIGIN = (() => {
  const raw = Deno.env.get('FRONTEND_URL');
  if (!raw) return null;
  try {
    return new URL(raw).origin;
  } catch {
    return raw.replace(/\/$/, '');
  }
})();

const SITE = 'https://berkeleyrides.netlify.app';
const DEFAULT_ORIGINS = ['http://localhost:5173', 'http://localhost:8080'];

const ALLOWED = [
  SITE,
  ...(ENV_ORIGINS.length ? ENV_ORIGINS : DEFAULT_ORIGINS),
  ...(FRONTEND_ORIGIN ? [FRONTEND_ORIGIN] : []),
];

/** Where links in emails and invites should lead: the site the request came
 *  from. It answered a moment ago, which a configured address may not. */
export function siteFor(req: Request): string {
  const origin = req.headers.get('origin');
  return origin && ALLOWED.includes(origin) ? origin : FRONTEND_ORIGIN ?? SITE;
}

export function corsHeaders(origin: string | null): Record<string, string> {
  // Echo the caller's origin when allow-listed; otherwise fall back to the
  // first configured origin so the response is never a wildcard.
  const allow = origin && ALLOWED.includes(origin) ? origin : ALLOWED[0];
  return {
    'Access-Control-Allow-Origin': allow,
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    'Vary': 'Origin',
  };
}

// A browser request carries an Origin header; server-to-server / cron callers
// (no Origin) are allowed through and still gated by JWT verification.
export function isAllowedOrigin(origin: string | null): boolean {
  return !origin || ALLOWED.includes(origin);
}
