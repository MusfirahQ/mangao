// Login sessions: a signed JWT stored in an HttpOnly cookie (JavaScript in the browser can't read it).
// The token carries the user's tokenVersion: changing or resetting a password bumps it, which logs
// out every other device.
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { HttpError } from '../utils/helpers.js';
import { isProd, jwtSecret as secret } from '../config.js';

const COOKIE = 'mg_session';
const MAX_AGE = 60 * 60 * 24 * 30; // 30 days

const cookieOptions = () => ({ httpOnly: true, sameSite: 'lax', secure: isProd, path: '/' });

export function setSession(res, user) {
  const token = jwt.sign({ uid: user._id.toString(), v: user.tokenVersion || 0 }, secret(), { expiresIn: MAX_AGE });
  res.cookie(COOKIE, token, { ...cookieOptions(), maxAge: MAX_AGE * 1000 });
}

export function clearSession(res) {
  res.clearCookie(COOKIE, cookieOptions());
}

/** Reads the cookie (if any) and puts the logged-in user on req.user. */
export async function loadUser(req, _res, next) {
  let key;
  try { key = secret(); } catch (err) { return next(err); } // production misconfigured: fail loudly
  try {
    const token = req.cookies?.[COOKIE];
    if (token) {
      const { uid, v = 0 } = jwt.verify(token, key);
      const user = await User.findById(uid);
      req.user = user && (user.tokenVersion || 0) === v && !user.disabled ? user : null;
    }
  } catch {
    req.user = null; // expired or invalid token: treat as logged out
  }
  next();
}

/** Route guard: requireAuth() for any logged-in user, requireAuth('admin') for specific roles. */
export const requireAuth = (...roles) => (req, _res, next) => {
  if (!req.user) return next(new HttpError(401, 'Please log in first.'));
  if (roles.length && !roles.includes(req.user.role)) return next(new HttpError(403, 'You do not have access to this.'));
  next();
};
