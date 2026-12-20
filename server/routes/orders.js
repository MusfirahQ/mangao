// Ordering: promo check, checkout, my orders, tracking, cancel, rate/review, and the steps that
// stores, riders and admins take (status changes, rider assignment, review replies).
import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import Order from '../models/Order.js';
import Product from '../models/Product.js';
import Store, { openState } from '../models/Store.js';
import Promo from '../models/Promo.js';
import User from '../models/User.js';
import { requireAuth } from '../middleware/auth.js';
import { limit } from '../middleware/rateLimit.js';
import { distanceKm, pinFrom } from '../utils/geo.js';
import { invalidate } from '../utils/cache.js';
import { DELIVERY_RADIUS_KM } from '../config.js';
import {
  asyncHandler, bad, HttpError, str, code, feeFor, validateContact, AREAS, TIPS, FLOW, FINAL,
} from '../utils/helpers.js';

const router = Router();
router.use(requireAuth());

/* ---------- who may see / change an order ---------- */
const isOwnerStore = (user, order) => user.role === 'partner' && user.store === order.store;
export const isAssignedRider = (user, order) => user.role === 'rider' && Boolean(order.rider?.user?.equals?.(user._id));
const isStaff = (user, order) => user.role === 'admin' || isOwnerStore(user, order);
const canSee = (user, order) => order.user.equals(user._id) || isStaff(user, order) || isAssignedRider(user, order);
const view = (user, order) => order.toPublic({ withRiderToken: isStaff(user, order) || isAssignedRider(user, order), staff: isStaff(user, order) });

async function findOrder(user, id) {
  const order = await Order.findById(str(id, 20));
  if (!order || !canSee(user, order)) throw new HttpError(404, 'Order not found.');
  return order;
}

/* ---------- promo codes ---------- */
/** Checks a promo code for this user and basket subtotal. Returns the promo or throws a 400 error. */
async function checkPromo(user, raw, subtotal = null) {
  const codeText = str(raw, 30).toUpperCase();
  if (!codeText) bad('Enter a promo code first.');
  const promo = await Promo.findOne({ _id: codeText, active: true });
  const now = new Date();
  if (!promo || (promo.startsAt && promo.startsAt > now)) bad(`“${codeText}” isn't a valid code.`);
  if (promo.expiresAt && promo.expiresAt < now) bad(`${codeText} has expired.`);
  if (promo.maxUses && promo.uses >= promo.maxUses) bad(`${codeText} has been fully used up.`);
  if (user.usedPromos.includes(codeText)) bad(`You've already used ${codeText} on an earlier order.`);
  if (promo.firstOrderOnly && (await Order.exists({ user: user._id, status: { $nin: ['cancelled', 'rejected'] } }))) {
    bad(`${codeText} is only for your first order.`);
  }
  if (subtotal !== null && promo.minOrder && subtotal < promo.minOrder) bad(`${codeText} needs a basket of at least Rs. ${promo.minOrder}.`);
  return promo;
}
const promoView = (p) => ({ code: p._id, type: p.type, amount: p.amount, maxDiscount: p.maxDiscount, minOrder: p.minOrder, description: p.description });

// POST /api/orders/promo  { code, subtotal? }
router.post('/promo', limit('promo', 20, 600, (req) => req.user._id), asyncHandler(async (req, res) => {
  const subtotal = Number.isFinite(Number(req.body.subtotal)) ? Number(req.body.subtotal) : null;
  const promo = await checkPromo(req.user, req.body.code, subtotal);
  res.json(promoView(promo));
}));

/* ---------- checkout ---------- */
/** Checks the chosen options of one basket line and returns { options, unit price }. */
function priceLine(product, choiceIds) {
  const chosen = new Set(choiceIds);
  const options = [];
  let extra = 0;
  for (const g of product.optionGroups) {
    const picked = g.choices.filter((c) => chosen.has(c._id.toString()));
    picked.forEach((c) => chosen.delete(c._id.toString()));
    if (picked.length < g.min) bad(`Choose ${g.min === 1 ? 'an option' : `${g.min} options`} for “${g.name}” on ${product.name}.`);
    if (picked.length > g.max) bad(`Choose at most ${g.max} for “${g.name}” on ${product.name}.`);
    picked.forEach((c) => { options.push({ group: g.name, name: c.name, price: c.price }); extra += c.price; });
  }
  if (chosen.size) bad(`Some options for ${product.name} have changed. Please add it to your basket again.`);
  return { options, unit: product.price + extra };
}

