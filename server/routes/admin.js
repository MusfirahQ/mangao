// Admin panel: overview, stores (approve/suspend, owner, commission), users (disable, reset links),
// riders, promo codes, finance (store payouts and rider cash), audit log, reports and support chat.
// Every change is written to the audit log.
import { Router } from 'express';
import { createHash, randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import User from '../models/User.js';
import Store from '../models/Store.js';
import Order from '../models/Order.js';
import Ticket from '../models/Ticket.js';
import Message from '../models/Message.js';
import Promo from '../models/Promo.js';
import AuditLog, { audit } from '../models/AuditLog.js';
import { ResetToken, ResetRequest } from '../models/PasswordReset.js';
import { requireAuth } from '../middleware/auth.js';
import Setting from '../models/Setting.js';
import { aiConfig, clearSettingsCache, encryptKey, KEY_RE, MODEL, testKey, usedToday } from '../assistant.js';
import { invalidate } from '../utils/cache.js';
import { publicUrl } from '../config.js';
import { asyncHandler, bad, HttpError, str, FINAL } from '../utils/helpers.js';

const router = Router();
router.use(requireAuth('admin'));

const DONE = ['delivered', 'collected'];
const messageView = (m) => ({ id: m._id.toString(), from: m.from, body: m.body, createdAt: m.createdAt });
const userView = (u) => ({ id: u._id.toString(), name: u.name, email: u.email, phone: u.phone, role: u.role, storeId: u.store, disabled: Boolean(u.disabled), createdAt: u.createdAt });
const oid = (id) => { if (!mongoose.isValidObjectId(id)) throw new HttpError(404, 'Not found.'); return new mongoose.Types.ObjectId(String(id)); };

async function findUser(id) {
  const user = await User.findById(oid(id));
  if (!user) throw new HttpError(404, 'Account not found.');
  return user;
}

/** Creates a single-use 24-hour reset link. Only the hash is stored. */
async function resetLink(req, user) {
  const token = randomBytes(32).toString('base64url');
  const expiresAt = new Date(Date.now() + 24 * 3600 * 1000);
  await ResetToken.create({ _id: createHash('sha256').update(token).digest('hex'), user: user._id, expiresAt });
  return { url: `${publicUrl(req)}/reset/${token}`, expiresAt };
}

// GET /api/admin/overview
router.get('/overview', asyncHandler(async (_req, res) => {
  const [users, orders, stores, tickets, recentMessages, money, resetRequests, owners] = await Promise.all([
    User.find().sort({ createdAt: -1 }).limit(300),
    Order.find().sort({ createdAt: -1 }).limit(150),
    Store.find().sort({ name: 1 }),
    Ticket.find().sort({ createdAt: -1 }).limit(100).populate('user', 'name email'),
    Message.find().sort({ createdAt: -1 }).limit(500),
    Order.aggregate([{ $match: { status: { $in: DONE } } }, { $group: { _id: null, revenue: { $sum: '$total' }, commission: { $sum: '$commission' } } }]),
    ResetRequest.find().sort({ status: 1, createdAt: -1 }).limit(100),
    User.find({ role: 'partner' }, { email: 1, store: 1 }),
  ]);

  const convMap = new Map();
  for (const m of recentMessages) {
    const key = m.user.toString();
    if (!convMap.has(key)) convMap.set(key, { userId: key, count: 0, lastAt: m.createdAt, lastFrom: m.from });
    convMap.get(key).count += 1;
  }
  const convUsers = await User.find({ _id: { $in: [...convMap.keys()] } }, { name: 1, email: 1 });
  const conversations = convUsers.map((u) => ({ ...convMap.get(u._id.toString()), name: u.name, email: u.email }))
    .sort((a, b) => new Date(b.lastAt) - new Date(a.lastAt));
  const knownEmails = new Set((await User.find({ email: { $in: resetRequests.map((r) => r.email).filter(Boolean) } }, { email: 1 })).map((u) => u.email));

  const [userCount, orderCount, activeOrders, openTickets, pendingStores, openResetRequests, ridersOnline] = await Promise.all([
    User.countDocuments(), Order.countDocuments(), Order.countDocuments({ status: { $nin: FINAL } }),
    Ticket.countDocuments({ status: 'open' }), Store.countDocuments({ status: 'pending' }),
    ResetRequest.countDocuments({ status: 'open' }), User.countDocuments({ role: 'rider', 'riderInfo.online': true, disabled: { $ne: true } }),
  ]);

  res.json({
    stats: {
      users: userCount, orders: orderCount, activeOrders, openTickets, pendingStores, openResetRequests, ridersOnline,
      revenue: money[0]?.revenue || 0, commission: money[0]?.commission || 0,
    },
    orders: orders.map((o) => o.toPublic({ withRiderToken: true, staff: true })),
    stores: stores.map((s) => ({ ...s.toPublic({ owner: true }), status: s.status, ownerEmail: owners.find((o) => o.store === s._id)?.email || null }))
      .sort((a, b) => Number(b.status === 'pending') - Number(a.status === 'pending')),
    users: users.map(userView),
    tickets: tickets.map((t) => ({ id: t._id, order: t.order, type: t.type, description: t.description, status: t.status, reply: t.reply, createdAt: t.createdAt, userName: t.user?.name, userEmail: t.user?.email }))
      .sort((a, b) => Number(b.status === 'open') - Number(a.status === 'open')),
    conversations,
    resetRequests: resetRequests.map((r) => ({ id: r._id.toString(), email: r.email, phone: r.phone, note: r.note, status: r.status, createdAt: r.createdAt, userExists: knownEmails.has(r.email) })),
  });
}));

/* ---------- stores ---------- */
async function findStore(id) {
  const store = await Store.findById(str(id, 80));
  if (!store) throw new HttpError(404, 'Store not found.');
  return store;
}

// POST /api/admin/stores/:id { status }
router.post('/stores/:id', asyncHandler(async (req, res) => {
  if (!['active', 'pending', 'suspended'].includes(req.body.status)) bad('Unknown status.');
  const store = await findStore(req.params.id);
  const before = store.status;
  store.status = req.body.status;
  await store.save();
  invalidate('catalog');
  await audit(req, 'store.status', store._id, `${before} → ${store.status}`);
  res.json({ store: store.toPublic({ owner: true }) });
}));

// PATCH /api/admin/stores/:id { commissionPercent, featured }
router.patch('/stores/:id', asyncHandler(async (req, res) => {
  const store = await findStore(req.params.id);
  const changes = [];
  if (req.body.commissionPercent !== undefined) {
    const pct = Number(req.body.commissionPercent);
    if (!Number.isFinite(pct) || pct < 0 || pct > 50) bad('Commission must be between 0 and 50 percent.');
    changes.push(`commission ${store.commissionPercent}% → ${pct}%`);
    store.commissionPercent = Math.round(pct * 10) / 10;
  }
  if (req.body.featured !== undefined) {
    store.featured = Boolean(req.body.featured);
    changes.push(`featured ${store.featured}`);
  }
  await store.save();
  invalidate('catalog');
  await audit(req, 'store.update', store._id, changes.join(', '));
  res.json({ store: store.toPublic({ owner: true }) });
}));

// POST /api/admin/stores/:id/owner { email }  — link an existing account to a store
router.post('/stores/:id/owner', asyncHandler(async (req, res) => {
  const user = await User.findOne({ email: str(req.body.email, 120).toLowerCase() });
  if (!user) bad('No account with that email. Ask the owner to sign up first.');
  if (user.role === 'admin') bad('Admins cannot be store owners.');
  if (user.role === 'rider') bad('This account is a rider. Remove the rider role first.');
  const store = await findStore(req.params.id);
  user.role = 'partner';
  user.store = store._id;
  await user.save();
  await audit(req, 'store.owner', store._id, user.email);
  res.json({ ok: true });
}));

/* ---------- users ---------- */
// POST /api/admin/users/:id { disabled?, role?: 'customer' }
router.post('/users/:id', asyncHandler(async (req, res) => {
  const user = await findUser(req.params.id);
  if (user._id.equals(req.user._id)) bad('You cannot change your own account here.');
  if (user.role === 'admin') bad('Admin accounts cannot be changed here.');
  if (req.body.disabled !== undefined) {
    user.disabled = Boolean(req.body.disabled);
    user.tokenVersion = (user.tokenVersion || 0) + 1; // logs them out everywhere
    if (user.riderInfo) user.riderInfo.online = false;
    await audit(req, user.disabled ? 'user.disable' : 'user.enable', user.email);
  }
  if (req.body.role === 'customer' && user.role !== 'customer') {
    await audit(req, 'user.role', user.email, `${user.role} → customer`);
    user.role = 'customer';
    user.store = null;
    if (user.riderInfo) user.riderInfo.online = false;
  }
  await user.save();
  res.json({ user: userView(user) });
}));

// POST /api/admin/users/:id/reset-link
router.post('/users/:id/reset-link', asyncHandler(async (req, res) => {
  const user = await findUser(req.params.id);
  if (user.disabled) bad('This account is disabled. Enable it first.');
  const link = await resetLink(req, user);
  await audit(req, 'user.reset_link', user.email);
  res.json(link);
}));

/* ---------- "forgot password" requests ---------- */
router.post('/reset-requests/:id/link', asyncHandler(async (req, res) => {
  const request = await ResetRequest.findById(oid(req.params.id));
  if (!request) throw new HttpError(404, 'Request not found.');
  const user = request.email && await User.findOne({ email: request.email });
  if (!user) throw new HttpError(404, 'No account uses that email. Check with the person which email they signed up with.');
  if (user.disabled) bad('This account is disabled. Enable it first.');
  const link = await resetLink(req, user);
  await audit(req, 'user.reset_link', user.email, 'from forgot-password request');
  res.json(link);
}));

router.post('/reset-requests/:id', asyncHandler(async (req, res) => {
  const request = await ResetRequest.findByIdAndUpdate(oid(req.params.id), { status: req.body.status === 'open' ? 'open' : 'done' }, { new: true });
  if (!request) throw new HttpError(404, 'Request not found.');
  res.json({ ok: true, status: request.status });
}));

/* ---------- riders ---------- */
router.get('/riders', asyncHandler(async (_req, res) => {
  const riders = await User.find({ role: 'rider' }).sort({ name: 1 });
  const ids = riders.map((r) => r._id);
  const [active, delivered, cash] = await Promise.all([
    Order.aggregate([{ $match: { 'rider.user': { $in: ids }, status: { $nin: FINAL } } }, { $group: { _id: '$rider.user', n: { $sum: 1 } } }]),
    Order.aggregate([{ $match: { 'rider.user': { $in: ids }, status: 'delivered' } }, { $group: { _id: '$rider.user', n: { $sum: 1 } } }]),
    Order.aggregate([{ $match: { 'rider.user': { $in: ids }, status: 'delivered', riderCashSettledAt: null, cashCollected: { $gt: 0 } } }, { $group: { _id: '$rider.user', sum: { $sum: '$cashCollected' } } }]),
  ]);
  const by = (list, id, f = 'n') => list.find((x) => x._id.equals(id))?.[f] || 0;
  res.json({
    riders: riders.map((r) => ({
      id: r._id.toString(), name: r.name, email: r.email, phone: r.phone, disabled: Boolean(r.disabled),
      online: Boolean(r.riderInfo?.online), vehicle: r.riderInfo?.vehicle || '', lastSeenAt: r.riderInfo?.lastSeenAt || null,
      activeOrders: by(active, r._id), deliveredCount: by(delivered, r._id), cashToHandIn: by(cash, r._id, 'sum'),
    })),
  });
}));

// POST /api/admin/riders { email, vehicle }
router.post('/riders', asyncHandler(async (req, res) => {
  const user = await User.findOne({ email: str(req.body.email, 120).toLowerCase() });
  if (!user) bad('No account with that email. Ask the rider to sign up first, then add them here.');
  if (user.role !== 'customer') bad(`This account is already a ${user.role}.`);
  if (!user.phone) bad('This account has no mobile number. Ask the rider to add one in their account first.');
  user.role = 'rider';
  user.riderInfo = { online: false, vehicle: str(req.body.vehicle, 40) || 'Motorbike', lastSeenAt: null };
  await user.save();
  await audit(req, 'rider.add', user.email);
  res.status(201).json({ ok: true });
}));

router.delete('/riders/:id', asyncHandler(async (req, res) => {
  const user = await findUser(req.params.id);
  if (user.role !== 'rider') bad('This account is not a rider.');
  if (await Order.exists({ 'rider.user': user._id, status: { $nin: FINAL } })) bad('This rider still has active deliveries. Reassign them first.');
  user.role = 'customer';
  user.riderInfo.online = false;
  await user.save();
  await audit(req, 'rider.remove', user.email);
  res.json({ ok: true });
}));

/* ---------- promo codes ---------- */
const CODE_RE = /^[A-Z0-9]{3,20}$/;
function promoFields(b, partial) {
  const out = {};
  const num = (v, lo, hi, msg) => { const n = Number(v); if (!Number.isFinite(n) || n < lo || n > hi) bad(msg); return Math.round(n); };
  const date = (v, msg) => { if (v === null || v === '') return null; const d = new Date(v); if (Number.isNaN(d.getTime())) bad(msg); return d; };
  if (!partial || b.type !== undefined) { if (!['flat', 'percent'].includes(b.type)) bad('Choose flat amount or percentage.'); out.type = b.type; }
  if (!partial || b.amount !== undefined) out.amount = num(b.amount, 1, 100000, 'Enter the discount amount.');
  if ((out.type || b.type) === 'percent' && out.amount > 100) bad('A percentage discount cannot be more than 100.');
  if (b.maxDiscount !== undefined) out.maxDiscount = num(b.maxDiscount || 0, 0, 100000, 'Enter a valid maximum discount.');
  if (b.minOrder !== undefined) out.minOrder = num(b.minOrder || 0, 0, 100000, 'Enter a valid minimum order.');
  if (b.maxUses !== undefined) out.maxUses = num(b.maxUses || 0, 0, 1000000, 'Enter a valid usage limit (0 = no limit).');
  if (b.firstOrderOnly !== undefined) out.firstOrderOnly = Boolean(b.firstOrderOnly);
  if (b.active !== undefined) out.active = Boolean(b.active);
  if (b.description !== undefined) out.description = str(b.description, 120);
  if (b.startsAt !== undefined) out.startsAt = date(b.startsAt, 'Enter a valid start date.');
  if (b.expiresAt !== undefined) out.expiresAt = date(b.expiresAt, 'Enter a valid end date.');
  return out;
}

router.get('/promos', asyncHandler(async (_req, res) => {
  const promos = await Promo.find().sort({ createdAt: -1 });
  res.json({ promos: promos.map((p) => p.toPublic()) });
}));

router.post('/promos', asyncHandler(async (req, res) => {
  const code = str(req.body.code, 20).toUpperCase();
  if (!CODE_RE.test(code)) bad('Codes use 3 to 20 letters or numbers, no spaces.');
  if (await Promo.exists({ _id: code })) throw new HttpError(409, 'That code already exists.');
  const promo = await Promo.create({ _id: code, ...promoFields(req.body, false) });
  await audit(req, 'promo.create', code, `${promo.type} ${promo.amount}`);
  res.status(201).json({ promo: promo.toPublic() });
}));

router.patch('/promos/:code', asyncHandler(async (req, res) => {
  const promo = await Promo.findById(str(req.params.code, 20).toUpperCase());
  if (!promo) throw new HttpError(404, 'Promo code not found.');
  const f = promoFields({ type: promo.type, ...req.body }, true);
  if (f.type === 'percent' && (f.amount ?? promo.amount) > 100) bad('A percentage discount cannot be more than 100.');
  Object.assign(promo, f);
  await promo.save();
  await audit(req, 'promo.update', promo._id, Object.keys(req.body).join(', '));
  res.json({ promo: promo.toPublic() });
}));

router.delete('/promos/:code', asyncHandler(async (req, res) => {
  const code = str(req.params.code, 20).toUpperCase();
  await Promo.deleteOne({ _id: code });
  await audit(req, 'promo.delete', code);
  res.json({ ok: true });
}));

/* ---------- finance ---------- */
router.get('/finance', asyncHandler(async (_req, res) => {
  const [stores, riders] = await Promise.all([
    Order.aggregate([
      { $match: { status: { $in: DONE }, storeSettledAt: null } },
      { $group: { _id: '$store', orders: { $sum: 1 }, sales: { $sum: '$subtotal' }, commission: { $sum: '$commission' }, oldest: { $min: '$createdAt' } } },
      { $sort: { oldest: 1 } },
    ]),
    Order.aggregate([
      { $match: { status: 'delivered', 'rider.user': { $ne: null }, riderCashSettledAt: null, cashCollected: { $gt: 0 } } },
      { $group: { _id: '$rider.user', orders: { $sum: 1 }, cash: { $sum: '$cashCollected' } } },
      { $sort: { cash: -1 } },
    ]),
  ]);
  const [storeDocs, riderDocs] = await Promise.all([
    Store.find({ _id: { $in: stores.map((s) => s._id) } }, { name: 1 }),
    User.find({ _id: { $in: riders.map((r) => r._id) } }, { name: 1, phone: 1 }),
  ]);
  const storeRows = stores.map((s) => ({
    storeId: s._id, name: storeDocs.find((d) => d._id === s._id)?.name || s._id, orders: s.orders, sales: s.sales,
    commission: s.commission, payable: s.sales - s.commission, oldestUnsettledAt: s.oldest,
  }));
  const riderRows = riders.map((r) => {
    const u = riderDocs.find((d) => d._id.equals(r._id));
    return { riderId: r._id.toString(), name: u?.name || 'Removed rider', phone: u?.phone || '', orders: r.orders, cash: r.cash };
  });
  res.json({
    stores: storeRows, riders: riderRows,
    totals: {
      payable: storeRows.reduce((s, r) => s + r.payable, 0),
      commission: storeRows.reduce((s, r) => s + r.commission, 0),
      cash: riderRows.reduce((s, r) => s + r.cash, 0),
    },
  });
}));

// Settles everything unsettled up to now. The amount is computed from the same orders that get marked.
router.post('/finance/stores/:id/settle', asyncHandler(async (req, res) => {
  const store = await findStore(req.params.id);
  const now = new Date();
  const filter = { store: store._id, status: { $in: DONE }, storeSettledAt: null, createdAt: { $lte: now } };
  const orders = await Order.find(filter, { _id: 1, subtotal: 1, commission: 1 });
  if (!orders.length) bad('Nothing to settle for this store.');
  await Order.updateMany({ _id: { $in: orders.map((o) => o._id) }, storeSettledAt: null }, { $set: { storeSettledAt: now } });
  const amount = orders.reduce((s, o) => s + (o.subtotal - (o.commission || 0)), 0);
  await audit(req, 'finance.store_paid', store._id, `Rs. ${amount} for ${orders.length} orders`);
  res.json({ settled: orders.length, amount });
}));

router.post('/finance/riders/:id/settle', asyncHandler(async (req, res) => {
  const rider = await findUser(req.params.id);
  const now = new Date();
  const orders = await Order.find({ 'rider.user': rider._id, status: 'delivered', riderCashSettledAt: null, cashCollected: { $gt: 0 } }, { _id: 1, cashCollected: 1 });
  if (!orders.length) bad('This rider has no cash to hand in.');
  await Order.updateMany({ _id: { $in: orders.map((o) => o._id) }, riderCashSettledAt: null }, { $set: { riderCashSettledAt: now } });
  const amount = orders.reduce((s, o) => s + o.cashCollected, 0);
  await audit(req, 'finance.rider_cash', rider.email, `Rs. ${amount} for ${orders.length} orders`);
  res.json({ settled: orders.length, amount });
}));

/* ---------- audit log ---------- */
router.get('/audit', asyncHandler(async (req, res) => {
  const limit = Math.max(1, Math.min(500, Number(req.query.limit) || 200));
  const entries = await AuditLog.find().sort({ createdAt: -1 }).limit(limit);
  res.json({ entries: entries.map((e) => ({ id: e._id.toString(), actorEmail: e.actorEmail, action: e.action, target: e.target, details: e.details, at: e.createdAt })) });
}));

/* ---------- reports and support chat ---------- */
router.post('/tickets/:id', asyncHandler(async (req, res) => {
  const ticket = await Ticket.findById(str(req.params.id, 40));
  if (!ticket) throw new HttpError(404, 'Report not found.');
  ticket.status = req.body.status === 'open' ? 'open' : 'resolved';
  ticket.reply = str(req.body.reply, 1000);
  await ticket.save();
  await audit(req, 'ticket.reply', ticket._id, ticket.status);
  res.json({ ticket: { id: ticket._id, status: ticket.status, reply: ticket.reply } });
}));

router.get('/messages/:userId', asyncHandler(async (req, res) => {
  const messages = await Message.find({ user: oid(req.params.userId) }).sort({ createdAt: 1 });
  res.json({ messages: messages.map(messageView) });
}));

router.post('/messages/:userId', asyncHandler(async (req, res) => {
  const body = str(req.body.body, 1000);
  if (!body) bad('Type a reply first.');
  const userId = oid(req.params.userId);
  if (!(await User.exists({ _id: userId }))) throw new HttpError(404, 'User not found.');
  await Message.create({ user: userId, from: 'support', body });
  const messages = await Message.find({ user: userId }).sort({ createdAt: 1 });
  res.json({ messages: messages.map(messageView) });
}));


/* ---------- AI assistant: API key, on/off, daily cap ---------- */
async function assistantView() {
  const cfg = await aiConfig();
  return {
    source: cfg.source, // 'env' (server setting), 'admin' (saved here) or 'none'
    enabled: cfg.enabled, keyHint: cfg.keyHint || '', broken: Boolean(cfg.broken),
    dailyLimit: cfg.dailyLimit, usedToday: await usedToday(), model: MODEL,
  };
}

// GET /api/admin/assistant
router.get('/assistant', asyncHandler(async (_req, res) => { res.json(await assistantView()); }));

// PUT /api/admin/assistant { enabled?, dailyLimit?, apiKey?, removeKey? }
router.put('/assistant', asyncHandler(async (req, res) => {
  const doc = (await Setting.findById('assistant')) || new Setting({ _id: 'assistant' });
  const changes = [];
  if (req.body.removeKey === true) {
    doc.keyEnc = ''; doc.keyHint = ''; changes.push('key removed');
  }
  if (req.body.apiKey !== undefined && req.body.apiKey !== '') {
    const key = String(req.body.apiKey).trim();
    if (!KEY_RE.test(key)) bad('That does not look like an Anthropic API key. It starts with "sk-ant-".');
    const problem = await testKey(key);
    if (problem) bad(problem);
    doc.keyEnc = encryptKey(key); doc.keyHint = key.slice(-4); doc.aiEnabled = true;
    changes.push(`new key …${doc.keyHint}`);
  }
  if (typeof req.body.enabled === 'boolean') {
    if (req.body.enabled && !doc.keyEnc && !process.env.ANTHROPIC_API_KEY) bad('Add an API key first.');
    doc.aiEnabled = req.body.enabled; changes.push(req.body.enabled ? 'turned on' : 'turned off');
  }
  if (req.body.dailyLimit !== undefined) {
    const n = Number(req.body.dailyLimit);
    if (!Number.isInteger(n) || n < 0 || n > 100000) bad('Daily limit must be a whole number from 0 to 100000.');
    doc.dailyLimit = n; changes.push(`daily limit ${n}`);
  }
  doc.updatedBy = req.user.email;
  await doc.save();
  clearSettingsCache();
  await audit(req, 'assistant.update', 'assistant', changes.join(', ') || 'saved');
  res.json(await assistantView());
}));

// POST /api/admin/assistant/test  — checks the key in use right now
router.post('/assistant/test', asyncHandler(async (_req, res) => {
  const cfg = await aiConfig();
  if (!cfg.key) bad(cfg.broken ? 'The saved key can no longer be read (the server secret changed). Paste the key again.' : 'No API key is set.');
  const problem = await testKey(cfg.key);
  if (problem) bad(problem);
  res.json({ ok: true });
}));

export default router;
