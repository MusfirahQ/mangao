// Store owners: apply to sell, manage their store (hours, photos, location, delivery settings),
// their menu (items, photos, options/add-ons, sold-out switches) and see sales stats.
// Every route below /apply only touches the owner's own store (req.user.store).
import { Router } from 'express';
import { randomBytes, randomInt } from 'node:crypto';
import Store, { cleanHours } from '../models/Store.js';
import Product, { cleanOptionGroups } from '../models/Product.js';
import Order from '../models/Order.js';
import { requireAuth } from '../middleware/auth.js';
import { coordsFor, pinFrom } from '../utils/geo.js';
import { invalidate } from '../utils/cache.js';
import { checkImageRef } from './images.js';
import { asyncHandler, bad, HttpError, str, normPhone, PHONE_RE, AREAS, FINAL } from '../utils/helpers.js';

const router = Router();
const CATEGORIES = ['food', 'groceries', 'essentials'];
const HEX = /^#[0-9a-fA-F]{6}$/;
const changed = () => invalidate('catalog');

// POST /api/partner/apply  — a customer applies to sell on Mangao (admin approves later)
router.post('/apply', requireAuth(), asyncHandler(async (req, res) => {
  const user = req.user;
  if (user.role !== 'customer') bad('This account is already linked to a store, or is a rider or admin account.');
  const name = str(req.body.name, 60);
  const type = req.body.type === 'shop' ? 'shop' : 'restaurant';
  const kind = str(req.body.kind, 40);
  const area = str(req.body.area, 40);
  const address = str(req.body.address, 200);
  const phone = normPhone(req.body.phone);
  if (name.length < 2) bad('Enter your restaurant or shop name.');
  if (kind.length < 2) bad('Enter what you sell, e.g. Burgers or Supermarket.');
  if (!AREAS.includes(area)) bad('Choose your area.');
  if (address.length < 8) bad('Enter the full address of your restaurant or shop.');
  if (!PHONE_RE.test(phone)) bad('Enter a contact number like 0300 1234567.');
  const pin = pinFrom(req.body.pin);
  const [lat, lng] = pin ? [pin.lat, pin.lng] : coordsFor(area);
  let id = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'store';
  if (await Store.exists({ _id: id })) id = `${id}-${randomBytes(2).toString('hex')}`;
  const colors = ['#C8102E', '#0B7A3E', '#004E9F', '#6B2D1F', '#7A1F1F', '#1F1F1F', '#D4145A'];
  const store = await Store.create({
    _id: id, name, type, kind, tags: [kind], area, address, phone, status: 'pending', isDemo: false,
    color: colors[randomInt(colors.length)], cover: type === 'shop' ? 'supermarket' : 'burger', location: { lat, lng },
  });
  user.role = 'partner';
  user.store = store._id;
  await user.save();
  res.status(201).json({ user: user.toPublic(store) });
}));

router.use(requireAuth('partner'));

async function myStore(req) {
  const store = await Store.findById(req.user.store);
  if (!store) throw new HttpError(404, 'Your store was not found.');
  return store;
}
async function myProduct(req) {
  const product = await Product.findOne({ _id: str(req.params.id, 80), store: req.user.store });
  if (!product) throw new HttpError(404, 'Item not found.');
  return product;
}

// GET /api/partner/store  — my store, menu and recent orders
router.get('/store', asyncHandler(async (req, res) => {
  const store = await myStore(req);
  const [products, orders] = await Promise.all([
    Product.find({ store: store._id }).sort({ sort: 1 }),
    Order.find({ store: store._id }).sort({ createdAt: -1 }).limit(200),
  ]);
  res.json({
    store: store.toPublic({ owner: true }),
    products: products.map((p) => p.toPublic()),
    orders: orders.map((o) => o.toPublic({ withRiderToken: true, staff: true })),
  });
}));

