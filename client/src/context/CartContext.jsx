import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { useCatalog } from './CatalogContext.jsx';
import { useSettings } from './SettingsContext.jsx';
import { groupByVendor, totals, shortfalls, basketProblems, lineKey, resolveOptions, unitPrice } from '../lib/pricing.js';

// The basket lives on this device (localStorage) until the order is placed.
// Each line is { key, productId, qty, options: [choiceId] }; key = productId + '|' + sorted choice ids.
const KEY = 'mangao.cart';
const CartContext = createContext(null);

/** Older saved baskets had { productId, qty } only: give them a key and an empty options list. */
function cleanLine(l) {
  if (!l || typeof l.productId !== 'string' || !Number.isInteger(l.qty) || l.qty <= 0) return null;
  const options = Array.isArray(l.options) ? l.options.filter((o) => typeof o === 'string') : [];
  return { key: lineKey(l.productId, options), productId: l.productId, qty: Math.min(99, l.qty), options };
}

/** Joins lines that ended up with the same key. */
function mergeLines(list) {
  const out = [];
  list.forEach((l) => {
    const same = out.find((x) => x.key === l.key);
    if (same) same.qty = Math.min(99, same.qty + l.qty); else out.push({ ...l });
  });
  return out;
}

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY)) || {};
    return {
      items: Array.isArray(saved.items) ? mergeLines(saved.items.map(cleanLine).filter(Boolean)) : [],
      promo: saved.promo && typeof saved.promo.code === 'string' ? saved.promo : null,
      addressId: saved.addressId || null,
    };
  } catch {
    return { items: [], promo: null, addressId: null };
  }
}

export function CartProvider({ children }) {
  const { productById, vendorById, status } = useCatalog();
  const { settings } = useSettings();
  const [cart, setCart] = useState(load);
  const [mode, setMode] = useState(settings.defaultMode === 'pickup' ? 'pickup' : 'delivery');
  const [tip, setTip] = useState(null);

  useEffect(() => { try { localStorage.setItem(KEY, JSON.stringify(cart)); } catch { /* blocked */ } }, [cart]);

  // once the catalog has loaded, drop lines for products (or chosen options) that no longer exist
  useEffect(() => {
    if (status !== 'ready') return;
    setCart((c) => {
      const items = c.items.filter((l) => { const p = productById(l.productId); return p && resolveOptions(p, l.options); });
      return items.length === c.items.length ? c : { ...c, items };
    });
  }, [status, productById]);

  // lines with their product, chosen options and unit price (product price + options)
  const lines = useMemo(() => cart.items.map((l) => {
    const product = productById(l.productId);
    const chosen = product && resolveOptions(product, l.options);
    return product && chosen ? { ...l, product, chosen, unit: unitPrice(product, chosen) } : null;
  }).filter(Boolean), [cart.items, productById]);
  const groups = useMemo(() => groupByVendor(lines, vendorById), [lines, vendorById]);
  const currentTip = mode === 'pickup' ? 0 : (tip ?? Number(settings.defaultTip) ?? 0);

  /** Change the quantity of one line (0 removes it). */
  const setQty = (key, qty) => setCart((c) => {
    const items = qty > 0
      ? c.items.map((l) => (l.key === key ? { ...l, qty: Math.min(99, qty) } : l))
      : c.items.filter((l) => l.key !== key);
    return { ...c, items, promo: items.length ? c.promo : null };
  });

  const value = {
    items: cart.items, lines, groups, mode, setMode, promo: cart.promo, tip: currentTip, setTip,
    addressId: cart.addressId, setAddressId: (addressId) => setCart((c) => ({ ...c, addressId })),
    count: cart.items.reduce((s, l) => s + l.qty, 0),
    /** All of a product's lines added up (any options). */
    qtyOf: (pid) => cart.items.reduce((s, l) => s + (l.productId === pid ? l.qty : 0), 0),
    /** Quantity of one exact line. */
    qtyOfKey: (key) => cart.items.find((l) => l.key === key)?.qty || 0,
    add: (pid, qty = 1, options = []) => setCart((c) => {
      const key = lineKey(pid, options);
      const items = c.items.map((l) => ({ ...l }));
      const line = items.find((l) => l.key === key);
      if (line) line.qty = Math.min(99, line.qty + qty);
      else items.push({ key, productId: pid, qty: Math.min(99, qty), options: [...options].sort() });
      return { ...c, items };
    }),
    setQty,
    remove: (key) => setQty(key, 0),
    clear: () => setCart((c) => ({ ...c, items: [], promo: null })),
    setPromo: (promo) => setCart((c) => ({ ...c, promo })),
    totals: (withTip = false) => totals({ groups, mode, promo: cart.promo, tip: withTip ? currentTip : 0 }),
    shortfalls: shortfalls(groups, mode),
    problems: basketProblems(lines, vendorById),
  };
  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export const useCart = () => useContext(CartContext);
