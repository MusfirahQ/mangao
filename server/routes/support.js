// Problem reports (tickets), the human support chat, and the Mangao Assistant.
//
// The assistant answers common questions with fixed, checked answers and can look up the logged-in
// customer's OWN orders. When an Anthropic key is set (Admin → AI assistant, or ANTHROPIC_API_KEY),
// Claude answers with guardrails and read-only menu tools (server/assistant.js), streamed live.
// Anything it can't solve is handed to a person.
import { Router } from 'express';
import Ticket from '../models/Ticket.js';
import Message from '../models/Message.js';
import Order from '../models/Order.js';
import { requireAuth } from '../middleware/auth.js';
import { limit } from '../middleware/rateLimit.js';
import { DELIVERY_RADIUS_KM } from '../config.js';
import { aiConfig, takeDailySlot, streamAnswer, looksLikeJailbreak, GUARD_REPLY } from '../assistant.js';
import { asyncHandler, bad, str, code, FINAL } from '../utils/helpers.js';

const router = Router();

const TYPES = ['Order or checkout question', 'Missing or incorrect item', 'Delivery/pickup question', 'Payment question', 'Other'];
const ticketView = (t) => ({ id: t._id, order: t.order, type: t.type, description: t.description, status: t.status, reply: t.reply, createdAt: t.createdAt });
const messageView = (m) => ({ id: m._id.toString(), from: m.from, body: m.body, createdAt: m.createdAt });

/* ====================== Mangao Assistant ====================== */

const STATUS_TEXT = {
  placed: 'has been sent to the store and is waiting for them to accept it',
  accepted: 'was accepted by the store',
  preparing: 'is being prepared',
  ready: 'is ready for you to collect',
  on_the_way: 'is on the way to you',
  delivered: 'was delivered',
  collected: 'was collected',
  cancelled: 'was cancelled',
  rejected: 'could not be accepted by the store',
};
const DEFAULT_SUGGESTIONS = ['Where is my order?', 'Delivery fees', 'Cancel an order', 'Payment options', 'Talk to a person'];
const HUMAN = { label: 'Chat with our team', href: '/help' };

// Fixed answers. Each rule: words that trigger it, and the reply.
const RULES = [
  { id: 'human', re: /\b(human|person|agent|representative|real (person|people)|talk to (someone|team)|call me|insaan|banda)\b/i,
    reply: () => ({ reply: 'Sure. Our team can help you in the live chat. Tap "Chat with our team" and write your question there; we reply as soon as we can.', handoff: true, links: [HUMAN] }) },
  { id: 'problem', re: /\b(missing|wrong|incorrect|cold|spill|damaged|bad food|refund|complain|complaint|not received|never arrived|paisay wapis|kharab)\b/i,
    reply: () => ({ reply: "I'm sorry about that. Please report it so the team can sort it out: open Help, choose \"Report a problem\", pick the order and tell us what went wrong. A person will reply to you.", handoff: true, links: [{ label: 'Report a problem', href: '/help' }] }) },
  { id: 'cancel', re: /\b(cancel|cancell?ation|band karo)\b/i,
    reply: () => ({ reply: 'You can cancel an order yourself until the store accepts it: open the order and tap "Cancel order". After the store has accepted it, the food is already being made, so please ask our team in the chat.', links: [{ label: 'My orders', href: '/orders' }] }) },
  { id: 'payment', re: /\b(pay|payment|cash|card|jazz ?cash|easy ?paisa|wallet|bank|online payment)\b/i,
    reply: () => ({ reply: 'Right now you pay in cash: to the rider on delivery, or at the counter when you collect. Card and mobile-wallet payments are not available yet. Please keep the exact amount ready if you can.' }) },
  { id: 'fees', re: /\b(fee|fees|charges?|delivery cost|minimum|min order|free delivery|kitn[ae] paise)\b/i,
    reply: () => ({ reply: "Each store sets its own delivery fee and minimum order. You can see both on the store's page and in your basket before you order. Many stores deliver free above a certain amount; the basket shows how much more you need." }) },
  { id: 'area', re: /\b(deliver(y)? (to|in|area)|which areas?|my area|location|address|pin|how far|radius|comsats|lahore)\b/i,
    reply: () => ({ reply: `We deliver in Lahore. At checkout you drop a pin on the map at your exact location, and you can add a landmark (for example "near Hafeez Centre"). Each store delivers up to about ${DELIVERY_RADIUS_KM} km away; if you are too far, checkout tells you and you can choose pickup instead.`, links: [{ label: 'See places on the map', href: '/map' }] }) },
  { id: 'promo', re: /\b(promo|discount|coupon|voucher|offer|code|deal)\b/i,
    reply: () => ({ reply: 'If you have a promo code, enter it in your basket before checkout. Codes can have a minimum order, an end date or be for first orders only; the basket tells you if a code does not apply.' }) },
  { id: 'hours', re: /\b(open|opening|closed|hours|timing|time table|kab khulta)\b/i,
    reply: () => ({ reply: "Every store shows whether it's open now and when it opens next. Open the store to see its full weekly hours. You can't order from a closed store." }) },
  { id: 'eta', re: /\b(how long|late|delay(ed)?|eta|time to deliver|kitni der)\b/i, order: true },
  { id: 'partner', re: /\b(partner|sell|list my (shop|restaurant|store)|register (my )?(shop|restaurant|store)|restaurant owner|join as (a )?(store|restaurant))\b/i,
    reply: () => ({ reply: 'You can list your restaurant or shop for free to start: go to "Sell on Mangao", fill in your details and drop a pin on your location. Our team checks it and switches it on.', links: [{ label: 'Sell on Mangao', href: '/partner' }] }) },
  { id: 'rider', re: /\b(rider|delivery job|deliver for|job|naukri|bike)\b/i,
    reply: () => ({ reply: 'Want to ride with Mangao? Create a normal account with your mobile number, then send us a message in the support chat. The team will check your details and switch your account to a rider account.', links: [HUMAN] }) },
  { id: 'account', re: /\b(password|login|log in|sign in|account|forgot|email change)\b/i,
    reply: () => ({ reply: 'Forgot your password? On the login page tap "Forgot password?" and enter your email. Our team checks it is you and sends you a reset link. You can change your name, phone and saved addresses in your account.', links: [{ label: 'Log in', href: '/login' }] }) },
  { id: 'order', re: /\b(order|track|where is|status|kahan|kidhar|kab aa|rider kahan)\b/i, order: true },
  { id: 'hello', re: /^\s*(hi|hello|hey|salam|assalam[ou] ?alaikum|aoa|good (morning|evening))\b/i,
    reply: () => ({ reply: "Hi! I'm the Mangao Assistant. I can help with your orders, delivery, payment and using the app. What do you need?" }) },
  { id: 'thanks', re: /^\s*(thanks|thank you|shukriya|jazakallah|ok|okay)\b/i,
    reply: () => ({ reply: "You're welcome! Anything else I can help with?" }) },
];