// PATCH /api/partner/store  — any of: isOpen, etaMin, etaMax, deliveryFee, minOrder, freeDeliveryOver,
// hours, phone, address, kind, tags, color, cover, logo, pin
router.patch('/store', asyncHandler(async (req, res) => {
  const store = await myStore(req);
  const b = req.body;
  const clamp = (v, lo, hi, d) => (v === undefined || v === '' ? d : Math.round(Math.max(lo, Math.min(hi, Number.isFinite(Number(v)) ? Number(v) : d))));
  if (b.isOpen !== undefined) store.isOpen = Boolean(b.isOpen);
  store.eta.min = clamp(b.etaMin, 5, 180, store.eta.min);
  store.eta.max = clamp(b.etaMax, store.eta.min, 240, Math.max(store.eta.max, store.eta.min));
  store.deliveryFee = clamp(b.deliveryFee, 0, 1000, store.deliveryFee);
  store.minOrder = clamp(b.minOrder, 0, 10000, store.minOrder);
  store.freeDeliveryOver = clamp(b.freeDeliveryOver, 0, 50000, store.freeDeliveryOver);
  if (b.hours !== undefined) store.hours = cleanHours(b.hours, bad);
  if (b.phone !== undefined) {
    const phone = normPhone(b.phone);
    if (phone && !PHONE_RE.test(phone)) bad('Enter a contact number like 0300 1234567.');
    store.phone = phone;
  }
  if (b.address !== undefined) {
    const address = str(b.address, 200);
    if (address.length < 8) bad('Enter the full address of your restaurant or shop.');
    store.address = address;
  }
  if (b.kind !== undefined) { const kind = str(b.kind, 40); if (kind.length < 2) bad('Enter what you sell.'); store.kind = kind; }
  if (b.tags !== undefined) store.tags = (Array.isArray(b.tags) ? b.tags : []).map((t) => str(t, 24)).filter(Boolean).slice(0, 5);
  if (b.color !== undefined) { if (!HEX.test(b.color)) bad('Choose a colour.'); store.color = b.color; }
  if (b.cover !== undefined) store.cover = (await checkImageRef(b.cover, req.user)) || store.cover;
  if (b.logo !== undefined) {
    const logo = b.logo ? await checkImageRef(b.logo, req.user) : '';
    if (logo && !logo.startsWith('img:')) bad('Upload a logo photo.');
    store.logo = logo;
  }
  if (b.pin !== undefined) {
    const pin = pinFrom(b.pin);
    if (!pin) bad('Drop the pin on your shop’s location in Lahore.');
    store.location = pin;
  }
  await store.save();
  changed();
  res.json({ store: store.toPublic({ owner: true }) });
}));

/** Reads item fields shared by create and edit. `partial` = only validate what was sent. */
async function itemFields(req, partial) {
  const b = req.body;
  const out = {};
  if (!partial || b.name !== undefined) { out.name = str(b.name, 80); if (out.name.length < 2) bad('Enter the item name.'); }
  if (!partial || b.price !== undefined) {
    out.price = Number(b.price);
    if (!Number.isInteger(out.price) || out.price < 1 || out.price > 100000) bad('Enter a price in rupees (whole number).');
  }
  if (!partial || b.category !== undefined) out.category = CATEGORIES.includes(b.category) ? b.category : 'food';
  if (!partial || b.section !== undefined) out.section = str(b.section, 40) || 'Menu';
  if (!partial || b.description !== undefined) out.description = str(b.description, 200);
  if (b.image !== undefined) out.image = await checkImageRef(b.image, req.user);
  if (b.available !== undefined) out.available = Boolean(b.available);
  if (b.featured !== undefined) out.featured = Boolean(b.featured);
  if (b.isNew !== undefined) out.isNew = Boolean(b.isNew);
  const groups = cleanOptionGroups(b.optionGroups, bad);
  if (groups !== undefined) out.optionGroups = groups;
  return out;
}

// POST /api/partner/products  — add a menu item
router.post('/products', asyncHandler(async (req, res) => {
  const store = await myStore(req);
  const f = await itemFields(req, false);
  const count = await Product.countDocuments({ store: store._id });
  if (count >= 300) bad('A store can have up to 300 items.');
  const product = await Product.create({
    _id: `${store._id}-${randomBytes(3).toString('hex')}`, store: store._id, sort: 10000 + count,
    ...f, image: f.image || (f.category === 'food' ? 'burger' : f.category === 'groceries' ? 'vegetables' : 'soap'),
  });
  changed();
  res.status(201).json({ product: product.toPublic() });
}));

