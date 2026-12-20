// Riders.
// 1. Rider accounts (role "rider"): go online/offline, see assigned orders, pick up, share GPS for
//    every order they are carrying, mark delivered, see cash to hand in and tips earned.
// 2. Secret rider link (no login): for a store's own rider. The long random token in the link is
//    the permission. Kept so stores without Mangao riders can still deliver.
import { Router } from 'express';
import Order from '../models/Order.js';
import Store from '../models/Store.js';
import { requireAuth } from '../middleware/auth.js';
import { limit } from '../middleware/rateLimit.js';
import { asyncHandler, bad, HttpError, str, FINAL } from '../utils/helpers.js';
import { validLatLng } from '../utils/geo.js';
import { changeStatus } from './orders.js';

const router = Router();

/** Only what a rider needs to deliver */
const riderView = (order) => {
  const o = order.toPublic();
  return {
    id: o.id, status: o.status, mode: o.mode, storeName: o.storeName, storeArea: o.storeArea, address: o.address, landmark: o.landmark,
    contact: { name: o.contact.name, phone: o.contact.phone }, items: o.items, total: o.total, payment: o.payment, tip: o.tip,
    notes: o.notes, riderNote: o.riderNote, storeLocation: o.storeLocation, destination: o.destination, rider: o.rider,
    createdAt: o.createdAt, assignedAt: order.rider?.assignedAt || null, cashCollected: order.cashCollected || 0,
    riderCashSettledAt: order.riderCashSettledAt || null,
  };
};

const readPoint = (body) => {
  const lat = Number(body.lat);
  const lng = Number(body.lng);
  if (!validLatLng(lat, lng)) bad('Invalid location.');
  return { lat, lng, accuracy: Math.max(0, Math.min(100000, Number(body.accuracy) || 0)) };
};

/* ---------------- rider accounts ---------------- */
const me = Router();
me.use(requireAuth('rider'));

// GET /api/rider/me  — my status, active deliveries, recent deliveries and money summary
me.get('/', asyncHandler(async (req, res) => {
  const uid = req.user._id;
  const [active, recent, money] = await Promise.all([
    Order.find({ 'rider.user': uid, status: { $nin: FINAL } }).sort({ createdAt: 1 }),
    Order.find({ 'rider.user': uid, status: { $in: FINAL } }).sort({ updatedAt: -1 }).limit(30),
    Order.aggregate([
      { $match: { 'rider.user': uid, status: 'delivered' } },
      {
        $group: {
          _id: null,
          delivered: { $sum: 1 },
          tips: { $sum: '$tip' },
          cashToHandIn: { $sum: { $cond: [{ $eq: ['$riderCashSettledAt', null] }, '$cashCollected', 0] } },
        },
      },
    ]),
  ]);
  // Start of today in Lahore (UTC+5, no daylight saving), whatever the server's time zone.
  const LHR = 5 * 3600 * 1000;
  const today = new Date(Math.floor((Date.now() + LHR) / 86400000) * 86400000 - LHR);
  // Pickup details for active jobs: the shop's address and phone.
  const shops = await Store.find({ _id: { $in: [...new Set(active.map((o) => o.store))] } }, { address: 1, phone: 1 });
  const withShop = (o) => {
    const s = shops.find((x) => x._id === o.store);
    return { ...riderView(o), storeAddress: s?.address || '', storePhone: s?.phone || '' };
  };
  res.json({
    rider: { name: req.user.name, phone: req.user.phone, online: Boolean(req.user.riderInfo?.online), vehicle: req.user.riderInfo?.vehicle || '' },
    active: active.map(withShop),
    recent: recent.map(riderView),
    summary: {
      delivered: money[0]?.delivered || 0,
      deliveredToday: recent.filter((o) => o.status === 'delivered' && o.updatedAt >= today).length,
      tips: money[0]?.tips || 0,
      cashToHandIn: money[0]?.cashToHandIn || 0,
    },
  });
}));