async function recentOrders(user) {
  if (!user) return [];
  return Order.find({ user: user._id }).sort({ createdAt: -1 }).limit(10);
}

function orderLine(o) {
  const eta = o.status === 'on_the_way' ? ' The rider is on the way; you can follow them on the map.' : '';
  return `Order #${o._id} from ${o.storeName || 'the store'} (Rs. ${o.total}) ${STATUS_TEXT[o.status] || o.status}.${eta}`;
}

function orderAnswer(user, orders, text) {
  if (!user) return { reply: 'Please log in so I can look up your orders. After logging in, ask me again or open "My orders".', links: [{ label: 'Log in', href: '/login?next=/orders' }] };
  const named = orders.find((o) => new RegExp(`\\b${String(o._id).replace(/[^A-Za-z0-9-]/g, '')}\\b`, 'i').test(text));
  const active = orders.filter((o) => !FINAL.includes(o.status));
  const pick = named ? [named] : active.slice(0, 3);
  if (!pick.length) {
    return orders.length
      ? { reply: `You have no orders in progress. Your last one: ${orderLine(orders[0])}`, links: [{ label: 'My orders', href: '/orders' }] }
      : { reply: "You haven't placed any orders yet. Browse stores near you to get started.", links: [{ label: 'Browse stores', href: '/' }] };
  }
  const late = pick.some((o) => !FINAL.includes(o.status) && Date.now() - new Date(o.createdAt).getTime() > 75 * 60000);
  return {
    reply: pick.map(orderLine).join('\n') + (late ? '\nThis is taking longer than usual. If you need help, our team can check with the store.' : ''),
    links: pick.map((o) => ({ label: `Track #${o._id}`, href: `/track/${o._id}` })).concat(late ? [HUMAN] : []),
    handoff: late,
  };
}

/** Fixed answers. Returns null when no rule matches. */
function ruleAnswer(text, user, orders) {
  for (const rule of RULES) {
    if (!rule.re.test(text)) continue;
    const out = rule.order ? orderAnswer(user, orders, text) : rule.reply();
    return { intent: rule.id, ...out };
  }
  return null;
}

const OFF_TOPIC = {
  reply: "I can only help with Mangao: your orders, delivery, payment, stores and your account. For anything else, I'm not the right helper. Is there something about your order I can help with?",
};

