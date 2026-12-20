// Settings read from environment variables, with safe rules for production.
// "Production" means NODE_ENV=production or running on Vercel.
export const isProd = process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);

/**
 * Secret used to sign login cookies. Production refuses to run without one. A short one still
 * works (so an existing deployment keeps running and nobody is logged out) but logs a warning.
 */
let warned = false;
export function jwtSecret() {
  const s = process.env.JWT_SECRET;
  if (s) {
    if (isProd && s.length < 32 && !warned) {
      warned = true;
      console.warn('JWT_SECRET is shorter than 32 characters. Set a longer random value in Vercel (this logs everyone out once).');
    }
    return s;
  }
  if (isProd) throw new Error('JWT_SECRET is not set. Add it in Vercel: Settings > Environment Variables.');
  return 'local-dev-secret-change-me';
}

/** Customers can only order delivery within this distance of the store (km). */
export const DELIVERY_RADIUS_KM = Math.max(1, Number(process.env.DELIVERY_RADIUS_KM) || 12);

/**
 * Sample stores (made-up names) are added outside production, or when SEED_DEMO=true. A database
 * that already has sample stores (such as the live site) keeps getting the current list; see sync.js.
 */
export const seedDemo = process.env.SEED_DEMO ? process.env.SEED_DEMO === 'true' : !isProd;

/** Public address of the site, used in password reset links. Falls back to the request's host. */
export const publicUrl = (req) => (process.env.PUBLIC_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');

/** Optional: when set, the support assistant uses Claude for answers (with guardrails). */
export const anthropicKey = () => process.env.ANTHROPIC_API_KEY || '';
