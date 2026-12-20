import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { createHash } from 'node:crypto';
import User from '../models/User.js';
import Store from '../models/Store.js';
import { ResetToken, ResetRequest } from '../models/PasswordReset.js';
import { setSession, clearSession } from '../middleware/auth.js';
import { hit, limit } from '../middleware/rateLimit.js';
import { asyncHandler, bad, HttpError, EMAIL_RE, PHONE_RE, normPhone, str, validateContact } from '../utils/helpers.js';

const router = Router();
// Compared against when the email is unknown, so a wrong email takes as long as a wrong password.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-password', 10);
const MIN_PASSWORD = 8;

async function publicUser(user) {
  const store = user.store ? await Store.findById(user.store) : null;
  return user.toPublic(store);
}
const hashToken = (t) => createHash('sha256').update(String(t)).digest('hex');
function checkPassword(pw) {
  if (pw.length < MIN_PASSWORD) bad(`Password must be at least ${MIN_PASSWORD} characters.`);
  if (pw.length > 200) bad('Password is too long.');
}

// POST /api/auth/register  — create a customer account and log in
router.post('/register', limit('register', 5, 3600), asyncHandler(async (req, res) => {
  const contact = validateContact(req.body, { requireContact: false });
  const email = str(req.body.email, 120).toLowerCase();
  if (!EMAIL_RE.test(email)) bad('Enter a valid email like name@example.com.');
  const password = String(req.body.password || '');
  checkPassword(password);
  if (await User.exists({ email })) throw new HttpError(409, 'An account with this email already exists. Try logging in.');
  const user = await User.create({ name: contact.name, email, phone: contact.phone, passwordHash: await bcrypt.hash(password, 10) });
  setSession(res, user);
  res.status(201).json({ user: await publicUser(user) });
}));

// POST /api/auth/login  — 20 tries per IP and 8 per email every 15 minutes
router.post('/login', limit('login-ip', 20, 900), asyncHandler(async (req, res) => {
  const email = str(req.body.email, 120).toLowerCase();
  if (await hit('login-email', email || '-', 8, 900)) {
    throw new HttpError(429, 'Too many login attempts for this account. Wait 15 minutes, or use "Forgot password?".');
  }
  const user = await User.findOne({ email });
  const ok = await bcrypt.compare(String(req.body.password || '').slice(0, 200), user?.passwordHash || DUMMY_HASH);
  if (!user || !ok) throw new HttpError(401, 'Email or password is incorrect.');
  if (user.disabled) throw new HttpError(403, 'This account has been disabled. Contact Mangao support.');
  setSession(res, user);
  res.json({ user: await publicUser(user) });
}));

// POST /api/auth/logout
router.post('/logout', (_req, res) => {
  clearSession(res);
  res.json({ ok: true });
});

// GET /api/auth/me  — who is logged in (null if nobody)
router.get('/me', asyncHandler(async (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ user: req.user ? await publicUser(req.user) : null });
}));

// POST /api/auth/forgot { email, phone, note }  — asks the team for a reset link.
// The answer is the same whether or not the email exists, so it can't be used to find accounts.
router.post('/forgot', limit('forgot', 5, 3600), asyncHandler(async (req, res) => {
  const email = str(req.body.email, 120).toLowerCase();
  if (!EMAIL_RE.test(email)) bad('Enter the email you signed up with.');
  const phone = normPhone(req.body.phone);
  if (phone && !PHONE_RE.test(phone)) bad('Enter a mobile number like 0300 1234567, or leave it empty.');
  const open = await ResetRequest.exists({ email, status: 'open' });
  if (!open) await ResetRequest.create({ email, phone, note: str(req.body.note, 300) });
  res.json({ ok: true });
}));

async function validToken(raw) {
  const token = await ResetToken.findById(hashToken(raw));
  if (!token || token.usedAt || token.expiresAt < new Date()) throw new HttpError(400, 'This reset link has expired or was already used. Ask Mangao support for a new one.');
  const user = await User.findById(token.user);
  if (!user || user.disabled) throw new HttpError(400, 'This reset link is no longer valid.');
  return { token, user };
}

// GET /api/auth/reset/:token  — check a link before showing the form
router.get('/reset/:token', limit('reset-check', 30, 900), asyncHandler(async (req, res) => {
  const { user } = await validToken(str(req.params.token, 100));
  const [name, domain] = user.email.split('@');
  res.json({ valid: true, email: `${name.slice(0, 1)}***@${domain}` });
}));

// POST /api/auth/reset { token, password }  — set a new password; logs out every other device
router.post('/reset', limit('reset', 10, 900), asyncHandler(async (req, res) => {
  const password = String(req.body.password || '');
  checkPassword(password);
  const { token, user } = await validToken(str(req.body.token, 100));
  const claimed = await ResetToken.updateOne({ _id: token._id, usedAt: null }, { $set: { usedAt: new Date() } });
  if (!claimed.modifiedCount) throw new HttpError(400, 'This reset link was already used.');
  user.passwordHash = await bcrypt.hash(password, 10);
  user.tokenVersion = (user.tokenVersion || 0) + 1;
  await user.save();
  await ResetRequest.updateMany({ email: user.email, status: 'open' }, { $set: { status: 'done' } });
  setSession(res, user);
  res.json({ user: await publicUser(user) });
}));

export default router;
