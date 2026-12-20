// Mangao notifications: a signature chime made with the Web Audio API (no audio files),
// WhatsApp-Web-style popups (shown by <NotificationHost />), browser notifications when the tab
// is hidden, a flashing tab title and a vibration on phones.
//
//   notify({ kind: 'order' | 'status' | 'message' | 'assign', title, body, icon?, href?, actions? })
//   playSound(kind)            primeAudio()            requestBrowserPermission()
//   getSoundSettings() / setSoundSettings({ on, volume }) / subscribeSound(fn)
//   subscribeNotifications(fn) / getNotifications() / dismissNotification(id) / setNavigator(fn)

const KEY = 'mangao.sound';
const hasWindow = typeof window !== 'undefined';

/* ---------------- sound settings ---------------- */
function readSettings() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s && typeof s === 'object') {
      return { on: s.on !== false, volume: Math.min(1, Math.max(0, Number.isFinite(Number(s.volume)) ? Number(s.volume) : 0.8)) };
    }
  } catch { /* private mode or bad JSON */ }
  return { on: true, volume: 0.8 };
}
let sound = hasWindow ? readSettings() : { on: true, volume: 0.8 };
const soundListeners = new Set();

export const getSoundSettings = () => sound;
export function setSoundSettings(patch) {
  sound = { ...sound, ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(sound)); } catch { /* ignore */ }
  if (master && ctx) master.gain.setTargetAtTime(sound.volume, ctx.currentTime, 0.02);
  soundListeners.forEach((fn) => fn(sound));
}
export function subscribeSound(fn) { soundListeners.add(fn); return () => soundListeners.delete(fn); }

/* ---------------- audio engine ---------------- */
let ctx = null;
let master = null; // volume
let bus = null;    // dry signal + echo send

function ensureCtx() {
  if (!hasWindow) return null;
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    try { ctx = new AC(); } catch { return null; }
    master = ctx.createGain();
    master.gain.value = sound.volume;
    const comp = ctx.createDynamicsCompressor(); // keeps the loud 'order' chime punchy without clipping
    comp.threshold.value = -14; comp.knee.value = 8; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.2;
    master.connect(comp); comp.connect(ctx.destination);
    bus = ctx.createGain();
    bus.connect(master);
    // tiny echo: a short slap-back delay with a little feedback
    const delay = ctx.createDelay(1);
    delay.delayTime.value = 0.17;
    const feedback = ctx.createGain(); feedback.gain.value = 0.26;
    const wet = ctx.createGain(); wet.gain.value = 0.32;
    const tone = ctx.createBiquadFilter(); tone.type = 'lowpass'; tone.frequency.value = 3800;
    bus.connect(delay); delay.connect(tone); tone.connect(feedback); feedback.connect(delay); tone.connect(wet); wet.connect(master);
  }
  if (ctx.state !== 'running') ctx.resume().catch(() => {}); // 'suspended', or 'interrupted' on iOS
  return ctx;
}

/** One marimba-like note: sine body + detuned shimmer + triangle and 4th-partial "wood" that dies fast. */
function note(t, freq, { gain = 0.5, dur = 0.55, bright = 1 } = {}) {
  const out = ctx.createGain();
  out.gain.setValueAtTime(0.0001, t);
  out.gain.exponentialRampToValueAtTime(gain, t + 0.006);
  out.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  out.connect(bus);
  const partials = [
    ['sine', 1, 1, 1],
    ['sine', 1.0045, 0.35, 1],       // slight detune = shimmer
    ['triangle', 2, 0.16 * bright, 0.5],
    ['sine', 3.98, 0.24 * bright, 0.22], // marimba's bright 4th partial, very short
  ];
  partials.forEach(([type, mult, level, life]) => {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(freq * mult, t);
    const g = ctx.createGain();
    g.gain.setValueAtTime(level, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.05, dur * life));
    osc.connect(g); g.connect(out);
    osc.start(t); osc.stop(t + dur + 0.05);
  });
}

