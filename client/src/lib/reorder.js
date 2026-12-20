import { optionProblems } from './pricing.js';

/** Match an old order line's options ({ group, name }) to choice ids in the current menu. null = can't match. */
function matchOptions(product, options = []) {
  const ids = [];
  for (const o of options) {
    const g = (product.optionGroups || []).find((x) => x.name === o.group);
    const c = g && (g.choices || []).find((x) => x.name === o.name);
    if (!c) return null;
    ids.push(c.id);
  }
  return optionProblems(product, ids).length ? null : ids;
}

/** Put the items of a past order back in the basket (skipping anything no longer sold). */
export function reorderInto(order, { cart, productById, vendorById, toast, openCart }) {
  let added = 0;
  let skipped = 0;
  order.items.forEach((i) => {
    const p = productById(i.productId);
    const v = p && vendorById(p.vendorId);
    const options = p && matchOptions(p, i.options);
    if (p && p.available && v && v.isOpen && options) { cart.add(p.id, i.qty, options); added += i.qty; } else skipped += 1;
  });
  if (!added) { toast('These items are not available right now', { icon: 'bi-exclamation-circle', type: 'err' }); return; }
  toast(skipped ? `Added to basket. ${skipped} item(s) are no longer available.` : 'Items added to your basket', { icon: 'bi-arrow-repeat' });
  openCart();
}