// POST /api/orders  — checkout. All prices, fees and discounts are worked out here on the server.
router.post('/', limit('checkout', 10, 600, (req) => req.user._id), asyncHandler(async (req, res) => {
  const user = req.user;
  const body = req.body;
  if (!['customer', 'admin'].includes(user.role)) bad('Store and rider accounts cannot place orders. Use a customer account.');
  const mode = body.mode === 'pickup' ? 'pickup' : 'delivery';
  const rawLines = Array.isArray(body.items) ? body.items.slice(0, 60) : [];
  if (!rawLines.length) bad('Your basket is empty.');

  // 1. load products and stores
  const lines = rawLines.map((l) => {
    const qty = Number(l?.qty);
    if (!Number.isInteger(qty) || qty < 1 || qty > 99) bad('Each quantity must be between 1 and 99.');
    const options = (Array.isArray(l.options) ? l.options : []).slice(0, 40).map((x) => str(x, 24)).filter((x) => /^[a-f0-9]{24}$/.test(x));
    return { productId: str(l.productId, 80), qty, options };
  });
  const ids = [...new Set(lines.map((l) => l.productId))];
  const products = await Product.find({ _id: { $in: ids } });
  if (products.length !== ids.length) bad('Some items in your basket are no longer on the menu. Please remove them.');
  const productById = new Map(products.map((p) => [p._id, p]));
  const stores = await Store.find({ _id: { $in: [...new Set(products.map((p) => p.store))] } });
  const storeById = new Map(stores.map((s) => [s._id, s]));
  for (const p of products) {
    const s = storeById.get(p.store);
    if (!p.available) bad(`${p.name} is sold out. Please remove it from your basket.`);
    if (!s || s.status !== 'active') bad(`${s ? s.name : 'A store'} is not taking orders right now.`);
    const st = openState(s);
    if (!st.open) bad(`${s.name} is closed right now (${st.text.toLowerCase()}).`);
  }

  // 2. price every line (same product + same options = one line)
  const merged = new Map();
  for (const l of lines) {
    const p = productById.get(l.productId);
    const { options, unit } = priceLine(p, l.options);
    const key = `${p._id}|${options.map((o) => `${o.group}:${o.name}`).join(',')}`;
    const prev = merged.get(key);
    if (prev) prev.qty = Math.min(99, prev.qty + l.qty);
    else merged.set(key, { store: p.store, product: p._id, name: p.name, price: unit, qty: l.qty, options });
  }

  // 3. contact and delivery location
  const contact = validateContact(body.contact || {});
  let address = '';
  let destination;
  let landmark = '';
  let area = '';
  if (mode === 'delivery') {
    const line = str(body.address, 200);
    area = str(body.area, 40);
    landmark = str(body.landmark, 80);
    if (line.length < 8) bad('Enter your delivery address with house number and street.');
    if (area && !AREAS.includes(area)) bad('Choose your area from the list.');
    destination = pinFrom(body.pin);
    if (!destination) bad('Drop a pin on the map at your delivery location (it must be in Lahore).');
    for (const s of stores) {
      if (!s.location?.lat) continue;
      const km = distanceKm(s.location, destination);
      if (km > DELIVERY_RADIUS_KM) bad(`${s.name} delivers up to ${DELIVERY_RADIUS_KM} km away and your pin is ${km.toFixed(1)} km away. Choose Pickup or a closer place.`);
    }
    address = [line, landmark && `near ${landmark.replace(/^near\s+/i, '')}`, area, 'Lahore'].filter(Boolean).join(', ');
  }
  const tip = mode === 'delivery' && TIPS.includes(Number(body.tip)) ? Number(body.tip) : 0;

  // 4. one order per store
  const groups = stores.map((s) => {
    const items = [...merged.values()].filter((i) => i.store === s._id).map(({ store, ...i }) => i);
    const subtotal = items.reduce((sum, i) => sum + i.price * i.qty, 0);
    return { store: s, items, subtotal, fee: mode === 'delivery' ? feeFor(s, subtotal) : 0 };
  });
  if (mode === 'delivery') {
    for (const g of groups) {
      if (g.subtotal < g.store.minOrder) bad(`Add Rs. ${g.store.minOrder - g.subtotal} more from ${g.store.name} to reach its delivery minimum, or choose Pickup.`);
    }
  }
  const basketSubtotal = groups.reduce((s, g) => s + g.subtotal, 0);
  const promo = body.promo ? await checkPromo(user, body.promo, basketSubtotal) : null;

  // 5. claim the promo atomically, so two checkouts at the same moment can't both use it
  if (promo) {
    const claimed = await User.updateOne({ _id: user._id, usedPromos: { $ne: promo._id } }, { $addToSet: { usedPromos: promo._id } });
    if (!claimed.modifiedCount) bad(`You've already used ${promo._id} on an earlier order.`);
    const counted = await Promo.updateOne(
      { _id: promo._id, $or: [{ maxUses: 0 }, { $expr: { $lt: ['$uses', '$maxUses'] } }] },
      { $inc: { uses: 1 } },
    );
    if (!counted.modifiedCount) {
      await User.updateOne({ _id: user._id }, { $pull: { usedPromos: promo._id } });
      bad(`${promo._id} has been fully used up.`);
    }
  }
  const releasePromo = async () => {
    if (!promo) return;
    await User.updateOne({ _id: user._id }, { $pull: { usedPromos: promo._id } });
    await Promo.updateOne({ _id: promo._id, uses: { $gt: 0 } }, { $inc: { uses: -1 } });
  };

  let discountLeft = promo ? promo.discountFor(basketSubtotal) : 0;
  const checkoutId = code('CK', 8);
  const created = [];
  try {
    for (const [i, g] of groups.entries()) {
      const discount = Math.min(discountLeft, g.subtotal);
      discountLeft -= discount;
      const orderTip = i === 0 ? tip : 0;
      const doc = {
        checkoutId, user: user._id, store: g.store._id, storeName: g.store.name, storeArea: g.store.area,
        storeEta: g.store.eta.max, storeLocation: g.store.location, mode, address, landmark,
        destination, destinationExact: Boolean(destination), contact, payment: 'Cash', when: 'As soon as possible',
        notes: str(body.notes, 200), riderNote: str(mode === 'delivery' ? body.riderNote : body.pickupNote, 80),
        items: g.items, subtotal: g.subtotal, deliveryFee: g.fee, discount, tip: orderTip,
        total: Math.max(0, g.subtotal - discount + g.fee + orderTip), promo: discount ? promo._id : null,
        commissionPercent: g.store.commissionPercent || 0, events: [{ status: 'placed' }],
      };
      for (let attempt = 0; ; attempt++) { // retry if the random order number is taken (very unlikely)
        try { created.push(await Order.create({ _id: code('MG'), ...doc })); break; } catch (err) { if (err.code !== 11000 || attempt >= 4) throw err; }
      }
    }
  } catch (err) {
    await Order.deleteMany({ _id: { $in: created.map((o) => o._id) } }).catch(() => {});
    await releasePromo().catch(() => {});
    throw err;
  }

  // 6. remember the address and phone for next time
  const fresh = await User.findById(user._id);
  if (mode === 'delivery' && body.saveAddress) {
    const line = str(body.address, 150);
    const same = fresh.addresses.find((a) => a.line === line);
    if (same) Object.assign(same, { lat: destination.lat, lng: destination.lng, landmark, area: area || same.area });
    else if (fresh.addresses.length < 10) {
      fresh.addresses.push({ label: 'Home', line, area: area || 'Defence Road', landmark, lat: destination.lat, lng: destination.lng, isDefault: fresh.addresses.length === 0 });
    }
  }
  if (!fresh.phone && contact.phone) fresh.phone = contact.phone;
  await fresh.save();

  res.status(201).json({ checkoutId, orders: created.map((o) => o.toPublic()) });
}));