/** Low soft "thump" (like a parcel landing) for rider jobs. */
function thump(t, gain = 0.7) {
  const osc = ctx.createOscillator();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(150, t);
  osc.frequency.exponentialRampToValueAtTime(48, t + 0.2);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
  osc.connect(g); g.connect(master);
  osc.start(t); osc.stop(t + 0.32);
}

// The Mangao motif: E5 → G#5 → B5, landing with a soft high E6 sparkle (~0.9 s).
const E5 = 659.25, GS5 = 830.61, B5 = 987.77, E6 = 1318.51;
function motif(t, loud = 1) {
  note(t, E5, { gain: 0.42 * loud, dur: 0.32 });
  note(t + 0.12, GS5, { gain: 0.42 * loud, dur: 0.32 });
  note(t + 0.24, B5, { gain: 0.5 * loud, dur: 0.66 });
  note(t + 0.25, E6, { gain: 0.16 * loud, dur: 0.6, bright: 0.4 });
  note(t + 0.24, E5 / 2, { gain: 0.14 * loud, dur: 0.6, bright: 0.2 }); // warm floor under the last note
}

const PLAYERS = {
  order: (t) => { motif(t, 1.35); motif(t + 1.0, 1.35); },
  status: (t) => { note(t, B5, { gain: 0.36, dur: 0.3 }); note(t + 0.13, E6, { gain: 0.4, dur: 0.55, bright: 0.7 }); },
  message: (t) => { note(t, GS5 * 1.5, { gain: 0.2, dur: 0.22, bright: 0.4 }); note(t + 0.09, B5 * 1.5, { gain: 0.18, dur: 0.3, bright: 0.4 }); },
  assign: (t) => { thump(t); motif(t + 0.08, 1.2); },
  // customer's "order placed": a quick two-octave run up the Mangao chord that lands on a bright bell (~1.1 s).
  // Built from the same notes as the store chime, so it sounds like Mangao, but it is fast and rising, not a call.
  placed: (t) => {
    thump(t, 0.35);
    [E5, GS5, B5, E6, GS5 * 2].forEach((f, i) => note(t + 0.02 + i * 0.055, f, { gain: 0.26 + i * 0.03, dur: 0.24, bright: 0.6 }));
    note(t + 0.33, B5 * 2, { gain: 0.34, dur: 0.9, bright: 0.3 });
    note(t + 0.33, E6 * 2, { gain: 0.12, dur: 0.8, bright: 0.2 });
    note(t + 0.33, E5, { gain: 0.16, dur: 0.9, bright: 0.2 });
  },
  // ---- one sound per order stage (all built from the Mangao chord, so they belong together,
  // but each is clearly different: you can tell what happened without looking) ----
  // accepted: a firm "got it" — two notes up
  'stage-accepted': (t) => { note(t, E5, { gain: 0.36, dur: 0.26 }); note(t + 0.14, B5, { gain: 0.42, dur: 0.5, bright: 0.7 }); },
  // preparing: three soft quick ticks, like a pan on the stove
  'stage-preparing': (t) => { [0, 0.11, 0.22].forEach((d, i) => note(t + d, GS5, { gain: 0.2 + i * 0.05, dur: 0.16, bright: 1.2 })); note(t + 0.36, B5, { gain: 0.3, dur: 0.45, bright: 0.6 }); },
  // ready: a bell — come and get it
  'stage-ready': (t) => { note(t, B5, { gain: 0.36, dur: 0.3 }); note(t + 0.12, E6, { gain: 0.44, dur: 0.8, bright: 0.5 }); note(t + 0.12, B5 * 2, { gain: 0.12, dur: 0.7, bright: 0.2 }); note(t + 0.5, E6, { gain: 0.22, dur: 0.6, bright: 0.3 }); },
  // on the way: a low "vroom" thump then a fast rising run, like setting off
  'stage-on_the_way': (t) => { thump(t, 0.45); [E5, GS5, B5, E6].forEach((f, i) => note(t + 0.06 + i * 0.07, f, { gain: 0.26 + i * 0.04, dur: 0.22, bright: 0.7 })); note(t + 0.38, GS5 * 2, { gain: 0.3, dur: 0.55, bright: 0.4 }); },
  // delivered / collected: the full Mangao motif with a sparkle on top — done!
  'stage-delivered': (t) => { motif(t, 1.1); note(t + 0.5, E6 * 1.5, { gain: 0.14, dur: 0.7, bright: 0.2 }); note(t + 0.62, E6 * 2, { gain: 0.1, dur: 0.6, bright: 0.2 }); },
  // cancelled / declined: soft and falling, not alarming
  'stage-cancelled': (t) => { note(t, B5, { gain: 0.3, dur: 0.3, bright: 0.4 }); note(t + 0.16, GS5, { gain: 0.28, dur: 0.3, bright: 0.4 }); note(t + 0.32, E5, { gain: 0.3, dur: 0.6, bright: 0.3 }); },
};
PLAYERS['stage-collected'] = PLAYERS['stage-delivered'];
PLAYERS['stage-rejected'] = PLAYERS['stage-cancelled'];
PLAYERS['stage-placed'] = PLAYERS.placed;

