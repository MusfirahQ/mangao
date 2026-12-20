import ModeToggle from './ModeToggle.jsx';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { rs, addrText } from '../lib/format.js';
import { lineKey, resolveOptions, unitPrice, optionProblems, groupMax } from '../lib/pricing.js';
import { useUI } from '../context/UIContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { useCatalog } from '../context/CatalogContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { ImgTile } from './Common.jsx';
import { categoryLabel } from './ProductParts.jsx';

function Modal({ onClose, labelledBy, size = '', children, className = '' }) {
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; };
  }, [onClose]);
  return (
    <div className="modal d-block" role="dialog" aria-modal="true" aria-labelledby={labelledBy} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal-dialog modal-dialog-centered ${size}`}>
        <div className={`modal-content ${className}`}>{children}</div>
      </div>
    </div>
  );
}

/** One group of options: radios when only one can be picked, checkboxes otherwise */
function OptionGroup({ g, picked, onChange, showError }) {
  const max = groupMax(g);
  const required = (g.min || 0) >= 1;
  const single = max === 1;
  const n = g.choices.filter((c) => picked.includes(c.id)).length;
  const rule = single ? 'Choose 1' : g.min > 1 ? `Choose ${g.min}${max > g.min ? ` to ${max}` : ''}` : `Choose up to ${max}`;
  const missing = showError && n < (g.min || 0);
  const errId = `og-${g.id}-err`;
  const toggle = (id, on) => {
    const others = picked.filter((x) => !g.choices.some((c) => c.id === x));
    const mine = picked.filter((x) => g.choices.some((c) => c.id === x) && x !== id);
    onChange([...others, ...mine, ...(on ? [id] : [])]);
  };
  const price = (c) => (c.price > 0 ? `+ ${rs(c.price)}` : c.price < 0 ? `− ${rs(-c.price)}` : '');
  return (
    <fieldset className={`opt-group ${missing ? 'has-error' : ''}`} aria-describedby={missing ? errId : undefined}>
      <legend>
        <span className="opt-name">{g.name}</span>
        <span className={required ? 'req' : 'opt'}>{required ? 'Required' : 'Optional'}</span>
        <span className="opt-rule">{rule}</span>
      </legend>
      {missing && <p className="opt-err" id={errId}>{g.min === 1 ? 'Pick one to continue.' : `Pick at least ${g.min} to continue.`}</p>}
      {single && !required && (
        <label className="opt-choice">
          <input type="radio" name={`og-${g.id}`} checked={n === 0} onChange={() => onChange(picked.filter((x) => !g.choices.some((c) => c.id === x)))} />
          <span>None</span>
        </label>
      )}
      {g.choices.map((c) => {
        const on = picked.includes(c.id);
        return (
          <label className="opt-choice" key={c.id}>
            {single
              ? <input type="radio" name={`og-${g.id}`} checked={on}
                onChange={() => onChange([...picked.filter((x) => !g.choices.some((cc) => cc.id === x)), c.id])} />
              : <input type="checkbox" checked={on} disabled={!on && n >= max} onChange={(e) => toggle(c.id, e.target.checked)} />}
            <span>{c.name}</span>
            {price(c) && <span className="opt-price">{price(c)}</span>}
          </label>
        );
      })}
      {!single && n >= max && <p className="opt-note">You've picked the most for this.</p>}
    </fieldset>
  );
}

export function ProductModal() {
  const { productId, closeProduct, toast, openCart } = useUI();
  const { productById, vendorById } = useCatalog();
  const cart = useCart();
  const p = productId ? productById(productId) : null;
  const hasOptions = Boolean(p?.optionGroups?.length);
  const plainKey = p ? lineKey(p.id) : '';
  const inCart = p && !hasOptions ? cart.qtyOfKey(plainKey) : 0;
  const totalInCart = p ? cart.qtyOf(p.id) : 0;
  const [qty, setQty] = useState(1);
  const [picked, setPicked] = useState([]);
  const [tried, setTried] = useState(false);
  useEffect(() => { setQty(inCart || 1); setPicked([]); setTried(false); }, [productId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!p) return null;
  const v = vendorById(p.vendorId);
  const canAdd = p.available && v && v.isOpen;
  const chosen = resolveOptions(p, picked) || [];
  const unit = unitPrice(p, chosen);
  const problems = hasOptions ? optionProblems(p, picked) : [];
  const add = () => {
    if (hasOptions) {
      if (problems.length) { setTried(true); return; }
      cart.add(p.id, qty, picked);
      const extra = chosen.length ? ` (${chosen.map((c) => c.name).join(', ')})` : '';
      toast(`${p.name}${extra} added to basket`, { icon: 'bi-basket2-fill', action: { label: 'View basket', run: openCart } });
    } else if (inCart) { cart.setQty(plainKey, qty); toast(`${p.name}: quantity updated to ${qty}`); }
    else { cart.add(p.id, qty); toast(`${p.name} added to basket`, { icon: 'bi-basket2-fill' }); }
    closeProduct();
  };
  return (
    <Modal onClose={closeProduct} labelledBy="pmTitle" className="product-modal">
      <button type="button" className="btn-close-float" aria-label="Close" onClick={closeProduct}><i className="bi bi-x-lg" aria-hidden="true" /></button>
      <ImgTile image={p.image} listingId={p.id} cat={p.category} alt={p.name} />
      <div className="pm-body">
        {v && <Link className="p-vendor" to={`/store/${v.id}`} onClick={closeProduct}>{v.name} <span className="p-cat">{categoryLabel(p.category)}</span></Link>}
        <h2 className="h4 mt-1 mb-1" id="pmTitle">{p.name}</h2>
        <p className="text-body-secondary mb-2">{p.description}</p>
        <p className="p-price fs-5 mb-0">{rs(p.price)}</p>
        {hasOptions && totalInCart > 0 && <p className="tiny-note mb-0">{totalInCart} already in your basket. Each different choice goes in as its own line.</p>}
        {canAdd && hasOptions && (
          <div className="pm-options">
            {p.optionGroups.map((g) => (
              <OptionGroup key={g.id} g={g} picked={picked} showError={tried}
                onChange={setPicked} />
            ))}
          </div>
        )}
        {canAdd ? (
          <div className="pm-foot">
            <div className="stepper light" role="group" aria-label="Quantity">
              <button type="button" aria-label="Decrease quantity" disabled={qty <= 1} onClick={() => setQty(qty - 1)}><i className="bi bi-dash-lg" aria-hidden="true" /></button>
              <span className="qty" aria-live="polite">{qty}</span>
              <button type="button" aria-label="Increase quantity" onClick={() => setQty(Math.min(99, qty + 1))}><i className="bi bi-plus-lg" aria-hidden="true" /></button>
            </div>
            <button type="button" className="btn btn-mango" onClick={add} aria-disabled={problems.length > 0}
              aria-describedby={problems.length ? 'pmNeed' : undefined}>
              {inCart ? 'Update basket' : 'Add to basket'} · {rs(unit * qty)}
            </button>
          </div>
        ) : (
          <p className="min-warn mt-3"><i className="bi bi-x-circle" aria-hidden="true" /><span>{!p.available ? 'This item is sold out right now.' : `${v ? v.name : 'This place'} is closed right now.${v?.openText ? ` ${v.openText}.` : ''}`}</span></p>
        )}
        {canAdd && problems.length > 0 && <p className="tiny-note mb-0" id="pmNeed" aria-live="polite">{problems.map((x) => x.text).join(' ')}</p>}
      </div>
    </Modal>
  );
}

export function ConfirmDialog() {
  const { confirmState, closeConfirm } = useUI();
  if (!confirmState) return null;
  return (
    <Modal onClose={() => closeConfirm(false)} labelledBy="cmTitle" size="modal-sm">
      <div className="modal-body">
        <h2 className="h5" id="cmTitle">{confirmState.title}</h2>
        <p className="mb-0">{confirmState.text}</p>
      </div>
      <div className="modal-footer">
        <button type="button" className="btn btn-link text-body" onClick={() => closeConfirm(false)}>Cancel</button>
        <button type="button" className="btn btn-dark" onClick={() => closeConfirm(true)} autoFocus>{confirmState.confirmLabel || 'Confirm'}</button>
      </div>
    </Modal>
  );
}

const addrIcon = (label) => ({ Home: 'bi-house', Work: 'bi-briefcase', University: 'bi-mortarboard' }[label] || 'bi-geo-alt');

export function AddressModal() {
  const { addressOpen, setAddressOpen, toast } = useUI();
  const { user, addresses } = useAuth();
  const cart = useCart();
  if (!addressOpen) return null;
  const selected = addresses.find((a) => a.id === cart.addressId) || addresses.find((a) => a.isDefault) || addresses[0];
  const close = () => setAddressOpen(false);
  return (
    <Modal onClose={close} labelledBy="amTitle">
      <div className="modal-header">
        <h2 className="modal-title h5" id="amTitle">Order preferences</h2>
        <button type="button" className="btn-close" aria-label="Close" onClick={close} />
      </div>
      <div className="modal-body">
        <div className="mb-3"><ModeToggle /></div>
        {!user ? <p className="text-body-secondary mb-0">Log in to save delivery addresses.</p>
          : !addresses.length ? <p className="text-body-secondary mb-0">You have no saved addresses yet.</p>
            : <div role="radiogroup" aria-label="Saved addresses">{addresses.map((a) => (
              <label className="addr-opt" key={a.id}>
                <input type="radio" name="addrPick" checked={selected?.id === a.id}
                  onChange={() => { cart.setAddressId(a.id); close(); toast(`${cart.mode === 'pickup' ? 'Pickup near' : 'Delivering to'} ${a.label}${a.area ? `, ${a.area}` : ''}`, { icon: 'bi-geo-alt-fill' }); }} />
                <span><i className={`bi ${addrIcon(a.label)}`} aria-hidden="true" /><span><strong>{a.label}</strong><small>{addrText(a)}</small></span></span>
              </label>))}</div>}
        <Link to={user ? '/account' : '/login'} className="btn btn-outline-dark w-100 mt-3" onClick={close}>
          <i className="bi bi-plus-lg me-1" aria-hidden="true" />{user ? 'Add or manage addresses' : 'Log in'}
        </Link>
      </div>
    </Modal>
  );
}

export function Toasts() {
  const { toasts, dismiss, announcement } = useUI();
  return (
    <>
      <div className="toast-container position-fixed">
        {toasts.map((t) => (
          <div key={t.id} className={`m-toast ${t.type}`} role="status">
            <i className={`bi ${t.icon}`} aria-hidden="true" /><span>{t.text}</span>
            {t.action && <button type="button" className="t-action" onClick={() => { t.action.run(); dismiss(t.id); }}>{t.action.label}</button>}
            <button type="button" className="t-close" aria-label="Dismiss" onClick={() => dismiss(t.id)}><i className="bi bi-x-lg" aria-hidden="true" /></button>
          </div>
        ))}
      </div>
      <div className="visually-hidden" aria-live="polite" aria-atomic="true">{announcement}</div>
    </>
  );
}

export { addrIcon };
