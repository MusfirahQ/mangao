// The logged-in user's own data: profile, password, addresses (with map pin), favourites, export, delete.
import { Router } from 'express';
import bcrypt from 'bcryptjs';
import User from '../models/User.js';
import Store from '../models/Store.js';
import Product from '../models/Product.js';
import Order from '../models/Order.js';
import Ticket from '../models/Ticket.js';
import Message from '../models/Message.js';
import { requireAuth, clearSession, setSession } from '../middleware/auth.js';
import { limit } from '../middleware/rateLimit.js';
import { pinFrom } from '../utils/geo.js';
import { asyncHandler, bad, HttpError, str, validateContact, AREAS, FINAL } from '../utils/helpers.js';

const router = Router();
router.use(requireAuth());
const byUser = (req) => req.user._id.toString();

const addressView = (a) => ({
  id: a._id.toString(), label: a.label, line: a.line, area: a.area, landmark: a.landmark || '',
  lat: a.lat ?? null, lng: a.lng ?? null, isDefault: a.isDefault,
});

// PATCH /api/me  — update name and phone
router.patch('/', asyncHandler(async (req, res) => {
  const c = validateContact({ name: req.body.name, phone: req.body.phone, email: req.user.email }, { requireContact: false });
  req.user.name = c.name;
  req.user.phone = c.phone;
  await req.user.save();
  const store = req.user.store ? await Store.findById(req.user.store) : null;
  res.json({ user: req.user.toPublic(store) });
}));

// POST /api/me/password  — also logs out every other device
router.post('/password', limit('password', 10, 900, byUser), asyncHandler(async (req, res) => {
  if (!(await bcrypt.compare(String(req.body.current || '').slice(0, 200), req.user.passwordHash))) bad('Your current password is incorrect.');
  const next = String(req.body.next || '');
  if (next.length < 8) bad('New password must be at least 8 characters.');
  if (next.length > 200) bad('Password is too long.');
  req.user.passwordHash = await bcrypt.hash(next, 10);
  req.user.tokenVersion = (req.user.tokenVersion || 0) + 1;
  await req.user.save();
  setSession(res, req.user); // keep this device logged in
  res.json({ ok: true });
}));

// GET /api/me/export  — download everything stored about me
router.get('/export', limit('export', 10, 3600, byUser), asyncHandler(async (req, res) => {
  const u = req.user;
  res.set('Cache-Control', 'no-store');
  res.json({
    profile: { name: u.name, email: u.email, phone: u.phone, role: u.role, createdAt: u.createdAt },
    addresses: u.addresses.map(addressView),
    favourites: u.favourites,
    orders: (await Order.find({ user: u._id }).sort({ createdAt: -1 })).map((o) => o.toPublic()),
    tickets: await Ticket.find({ user: u._id }).lean(),
    messages: await Message.find({ user: u._id }).sort({ createdAt: 1 }).lean(),
  });
}));

// DELETE /api/me  — delete my account (password required).
// Personal details are removed from past orders; the orders stay (without them) for the stores' records.
router.delete('/', limit('delete-account', 5, 900, byUser), asyncHandler(async (req, res) => {
  const user = req.user;
  if (user.role !== 'customer') bad('Store owner, rider and admin accounts must be closed by the Mangao team. Contact support.');
  if (!(await bcrypt.compare(String(req.body.password || '').slice(0, 200), user.passwordHash))) bad('Password is incorrect.');
  if (await Order.exists({ user: user._id, status: { $nin: FINAL } })) bad('You have an order in progress. You can delete your account once it is finished.');
  await Order.updateMany({ user: user._id }, {
    $set: {
      contact: { name: 'Deleted customer', phone: '', email: '' }, address: '', landmark: '', notes: '', riderNote: '',
      destination: null, destinationExact: false, review: '',
    },
  });
  await Promise.all([Ticket.deleteMany({ user: user._id }), Message.deleteMany({ user: user._id })]);
  await User.deleteOne({ _id: user._id });
  clearSession(res);
  res.json({ ok: true });
}));

/* ---------- addresses (stored inside the user document) ---------- */
router.get('/addresses', (req, res) => res.json({ addresses: req.user.addresses.map(addressView) }));

// POST /api/me/addresses { label, line, area?, landmark?, pin:{lat,lng} }
router.post('/addresses', asyncHandler(async (req, res) => {
  const line = str(req.body.line, 150);
  const area = str(req.body.area, 40);
  const landmark = str(req.body.landmark, 80);
  const label = ['Home', 'Work', 'University', 'Other'].includes(req.body.label) ? req.body.label : 'Other';
  if (line.length < 6) bad('Enter a street address with house number and street.');
  if (area && !AREAS.includes(area)) bad('Choose an area from the list.');
  const pin = pinFrom(req.body.pin);
  if (!pin) bad('Drop the pin on your location in Lahore.');
  if (req.user.addresses.length >= 10) bad('You can save up to 10 addresses.');
  req.user.addresses.push({ label, line, area, landmark, lat: pin.lat, lng: pin.lng, isDefault: req.user.addresses.length === 0 });
  await req.user.save();
  res.status(201).json({ address: addressView(req.user.addresses[req.user.addresses.length - 1]) });
}));

router.post('/addresses/:id/default', asyncHandler(async (req, res) => {
  if (!req.user.addresses.id(str(req.params.id, 30))) throw new HttpError(404, 'Address not found.');
  req.user.addresses.forEach((a) => { a.isDefault = a._id.toString() === req.params.id; });
  await req.user.save();
  res.json({ ok: true });
}));

router.delete('/addresses/:id', asyncHandler(async (req, res) => {
  const a = req.user.addresses.id(str(req.params.id, 30));
  if (a) {
    const wasDefault = a.isDefault;
    a.deleteOne();
    if (wasDefault && req.user.addresses[0]) req.user.addresses[0].isDefault = true;
    await req.user.save();
  }
  res.json({ ok: true });
}));

/* ---------- favourites ---------- */
router.get('/favourites', (req, res) => res.json({ products: req.user.favourites.products, vendors: req.user.favourites.stores }));

// POST /api/me/favourites { kind: 'products' | 'vendors', id }  — toggles on/off
router.post('/favourites', asyncHandler(async (req, res) => {
  const isStore = req.body.kind === 'vendors';
  const id = str(req.body.id, 80);
  const exists = isStore ? await Store.exists({ _id: id }) : await Product.exists({ _id: id });
  if (!exists) bad('That item no longer exists.');
  const list = isStore ? req.user.favourites.stores : req.user.favourites.products;
  const on = !list.includes(id);
  if (on) {
    if (list.length >= 200) bad('You can save up to 200 favourites.');
    list.push(id);
  } else list.pull(id);
  await req.user.save();
  res.json({ on });
}));

export default router;