// PATCH /api/partner/products/:id  — edit any field (name, price, photo, options, availability…)
router.patch('/products/:id', asyncHandler(async (req, res) => {
  const product = await myProduct(req);
  Object.assign(product, await itemFields(req, true));
  await product.save();
  changed();
  res.json({ product: product.toPublic() });
}));

// POST /api/partner/products/availability { ids: [...], available }  — e.g. mark a whole section sold out
router.post('/products/availability', asyncHandler(async (req, res) => {
  const ids = (Array.isArray(req.body.ids) ? req.body.ids : []).slice(0, 300).map((x) => str(x, 80));
  if (!ids.length) bad('Choose at least one item.');
  const r = await Product.updateMany({ _id: { $in: ids }, store: req.user.store }, { $set: { available: Boolean(req.body.available) } });
  changed();
  res.json({ updated: r.modifiedCount });
}));

// POST /api/partner/products/reorder { ids: [...] }  — menu order as shown to customers
router.post('/products/reorder', asyncHandler(async (req, res) => {
  const ids = (Array.isArray(req.body.ids) ? req.body.ids : []).slice(0, 300).map((x) => str(x, 80));
  await Product.bulkWrite(ids.map((id, i) => ({ updateOne: { filter: { _id: id, store: req.user.store }, update: { $set: { sort: i } } } })));
  changed();
  res.json({ ok: true });
}));

router.delete('/products/:id', asyncHandler(async (req, res) => {
  await Product.deleteOne({ _id: str(req.params.id, 80), store: req.user.store });
  changed();
  res.json({ ok: true });
}));

// GET /api/partner/stats?days=7  — sales per day, best sellers, ratings
router.get('/stats', asyncHandler(async (req, res) => {
  const days = Math.max(1, Math.min(90, Number(req.query.days) || 7));
  const since = new Date(Date.now() - days * 86400000);
  const done = { store: req.user.store, status: { $in: ['delivered', 'collected'] }, createdAt: { $gte: since } };
  const [perDay, top, totals, ratings, open] = await Promise.all([
    Order.aggregate([
      { $match: done },
      { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$createdAt', timezone: '+05:00' } }, orders: { $sum: 1 }, sales: { $sum: '$subtotal' } } },
      { $sort: { _id: 1 } },
    ]),
    Order.aggregate([
      { $match: done }, { $unwind: '$items' },
      { $group: { _id: '$items.name', qty: { $sum: '$items.qty' }, sales: { $sum: { $multiply: ['$items.qty', '$items.price'] } } } },
      { $sort: { qty: -1 } }, { $limit: 10 },
    ]),
    Order.aggregate([
      { $match: done },
      { $group: { _id: null, orders: { $sum: 1 }, sales: { $sum: '$subtotal' }, commission: { $sum: '$commission' }, unsettled: { $sum: { $cond: [{ $eq: ['$storeSettledAt', null] }, { $subtract: ['$subtotal', '$commission'] }, 0] } } } },
    ]),
    Order.aggregate([
      { $match: { store: req.user.store, rating: { $ne: null }, createdAt: { $gte: since } } },
      { $group: { _id: null, avg: { $avg: '$rating' }, n: { $sum: 1 } } },
    ]),
    Order.countDocuments({ store: req.user.store, status: { $nin: FINAL } }),
  ]);
  const t = totals[0] || {};
  res.json({
    days,
    perDay: perDay.map((d) => ({ date: d._id, orders: d.orders, sales: d.sales })),
    topItems: top.map((x) => ({ name: x._id, qty: x.qty, sales: x.sales })),
    totals: { orders: t.orders || 0, sales: t.sales || 0, commission: t.commission || 0, payoutDue: t.unsettled || 0, activeOrders: open },
    rating: { average: ratings[0] ? Math.round(ratings[0].avg * 10) / 10 : null, count: ratings[0]?.n || 0 },
  });
}));

export default router;