/* ---------- my orders ---------- */
// GET /api/orders  — my orders (customers). Riders get the orders assigned to them.
router.get('/', asyncHandler(async (req, res) => {
  const q = req.user.role === 'rider' ? { 'rider.user': req.user._id } : { user: req.user._id };
  const orders = await Order.find(q).sort({ createdAt: -1 }).limit(100);
  res.json({ orders: orders.map((o) => view(req.user, o)) });
}));

// GET /api/orders/riders/available  — riders a store or admin can assign (online first)
router.get('/riders/available', requireAuth('partner', 'admin'), asyncHandler(async (_req, res) => {
  const riders = await User.find({ role: 'rider', disabled: { $ne: true } }, { name: 1, phone: 1, riderInfo: 1 }).sort({ 'riderInfo.online': -1, name: 1 }).limit(200);
  const busy = await Order.aggregate([
    { $match: { 'rider.user': { $in: riders.map((r) => r._id) }, status: { $nin: FINAL } } },
    { $group: { _id: '$rider.user', n: { $sum: 1 } } },
  ]);
  res.json({
    riders: riders.map((r) => ({
      id: r._id.toString(), name: r.name, phone: r.phone, online: Boolean(r.riderInfo?.online), vehicle: r.riderInfo?.vehicle || '',
      activeOrders: busy.find((b) => b._id.equals(r._id))?.n || 0,
    })),
  });
}));

