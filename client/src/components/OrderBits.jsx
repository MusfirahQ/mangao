import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ORDER_FLOW, STATUS_LABEL, isActive, statusClass } from '../lib/data.js';
import { rs, fmtDate } from '../lib/format.js';
import { api } from '../lib/api.js';
import { useCatalog } from '../context/CatalogContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { useUI } from '../context/UIContext.jsx';
import { useOrders } from '../context/OrdersContext.jsx';
import { reorderInto } from '../lib/reorder.js';
import { VendorLogo } from './Common.jsx';

/** "Large, Extra cheese" from an order line's options */
export const orderOptionsText = (i) => (i.options || []).map((o) => o.name).join(', ');
export const itemsSummary = (o) => o.items.map((i) => `${i.qty}× ${i.name}${i.options?.length ? ` (${orderOptionsText(i)})` : ''}`).join(', ');

/** Stars (chosen once), plus an optional written review that can be edited later. */
export function RateRow({ order, withReview = false }) {
  const { upsert } = useOrders();
  const { toast, toastError } = useUI();
  const [text, setText] = useState(order.review || '');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const rated = Boolean(order.rating);
  const rate = async (n) => {
    try {
      const res = await api(`/orders/${encodeURIComponent(order.id)}/rate`, { method: 'POST', body: { stars: n } });
      upsert(res.order);
      toast(`Thanks! You rated ${order.storeName} ${n} out of 5`, { icon: 'bi-star-fill' });
    } catch (err) { toastError(err); }
  };
  const saveReview = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await api(`/orders/${encodeURIComponent(order.id)}/rate`, { method: 'POST', body: { stars: order.rating, review: text.trim() } });
      upsert(res.order);
      setEditing(false);
      toast(text.trim() ? 'Thanks for your review' : 'Review removed', { icon: 'bi-chat-square-heart' });
    } catch (err) { toastError(err); } finally { setBusy(false); }
  };
  const stars = (
    <div className="rate-row" role="group" aria-label={rated ? `You rated this ${order.rating} out of 5` : 'Rate this order'}>
      {[1, 2, 3, 4, 5].map((n) => (rated
        ? <span key={n} className={`rate-star ${n <= order.rating ? 'on' : ''}`} aria-hidden="true"><i className="bi bi-star-fill" /></span>
        : (
          <button key={n} type="button" aria-label={`Rate ${n} out of 5`} onClick={() => rate(n)}>
            <i className="bi bi-star-fill" aria-hidden="true" />
          </button>
        )))}
    </div>
  );
  if (!withReview || !rated) return stars;
  const formId = `rv-${order.id}`;
  return (
    <div className="review-box">
      {stars}
      {order.review && !editing ? (
        <div className="review-own">
          <p className="mb-1">“{order.review}”</p>
          <button type="button" className="btn btn-link btn-sm p-0" onClick={() => { setText(order.review); setEditing(true); }}>Edit review</button>
        </div>
      ) : (
        <form className="review-form" noValidate onSubmit={saveReview}>
          <label htmlFor={formId} className="form-label">Tell others about it <span className="opt">optional</span></label>
          <textarea id={formId} className="form-control" rows={3} maxLength={500} value={text} aria-describedby={`${formId}-n`}
            placeholder="What did you like? Was anything missing?" onChange={(e) => setText(e.target.value)} />
          <div className="d-flex justify-content-between align-items-center mt-2 gap-2">
            <span className="form-text m-0" id={`${formId}-n`}>{text.length} / 500</span>
            <span className="d-flex gap-2">
              {editing && <button type="button" className="btn btn-link btn-sm text-body" onClick={() => setEditing(false)}>Cancel</button>}
              <button type="submit" className="btn btn-dark btn-sm" disabled={busy || (!text.trim() && !order.review)}>{busy ? 'Saving…' : 'Save'}</button>
            </span>
          </div>
        </form>
      )}
      {order.reviewReply && (
        <div className="review-reply">
          <strong>Reply from {order.storeName}</strong>
          <p className="mb-0">{order.reviewReply}</p>
        </div>
      )}
    </div>
  );
}

export function useReorder() {
  const cart = useCart();
  const { productById, vendorById } = useCatalog();
  const { toast, openCart } = useUI();
  return (o) => reorderInto(o, { cart, productById, vendorById, toast, openCart });
}

export function OrderCard({ order: o }) {
  const { vendorById } = useCatalog();
  const reorder = useReorder();
  const v = vendorById(o.storeId);
  const active = isActive(o);
  const flow = ORDER_FLOW[o.mode];
  return (
    <article className="order-card">
      <div className="order-top">
        <div className="order-vendors">
          <span className="logo-stack">{v && <VendorLogo vendor={v} />}</span>
          <div><p className="order-title">{o.storeName}</p><span className="order-meta">{o.id} · {fmtDate(o.createdAt)} · {o.mode === 'pickup' ? 'Pickup' : 'Delivery'}</span></div>
        </div>
        <span className={`status-tag ${statusClass(o.status)}`}>{STATUS_LABEL[o.status] || o.status}</span>
      </div>
      <p className="order-items">{itemsSummary(o)}</p>
      {active && <div className="mini-progress" aria-hidden="true"><span style={{ width: `${((flow.indexOf(o.status) + 1) / flow.length) * 100}%` }} /></div>}
      <div className="order-actions mt-3">
        <span className="order-total">{rs(o.total)}</span>
        <div className="btns">
          {['delivered', 'collected'].includes(o.status) && <RateRow order={o} />}
          <Link to={`/track/${o.id}`} className={`btn btn-sm ${active ? 'btn-dark' : 'btn-outline-dark'}`}>{active ? <><i className="bi bi-geo" aria-hidden="true" />Track</> : 'Details'}</Link>
          {!active && <button type="button" className="btn btn-sm btn-outline-dark" onClick={() => reorder(o)}><i className="bi bi-arrow-repeat" aria-hidden="true" />Reorder</button>}
          <Link to={`/help?order=${o.id}`} className="btn btn-sm btn-outline-dark">Get help</Link>
        </div>
      </div>
    </article>
  );
}