/** Plays a Mangao sound. Returns false when sound is off or audio is not available. */
export function playSound(kind = 'status', { force = false } = {}) {
  if (!sound.on && !force) return false;
  const c = ensureCtx();
  if (!c) return false;
  const play = PLAYERS[kind] || PLAYERS.status;
  const go = () => { try { play(c.currentTime + 0.03); } catch { /* ignore */ } };
  if (c.state === 'running') { go(); return true; }
  // The browser put audio to sleep (tab in background, screen locked, no tap since the page loaded).
  // Try to wake it; if that is not allowed, keep the sound and play it on the next tap or when the page is shown again.
  pending = { kind, at: Date.now() };
  c.resume().then(() => {
    if (c.state === 'running' && pending && pending.kind === kind) { pending = null; go(); }
  }).catch(() => {});
  return false;
}

let pending = null; // last stage sound that could not play yet
const PENDING_TTL = 2 * 60 * 1000;
function flushPending() {
  if (!pending) return;
  if (Date.now() - pending.at > PENDING_TTL || !sound.on) { pending = null; return; }
  const c = ensureCtx();
  if (!c) return;
  const run = () => {
    if (c.state !== 'running' || !pending) return;
    const play = PLAYERS[pending.kind] || PLAYERS.status;
    pending = null;
    try { play(c.currentTime + 0.05); } catch { /* ignore */ }
  };
  if (c.state === 'running') run(); else c.resume().then(run).catch(() => {});
}

/** Creates/resumes the audio engine. Browsers only allow this after a tap or key press. */
export function primeAudio() {
  const c = ensureCtx();
  if (!c) return;
  try { // a silent blip unlocks audio on iOS Safari
    const b = c.createBuffer(1, 1, 22050);
    const s = c.createBufferSource();
    s.buffer = b; s.connect(c.destination); s.start(0);
  } catch { /* ignore */ }
}

if (hasWindow) {
  // Every tap keeps audio awake (browsers suspend it in the background) and plays any sound we missed.
  const wake = () => { primeAudio(); flushPending(); };
  ['pointerdown', 'touchstart', 'keydown'].forEach((ev) => window.addEventListener(ev, wake, { capture: true, passive: true }));
  document.addEventListener('visibilitychange', () => { if (!document.hidden) flushPending(); });
  window.addEventListener('focus', flushPending);
}

/* ---------------- browser notifications ---------------- */
export const browserPermission = () => (hasWindow && 'Notification' in window ? Notification.permission : 'unsupported');

