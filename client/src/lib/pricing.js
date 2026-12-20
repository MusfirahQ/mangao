// Basket maths (the server repeats the same rules when the order is placed).

/** Delivery fee for one store: free above its free-delivery threshold. */
export function feeFor(store, subtotal) {
  if (!store || store.deliveryFee === 0) return 0;
  if (store.freeDeliveryOver && subtotal >= store.freeDeliveryOver) return 0;
  return store.deliveryFee;
}

/** Basket line id: the product plus its chosen options, so "Zinger + cheese" and a plain Zinger are separate lines. */
export const lineKey = (productId, options = []) => `${productId}|${[...options].sort().join(',')}`;

/** Look up chosen option ids in the product. Returns [{ groupId, group, id, name, price }] in menu order,
    or null if any id no longer exists. */
export function resolveOptions(product, ids = []) {
  if (!ids.length) return [];
  const want = new Set(ids);
  const chosen = [];
  (product.optionGroups || []).forEach((g) => (g.choices || []).forEach((c) => {
    if (want.has(c.id)) chosen.push({ groupId: g.id, group: g.name, id: c.id, name: c.name, price: Number(c.price) || 0 });
  }));
  return chosen.length === want.size ? chosen : null;
}

/** Most choices a group allows (0 or missing means "any number"). */
export const groupMax = (g) => (g.max > 0 ? g.max : (g.choices || []).length);

/** Groups whose rules the chosen ids break: [{ group, text }] */
export function optionProblems(product, ids = []) {
  const out = [];
  (product.optionGroups || []).forEach((g) => {
    const n = (g.choices || []).filter((c) => ids.includes(c.id)).length;
    const min = g.min || 0;
    if (n < min) out.push({ group: g, text: min === 1 ? `Choose ${g.name}.` : `Choose at least ${min} for ${g.name}.` });
    else if (n > groupMax(g)) out.push({ group: g, text: `Choose up to ${groupMax(g)} for ${g.name}.` });
  });
  return out;
}

/** Product price plus the prices of its chosen options. */
export const unitPrice = (product, chosen = []) => product.price + chosen.reduce((s, c) => s + c.price, 0);

/** Promo discount: percent codes are rounded down and capped; nothing below the code's minimum order. */
export function discountFor(promo, subtotal) {
  if (!promo || subtotal <= 0) return 0;
  if (promo.minOrder && subtotal < promo.minOrder) return 0;
  let d = promo.type === 'percent' ? Math.floor((subtotal * (Number(promo.amount) || 0)) / 100) : Number(promo.amount) || 0;
  if (promo.type === 'percent' && promo.maxDiscount > 0) d = Math.min(d, promo.maxDiscount);
  return Math.max(0, Math.min(d, subtotal));
}

/** Group basket lines by store: [{ vendor, lines, subtotal }] */
export function groupByVendor(lines, vendorById) {
  const groups = new Map();
  lines.forEach((l) => {
    const vid = l.product.vendorId;
    if (!groups.has(vid)) groups.set(vid, { vendor: vendorById(vid), lines: [], subtotal: 0 });
    const g = groups.get(vid);
    g.lines.push(l);
    g.subtotal += l.unit * l.qty;
  });
  return [...groups.values()].filter((g) => g.vendor);
}

export function totals({ groups, mode, promo, tip = 0 }) {
  const subtotal = groups.reduce((s, g) => s + g.subtotal, 0);
  const deliveryFee = mode === 'pickup' ? 0 : groups.reduce((s, g) => s + feeFor(g.vendor, g.subtotal), 0);
  const discount = discountFor(promo, subtotal);
  const realTip = mode === 'pickup' ? 0 : tip;
  return { subtotal, deliveryFee, discount, tip: realTip, total: Math.max(0, subtotal - discount + deliveryFee + realTip) };
}

/** Stores whose delivery minimum isn't met (pickup has no minimum). */
export const shortfalls = (groups, mode) => (mode === 'pickup' ? [] : groups
  .filter((g) => g.subtotal < g.vendor.minOrder)
  .map((g) => ({ vendor: g.vendor, short: g.vendor.minOrder - g.subtotal })));

/** Closed stores or sold-out items stop checkout. */
export function basketProblems(lines, vendorById) {
  const out = new Set();
  lines.forEach((l) => {
    const v = vendorById(l.product.vendorId);
    if (!l.product.available) out.add(`${l.product.name} is sold out. Remove it to continue.`);
    else if (v && !v.isOpen) out.add(`${v.name} is closed right now. Remove its items to continue.`);
  });
  return [...out];
}
