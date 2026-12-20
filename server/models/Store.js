import mongoose from 'mongoose';

const storeSchema = new mongoose.Schema(
  {
    _id: { type: String }, // readable id used in links, e.g. "kfc"
    name: { type: String, required: true, trim: true },
    type: { type: String, enum: ['restaurant', 'shop'], required: true },
    kind: { type: String, required: true },
    tags: { type: [String], default: [] },
    rating: { type: Number, default: 0 },
    ratings: { type: Number, default: 0 },
    eta: { min: { type: Number, default: 30 }, max: { type: Number, default: 45 } },
    deliveryFee: { type: Number, default: 99 },
    freeDeliveryOver: { type: Number, default: 0 },
    minOrder: { type: Number, default: 0 },
    area: { type: String, default: '' },
    address: { type: String, default: '' },
    phone: { type: String, default: '' },
    color: { type: String, default: '#F5A900' },
    cover: { type: String, default: 'burger' }, // built-in picture name or "img:<id>" uploaded photo
    logo: { type: String, default: '' }, // "img:<id>" of the owner's uploaded logo ('' = coloured initials)
    featured: { type: Boolean, default: false },
    isDemo: { type: Boolean, default: false },
    isOpen: { type: Boolean, default: true }, // the owner's manual "accepting orders" switch
    status: { type: String, enum: ['active', 'pending', 'suspended'], default: 'active' },
    location: { lat: Number, lng: Number },
    // Weekly opening hours in Lahore time, index 0 = Sunday. Empty list = always open.
    // close earlier than open means the store closes after midnight (e.g. 18:00 → 02:00).
    hours: {
      type: [{ _id: false, closed: { type: Boolean, default: false }, open: { type: String, default: '11:00' }, close: { type: String, default: '23:00' } }],
      default: [],
    },
    commissionPercent: { type: Number, default: 0, min: 0, max: 50 }, // Mangao's cut, set by an admin
  },
  { timestamps: true }
);

/**
 * `isOpen` sent to browsers is the real answer (switch on AND inside opening hours).
 * `acceptingOrders` is the owner's switch on its own, `openText` describes today's hours.
 */
storeSchema.methods.toPublic = function toPublic({ owner = false } = {}) {
  const st = openState(this);
  return {
    id: this._id, name: this.name, type: this.type, kind: this.kind, tags: this.tags,
    rating: this.rating, ratings: this.ratings, eta: [this.eta.min, this.eta.max],
    deliveryFee: this.deliveryFee, freeDeliveryOver: this.freeDeliveryOver, minOrder: this.minOrder,
    area: this.area, address: this.address, color: this.color, cover: this.cover, logo: this.logo, featured: this.featured,
    isDemo: this.isDemo, isOpen: st.open, acceptingOrders: this.isOpen, openText: st.text,
    hours: this.hours.map((h) => ({ closed: h.closed, open: h.open, close: h.close })),
    status: this.status, location: this.location,
    ...(owner ? { phone: this.phone, commissionPercent: this.commissionPercent } : {}),
  };
};

export default mongoose.models.Store || mongoose.model('Store', storeSchema);

/* ---------- opening hours (Lahore is UTC+5 all year, no daylight saving) ---------- */
const toMin = (hhmm) => { const [h, m] = String(hhmm).split(':').map(Number); return h * 60 + m; };
const fmt = (hhmm) => {
  const [h, m] = String(hhmm).split(':').map(Number);
  return `${((h + 11) % 12) + 1}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'am' : 'pm'}`;
};

/** Lahore day-of-week (0 = Sunday) and minutes since midnight. */
export function lahoreNow(date = new Date()) {
  const t = new Date(date.getTime() + 5 * 3600 * 1000);
  return { day: t.getUTCDay(), min: t.getUTCHours() * 60 + t.getUTCMinutes() };
}

/** { open: boolean, text: string } for a store at a moment. */
export function openState(store, date = new Date()) {
  if (!store.isOpen) return { open: false, text: 'Not taking orders right now' };
  const hours = store.hours || [];
  if (hours.length !== 7) return { open: true, text: 'Open' };
  const { day, min } = lahoreNow(date);
  const today = hours[day];
  const yesterday = hours[(day + 6) % 7];
  // still open from yesterday's late shift?
  if (!yesterday.closed && toMin(yesterday.close) <= toMin(yesterday.open) && min < toMin(yesterday.close)) {
    return { open: true, text: `Open until ${fmt(yesterday.close)}` };
  }
  if (!today.closed) {
    const o = toMin(today.open);
    const c = toMin(today.close);
    const overnight = c <= o;
    if (min >= o && (overnight || min < c)) return { open: true, text: `Open until ${fmt(today.close)}` };
    if (min < o) return { open: false, text: `Opens at ${fmt(today.open)}` };
  }
  for (let i = 1; i <= 7; i++) {
    const h = hours[(day + i) % 7];
    if (!h.closed) return { open: false, text: `Opens ${i === 1 ? 'tomorrow' : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][(day + i) % 7]} at ${fmt(h.open)}` };
  }
  return { open: false, text: 'Closed' };
}

/** Validates hours sent by an owner. Returns 7 clean entries or throws via `bad`. */
export function cleanHours(raw, bad) {
  if (!Array.isArray(raw) || !raw.length) return [];
  if (raw.length !== 7) bad('Send opening hours for all 7 days.');
  const re = /^([01]\d|2[0-3]):[0-5]\d$/;
  return raw.map((h, i) => {
    const closed = Boolean(h?.closed);
    const open = String(h?.open || '');
    const close = String(h?.close || '');
    if (!closed && (!re.test(open) || !re.test(close))) bad(`Enter opening and closing times like 09:00 for ${['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'][i]}.`);
    if (!closed && open === close) bad('Opening and closing time cannot be the same. Leave the day open 24 hours by using 00:00 to 23:59.');
    return { closed, open: open || '11:00', close: close || '23:00' };
  });
}