// PATCH /api/rider/me  { online?, vehicle? }
me.patch('/', asyncHandler(async (req, res) => {
  if (req.body.online !== undefined) req.user.riderInfo.online = Boolean(req.body.online);
  if (req.body.vehicle !== undefined) req.user.riderInfo.vehicle = str(req.body.vehicle, 40);
  req.user.riderInfo.lastSeenAt = new Date();
  await req.user.save();
  res.json({ online: req.user.riderInfo.online, vehicle: req.user.riderInfo.vehicle });
}));

// POST /api/rider/me/location { lat, lng, accuracy }  — updates every order I'm carrying
me.post('/location', limit('rider-gps', 40, 60, (req) => req.user._id), asyncHandler(async (req, res) => {
  const p = readPoint(req.body);
  const r = await Order.updateMany(
    { 'rider.user': req.user._id, status: 'on_the_way' },
    { $set: { 'rider.lat': p.lat, 'rider.lng': p.lng, 'rider.accuracy': p.accuracy, 'rider.at': new Date() } },
  );
  req.user.riderInfo.lastSeenAt = new Date();
  await req.user.save();
  res.json({ ok: true, orders: r.modifiedCount });
}));

// POST /api/rider/me/orders/:id/status { status: 'on_the_way' | 'delivered' }
me.post('/orders/:id/status', asyncHandler(async (req, res) => {
  const order = await Order.findOne({ _id: str(req.params.id, 20), 'rider.user': req.user._id });
  if (!order) throw new HttpError(404, 'Order not found.');
  const next = String(req.body.status || '');
  if (!['on_the_way', 'delivered'].includes(next)) bad('Unknown step.');
  const saved = await changeStatus(req.user, order, next, next === 'on_the_way' ? 'Picked up by rider' : 'Delivered by rider');
  res.json({ order: riderView(saved) });
}));

router.use('/me', me);

/* ---------------- secret rider link (no login) ---------------- */
async function riderOrder(token) {
  const t = String(token || '');
  if (t.length < 20 || t.length > 64) throw new HttpError(404, 'This rider link is not valid.');
  const order = await Order.findOne({ 'rider.token': t });
  if (!order) throw new HttpError(404, 'This rider link is not valid.');
  return order;
}

router.get('/:token', asyncHandler(async (req, res) => {
  res.json({ order: riderView(await riderOrder(req.params.token)) });
}));

// POST /api/rider/:token/location { lat, lng, accuracy }
router.post('/:token/location', limit('rider-link-gps', 40, 60, (req) => req.params.token), asyncHandler(async (req, res) => {
  const order = await riderOrder(req.params.token);
  if (order.status !== 'on_the_way') bad('This order is no longer out for delivery, so location sharing has stopped.');
  const p = readPoint(req.body);
  await Order.updateOne({ _id: order._id }, { $set: { 'rider.lat': p.lat, 'rider.lng': p.lng, 'rider.accuracy': p.accuracy, 'rider.at': new Date() } });
  res.json({ ok: true });
}));

// POST /api/rider/:token/delivered
router.post('/:token/delivered', limit('rider-link-done', 10, 600, (req) => req.params.token), asyncHandler(async (req, res) => {
  const order = await riderOrder(req.params.token);
  if (order.status !== 'on_the_way') bad('This order is not out for delivery.');
  const set = { status: 'delivered', commission: Math.round((order.subtotal * (order.commissionPercent || 0)) / 100), cashCollected: order.payment === 'Cash' ? order.total : 0 };
  const saved = await Order.findOneAndUpdate(
    { _id: order._id, status: 'on_the_way' },
    { $set: set, $push: { events: { status: 'delivered', note: 'Marked delivered by rider', at: new Date() } } },
    { new: true },
  );
  if (!saved) bad('This order was just updated. Refresh the page.');
  res.json({ order: riderView(saved) });
}));

export default router;