/* ---------- Claude (see server/assistant.js for the guardrails) ---------- */
// With AI on, Claude answers everything except "talk to a person" (the fixed answers are too broad
// to go first). With AI off, over its daily cap, or failing, the fixed answers reply as before.
async function aiAnswer(req, message, user, orders, onDelta, signal) {
  const cfg = await aiConfig();
  if (!cfg.enabled || !cfg.key) return null;
  if (!(await takeDailySlot(cfg.dailyLimit))) return null;
  try {
    return await streamAnswer({ cfg, message, history: req.body.history, user, orders, statusText: STATUS_TEXT, str, onDelta, signal });
  } catch (err) {
    if (err?.name !== 'AbortError') console.error('assistant: Claude request failed', err?.status || '', err?.message);
    return null;
  }
}

const visitorKey = (req) => (req.user ? `u:${req.user._id}` : `ip:${req.ip}`);
const assistantLimits = [limit('assistant', 20, 600, visitorKey), limit('assistant-day', 200, 86400, visitorKey)];

async function answerFor(req, onDelta, signal) {
  const message = str(req.body.message, 500);
  if (!message) bad('Type a question first.');
  const user = req.user || null;
  const orders = await recentOrders(user);
  const rule = ruleAnswer(message, user, orders);
  let answer = null;
  if (rule?.intent === 'human') answer = rule;
  else if (looksLikeJailbreak(message)) answer = { reply: GUARD_REPLY };
  else answer = (await aiAnswer(req, message, user, orders, onDelta, signal)) || rule || OFF_TOPIC;
  return {
    reply: answer.reply,
    suggestions: answer.handoff ? ['Talk to a person', 'Where is my order?'] : DEFAULT_SUGGESTIONS.filter((s) => s.toLowerCase() !== message.toLowerCase()).slice(0, 4),
    handoff: Boolean(answer.handoff),
    links: answer.links || [],
  };
}

// POST /api/support/assistant { message, history:[{role,text}] }  — works logged out (general questions only)
router.post('/assistant', ...assistantLimits, asyncHandler(async (req, res) => {
  const body = await answerFor(req);
  res.set('Cache-Control', 'no-store');
  res.json(body);
}));

// POST /api/support/assistant/stream  — same, as Server-Sent Events so the reply appears as it is written.
// Events: "delta" {t} (live text), "done" {reply, suggestions, handoff, links} (the checked final reply,
// which replaces the live text), "error" {error}.
router.post('/assistant/stream', ...assistantLimits, asyncHandler(async (req, res) => {
  const abort = new AbortController();
  res.on('close', () => { if (!res.writableEnded) abort.abort(); });
  let started = false;
  const send = (event, data) => {
    if (res.writableEnded) return;
    if (!started) {
      started = true;
      res.status(200).set({ 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-store, no-transform', 'X-Accel-Buffering': 'no', Connection: 'keep-alive' });
      res.flushHeaders?.();
    }
    res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };
  try {
    const body = await answerFor(req, (t) => send('delta', { t }), abort.signal);
    send('done', body);
  } catch (err) {
    if (!started) throw err; // normal JSON error (400 / 429) before anything was streamed
    send('error', { error: err.status && err.status < 500 ? err.message : 'Something went wrong. Please try again.' });
  }
  if (!res.writableEnded) res.end();
}));

/* ====================== Tickets and human chat (logged in) ====================== */
router.use(requireAuth());

router.get('/tickets', asyncHandler(async (req, res) => {
  const tickets = await Ticket.find({ user: req.user._id }).sort({ createdAt: -1 });
  res.json({ tickets: tickets.map(ticketView) });
}));

router.post('/tickets', limit('ticket', 10, 3600, visitorKey), asyncHandler(async (req, res) => {
  if (!TYPES.includes(req.body.type)) bad('Choose what the issue is about.');
  const description = str(req.body.description, 1000);
  if (description.length < 15) bad('Describe the problem in at least 15 characters.');
  let order = str(req.body.orderId, 20) || null;
  if (order && !(await Order.exists({ _id: order, user: req.user._id }))) order = null;
  const ticket = await Ticket.create({ _id: code('CASE'), user: req.user._id, order, type: req.body.type, description });
  res.status(201).json({ ticket: ticketView(ticket) });
}));

router.get('/messages', asyncHandler(async (req, res) => {
  const messages = await Message.find({ user: req.user._id }).sort({ createdAt: 1 });
  res.json({ messages: messages.map(messageView) });
}));

router.post('/messages', limit('chat', 30, 600, visitorKey), asyncHandler(async (req, res) => {
  const body = str(req.body.body, 1000);
  if (!body) bad('Type a message first.');
  const first = !(await Message.exists({ user: req.user._id }));
  await Message.create({ user: req.user._id, from: 'user', body });
  if (first) {
    await Message.create({ user: req.user._id, from: 'support', body: 'Thanks for your message! A member of the Mangao team will reply here. You can close this page; your conversation is saved.' });
  }
  const messages = await Message.find({ user: req.user._id }).sort({ createdAt: 1 });
  res.json({ messages: messages.map(messageView) });
}));

export default router;