export async function requestBrowserPermission() {
  if (!hasWindow || !('Notification' in window)) return 'unsupported';
  if (Notification.permission !== 'default') return Notification.permission;
  try { return await Notification.requestPermission(); } catch { return Notification.permission; }
}

/* ---------------- title flashing ---------------- */
let unread = 0;
let flashTimer = null;
let baseTitle = '';
let flashLabel = '';

function stopFlash() {
  if (!flashTimer) return;
  clearInterval(flashTimer);
  flashTimer = null;
  unread = 0;
  document.title = baseTitle;
}
function startFlash(label) {
  unread += 1;
  flashLabel = label;
  if (flashTimer) return;
  baseTitle = document.title;
  let on = false;
  const tick = () => {
    on = !on;
    document.title = on ? `(${unread}) ${flashLabel} · Mangao` : baseTitle;
  };
  tick();
  flashTimer = setInterval(tick, 1100);
}
if (hasWindow) {
  window.addEventListener('focus', stopFlash);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && document.hasFocus()) stopFlash(); });
}

/* ---------------- popup store (read by NotificationHost) ---------------- */
let items = [];
let nextId = 0;
const listeners = new Set();
const emit = () => listeners.forEach((fn) => fn(items));

export const getNotifications = () => items;
export function subscribeNotifications(fn) { listeners.add(fn); return () => listeners.delete(fn); }
export function dismissNotification(id) { items = items.filter((n) => n.id !== id); emit(); }
export function clearNotifications() { items = []; emit(); }

let navigator_ = null;
/** NotificationHost registers react-router's navigate here so clicks open pages without a reload. */
export function setNavigator(fn) { navigator_ = fn; }
export function openHref(href) {
  if (!href) return;
  if (navigator_) navigator_(href); else if (hasWindow) window.location.assign(href);
}

const DEFAULT_ICON = { order: 'bi-bag-check-fill', status: 'bi-bicycle', message: 'bi-chat-dots-fill', assign: 'bi-scooter' };
const MAX_KEEP = 6;

/**
 * Shows a Mangao notification.
 * @param {{ kind?: 'order'|'status'|'message'|'assign', title: string, body?: string, icon?: string,
 *           href?: string, actions?: { label: string, onClick?: Function, href?: string, primary?: boolean }[],
 *           silent?: boolean, sound?: string, stage?: { steps: string[], at: number, tone: string } }} n
 *   sound: which chime to play (defaults to kind); stage: shows an order-progress bar in the popup
 * @returns {number} id of the popup
 */
export function notify({ kind = 'status', title, body = '', icon, href, actions = [], silent = false, sound: soundKind, stage } = {}) {
  const played = silent ? true : playSound(soundKind || kind);
  const id = ++nextId;
  const item = { id, kind, title: String(title || 'Mangao'), body: String(body || ''), icon: icon || DEFAULT_ICON[kind] || 'bi-bell-fill', href, actions, stage, at: Date.now(), sticky: kind === 'order' };
  items = [...items, item].slice(-MAX_KEEP);
  emit();

  if (!hasWindow) return id;
  const away = document.hidden || !document.hasFocus();
  if (away) startFlash(item.title);
  if (!silent && navigator.vibrate) {
    const pattern = kind === 'order' ? [220, 120, 220, 120, 420] : kind === 'assign' ? [300, 100, 300] : kind === 'status' ? [120, 80, 120] : null;
    if (pattern) { try { navigator.vibrate(pattern); } catch { /* ignore */ } }
  }
  if (away && browserPermission() === 'granted') {
    try {
      const n = new Notification(item.title, {
        body: item.body, icon: '/mangi.svg', badge: '/mangi.svg', tag: `mangao-${kind}-${id}`,
        requireInteraction: kind === 'order',
        silent: played, // if our chime could not play (audio asleep), let the phone make its own sound
      });
      n.onclick = () => { window.focus(); openHref(href); dismissNotification(id); n.close(); };
    } catch { /* some mobile browsers only allow notifications from a service worker */ }
  }
  return id;
}