// GET /api/orders/:id
router.get('/:id', asyncHandler(async (req, res) => {
  res.json({ order: view(req.user, await findOrder(req.user, req.params.id)) });
}));

// POST /api/orders/:id/cancel  — customer cancels before the store accepts
router.post('/:id/cancel', asyncHandler(async (req, res) => {
  const order = await findOrder(req.user, req.params.id);
  if (!order.user.equals(req.user._id)) throw new HttpError(403, 'Only the customer can cancel this order.');
  const updated = await Order.findOneAndUpdate(
    { _id: order._id, status: 'placed' },
    { $set: { status: 'cancelled' }, $push: { events: { status: 'cancelled', note: 'Cancelled by customer', at: new Date() } } },
    { new: true },
  );
  if (!updated) bad('This order has already been accepted and can no longer be cancelled. Contact support for help.');
  await givePromoBack(updated);
  res.json({ order: updated.toPublic() });
}));

/** Gives a promo code back when the only order that used it is cancelled or declined. */
async function givePromoBack(order) {
  if (!order.promo) return;
  if (await Order.exists({ user: order.user, promo: order.promo, status: { $nin: ['cancelled', 'rejected'] } })) return;
  await User.updateOne({ _id: order.user }, { $pull: { usedPromos: order.promo } });
  await Promo.updateOne({ _id: order.promo, uses: { $gt: 0 } }, { $inc: { uses: -1 } });
}

// POST /api/orders/:id/rate  { stars, review? }  — stars once per order; the written review can be edited
router.post('/:id/rate', asyncHandler(async (req, res) => {
  const order = await findOrder(req.user, req.params.id);
  if (!order.user.equals(req.user._id)) throw new HttpError(403, 'Only the customer can rate this order.');
  if (!['delivered', 'collected'].includes(order.status)) bad('You can rate an order after it is completed.');
  const review = str(req.body.review, 500);
  let saved;
  if (order.rating) {
    if (req.body.review === undefined) bad('You have already rated this order.');
    saved = await Order.findByIdAndUpdate(order._id, { $set: { review } }, { new: true });
  } else {
    const stars = Number(req.body.stars);
    if (!Number.isInteger(stars) || stars < 1 || stars > 5) bad('Choose 1 to 5 stars.');
    saved = await Order.findOneAndUpdate({ _id: order._id, rating: null }, { $set: { rating: stars, review } }, { new: true });
    if (!saved) bad('You have already rated this order.');
    const store = await Store.findById(order.store);
    if (store) {
      store.rating = Math.round(((store.rating * store.ratings + stars) / (store.ratings + 1)) * 10) / 10;
      store.ratings += 1;
      await store.save();
    }
  }
  invalidate('catalog'); invalidate(`reviews:${order.store}`);
  res.json({ order: saved.toPublic() });
}));

// POST /api/orders/:id/reply  { reply }  — the store answers a review publicly
router.post('/:id/reply', requireAuth('partner', 'admin'), asyncHandler(async (req, res) => {
  const order = await findOrder(req.user, req.params.id);
  if (!isStaff(req.user, order)) throw new HttpError(403, 'You do not manage this order.');
  if (!order.review) bad('There is no written review to reply to.');
  order.reviewReply = str(req.body.reply, 300);
  await order.save();
  invalidate(`reviews:${order.store}`);
  res.json({ order: view(req.user, order) });
}));

/* ---------- store / admin / rider actions ---------- */
/**
 * Moves an order to `next` if this user may. Shared with the rider routes.
 * Uses the current status as a condition, so two people pressing buttons at once can't both win.
 */
export async function changeStatus(user, order, next, note = '') {
  const flow = FLOW[order.mode];
  const idx = flow.indexOf(order.status);
  const staff = isStaff(user, order);
  const rider = isAssignedRider(user, order);
  const stepOk = idx >= 0 && flow[idx + 1] === next;
  const allowed = (staff && stepOk)
    || (rider && order.mode === 'delivery' && ((next === 'on_the_way' && ['accepted', 'preparing'].includes(order.status)) || (next === 'delivered' && order.status === 'on_the_way')))
    || (staff && next === 'rejected' && order.status === 'placed')
    || (next === 'cancelled' && user.role === 'admin' && !FINAL.includes(order.status));
  if (!allowed) bad(`An order that is “${order.status}” can't be moved to “${next}”.`);

  const set = { status: next };
  if (next === 'on_the_way' && !order.rider?.token) set['rider.token'] = randomBytes(18).toString('base64url');
  if (['delivered', 'collected'].includes(next)) {
    set.commission = Math.round((order.subtotal * (order.commissionPercent || 0)) / 100);
    set.cashCollected = order.payment === 'Cash' ? order.total : 0;
  }
  const saved = await Order.findOneAndUpdate(
    { _id: order._id, status: order.status },
    { $set: set, $push: { events: { status: next, note: str(note, 140), at: new Date() } } },
    { new: true },
  );
  if (!saved) bad('This order was just updated by someone else. Refresh and try again.');
  if (['cancelled', 'rejected'].includes(next)) await givePromoBack(saved);
  return saved;
}

// POST /api/orders/:id/status  { status, note }  — store, admin (or the assigned rider) moves the order on
router.post('/:id/status', requireAuth('partner', 'admin', 'rider'), asyncHandler(async (req, res) => {
  const order = await findOrder(req.user, req.params.id);
  if (!isStaff(req.user, order) && !isAssignedRider(req.user, order)) throw new HttpError(403, 'You do not manage this order.');
  const saved = await changeStatus(req.user, order, String(req.body.status || ''), req.body.note);
  res.json({ order: view(req.user, saved) });
}));

// POST /api/orders/:id/assign  { riderId | null }  — store or admin gives the delivery to a rider
router.post('/:id/assign', requireAuth('partner', 'admin'), asyncHandler(async (req, res) => {
  const order = await findOrder(req.user, req.params.id);
  if (!isStaff(req.user, order)) throw new HttpError(403, 'You do not manage this order.');
  if (order.mode !== 'delivery') bad('Pickup orders do not need a rider.');
  if (!['accepted', 'preparing', 'on_the_way'].includes(order.status)) bad('Accept the order before assigning a rider.');
  const riderId = req.body.riderId ? str(req.body.riderId, 24) : null;
  const set = {};
  let note;
  if (!riderId) {
    Object.assign(set, { 'rider.user': null, 'rider.name': '', 'rider.phone': '', 'rider.assignedAt': null });
    note = 'Rider unassigned';
  } else {
    if (!mongoose.isValidObjectId(riderId)) bad('Choose a rider from the list.');
    const rider = await User.findOne({ _id: riderId, role: 'rider', disabled: { $ne: true } });
    if (!rider) bad('That rider was not found.');
    Object.assign(set, { 'rider.user': rider._id, 'rider.name': rider.name, 'rider.phone': rider.phone || '', 'rider.assignedAt': new Date() });
    if (!order.rider?.token) set['rider.token'] = randomBytes(18).toString('base64url');
    note = `Rider: ${rider.name}`;
  }
  const saved = await Order.findByIdAndUpdate(order._id, { $set: set, $push: { events: { status: order.status, note, at: new Date() } } }, { new: true });
  res.json({ order: view(req.user, saved) });
}));

export default router;
