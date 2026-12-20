import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ORDER_FLOW, STATUS_LABEL, NEXT_ACTION, statusClass } from '../lib/data.js';
import { rs, fmtDate, fmtTime, agoText } from '../lib/format.js';
import { esc } from '../lib/escape.js';
import { useUI } from '../context/UIContext.jsx';

// Short, clear button words for the next step
const STEP_LABEL = {
  accepted: 'Accept order', preparing: 'Start preparing', ready: 'Ready for pickup', on_the_way: 'Out for delivery',
  delivered: 'Delivered', collected: 'Collected', rejected: 'Reject',
};
const STEP_ICON = { accepted: 'bi-check2-circle', preparing: 'bi-fire', ready: 'bi-bag-check', on_the_way: 'bi-bicycle', delivered: 'bi-house-check', collected: 'bi-hand-thumbs-up' };
export const ASSIGNABLE = ['accepted', 'preparing', 'on_the_way'];

export const optionText = (i) => (i.options || []).map((op) => op.name).filter(Boolean).join(', ');
const itemCount = (o) => o.items.reduce((t, i) => t + i.qty, 0);

/** Opens a simple kitchen ticket in a new window and prints it. */
export function printTicket(o) {
  const w = window.open('', '_blank', 'width=380,height=640');
  if (!w) return false;
  const rows = o.items.map((i) => `<tr><td class="q">${i.qty}×</td><td>${esc(i.name)}${optionText(i) ? `<div class="op">${esc(optionText(i))}</div>` : ''}</td></tr>`).join('');
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Order ${esc(o.id)}</title><style>
    body{font:14px/1.35 system-ui,sans-serif;margin:12px;color:#000}h1{font-size:22px;margin:0}h2{font-size:15px;margin:10px 0 4px}
    table{width:100%;border-collapse:collapse}td{padding:4px 0;vertical-align:top;border-bottom:1px dashed #999}.q{width:40px;font-weight:700;font-size:16px}
    .op{font-size:12px}.big{font-size:18px;font-weight:700}.muted{color:#444;font-size:12px}
  </style></head><body>
    <h1>${esc(o.id)}</h1>
    <div class="muted">${esc(fmtDate(o.createdAt))} · ${o.mode === 'pickup' ? 'PICKUP' : 'DELIVERY'}</div>
    <h2>Items (${itemCount(o)})</h2><table>${rows}</table>
    ${o.notes ? `<h2>Note</h2><div>${esc(o.notes)}</div>` : ''}
    <h2>Customer</h2><div>${esc(o.contact?.name)} · ${esc(o.contact?.phone)}</div>
    ${o.mode === 'delivery' ? `<div>${esc(o.address)}</div>${o.landmark ? `<div>Near: ${esc(o.landmark)}</div>` : ''}` : ''}
    <p class="big">Total ${esc(rs(o.total))} · ${esc(o.payment || '')}</p>
    <script>window.onload=function(){window.print();setTimeout(function(){window.close()},300)}<\/script>
  </body></html>`);
  w.document.close();
  return true;
}

/** Rider dropdown for delivery orders. `riders` from GET /orders/riders/available. */
function RiderSelect({ order: o, riders, onAssign }) {
  const [busy, setBusy] = useState(false);
  const change = async (e) => {
    setBusy(true);
    try { await onAssign(o, e.target.value || null); } finally { setBusy(false); }
  };
  const current = o.assignedRider?.id || '';
  const list = riders || [];
  return (
    <div className="assign-rider">
      <label htmlFor={`ar-${o.id}`} className="form-label small mb-1"><i className="bi bi-scooter" aria-hidden="true" /> Rider</label>
      <select id={`ar-${o.id}`} className="form-select form-select-sm" value={current} disabled={busy} onChange={change}>
        <option value="">{current ? 'Remove rider' : list.length ? 'Choose a rider…' : 'No Mangao riders yet'}</option>
        {current && !list.some((r) => r.id === current) && <option value={current}>{o.assignedRider.name}</option>}
        {list.map((r) => (
          <option key={r.id} value={r.id}>
            {r.online ? '🟢' : '⚪'} {r.name}{r.vehicle ? ` (${r.vehicle})` : ''} · {r.activeOrders ? `${r.activeOrders} active` : 'free'}{r.online ? '' : ' · offline'}
          </option>
        ))}
      </select>
    </div>
  );
}

/**
 * One order as a store owner or admin sees it, with one big button for its next step.
 * Optional: `riders` + `onAssign(order, riderId|null)` shows a rider picker for delivery orders;
 * `onReject(order)` replaces the default decline; `printable` shows a Print button; `isNew` highlights it.
 */
export default function DashOrderCard({ order: o, showStore = false, onStatus, extra = null, riders = null, onAssign = null, onReject = null, printable = false, isNew = false }) {
  const { toast } = useUI();
  const flow = ORDER_FLOW[o.mode] || ORDER_FLOW.delivery;
  const actions = (NEXT_ACTION[o.status] || []).filter(([s]) => s === 'rejected' || flow.includes(s));
  const forward = actions.filter(([s]) => s !== 'rejected');
  const canReject = actions.some(([s]) => s === 'rejected');
  const [busy, setBusy] = useState('');
  const run = async (s) => {
    setBusy(s);
    try { await onStatus(o, s); } finally { setBusy(''); }
  };
  const riderUrl = o.riderToken ? `${window.location.origin}/rider/${o.riderToken}` : '';
  const copy = async () => {
    try { await navigator.clipboard.writeText(riderUrl); toast('Rider link copied — send it to the rider', { icon: 'bi-link-45deg' }); } catch { window.prompt('Copy this rider link', riderUrl); }
  };
  const cash = o.payment === 'Cash';
  const placedAt = o.createdAt ? `${fmtTime(o.createdAt)} · ${agoText(o.createdAt)}` : '';

  return (
    <article className={`order-card dash-order ${isNew ? 'is-new' : ''} st-${o.status}`} aria-label={`Order ${o.id}`}>
      <div className="order-top">
        <div>
          <p className="order-title">{o.id}{showStore && ` · ${o.storeName}`}</p>
          <span className="order-meta">
            <span className={`mode-pill ${o.mode}`}><i className={`bi ${o.mode === 'pickup' ? 'bi-bag' : 'bi-bicycle'}`} aria-hidden="true" /> {o.mode === 'pickup' ? 'Pickup' : 'Delivery'}</span>
            {' '}{placedAt || fmtDate(o.createdAt)}{o.when && o.when !== 'As soon as possible' ? ` · ${o.when}` : ''}
          </span>
        </div>
        <span className={`status-tag ${statusClass(o.status)}`}>{STATUS_LABEL[o.status]}</span>
      </div>

      <ul className="dash-items">
        {o.items.map((i, n) => (
          <li key={`${i.productId}-${n}`}>
            <strong>{i.qty}×</strong> {i.name}
            {optionText(i) && <span className="dash-opts">{optionText(i)}</span>}
          </li>
        ))}
      </ul>
      {o.notes && <p className="dash-note"><i className="bi bi-sticky" aria-hidden="true" /> {o.notes}</p>}

      <div className="dash-cust">
        <p className="mb-1"><i className="bi bi-person" aria-hidden="true" /> <strong>{o.contact?.name}</strong>
          {o.contact?.phone && <> · <a href={`tel:${o.contact.phone}`} className="tel-link"><i className="bi bi-telephone" aria-hidden="true" /> {o.contact.phone}</a></>}
        </p>
        {o.mode === 'delivery' && <p className="mb-1"><i className="bi bi-geo-alt" aria-hidden="true" /> {o.address}</p>}
        {o.mode === 'delivery' && o.landmark && <p className="mb-1"><i className="bi bi-signpost" aria-hidden="true" /> Near {o.landmark}</p>}
        {o.riderNote && <p className="mb-1"><i className="bi bi-chat-left-text" aria-hidden="true" /> Rider note: {o.riderNote}</p>}
        {o.pickupNote && o.mode === 'pickup' && <p className="mb-1"><i className="bi bi-chat-left-text" aria-hidden="true" /> {o.pickupNote}</p>}
      </div>

      {o.assignedRider && (
        <p className="dash-rider"><i className="bi bi-scooter" aria-hidden="true" /> Rider: <strong>{o.assignedRider.name}</strong>
          {o.assignedRider.phone && <> · <a href={`tel:${o.assignedRider.phone}`}>{o.assignedRider.phone}</a></>}
          {o.rider?.at && o.status === 'on_the_way' && <span className="text-body-secondary"> · location {agoText(o.rider.at)}</span>}
        </p>
      )}
      {riders && onAssign && o.mode === 'delivery' && ASSIGNABLE.includes(o.status) && <RiderSelect order={o} riders={riders} onAssign={onAssign} />}

      {o.status === 'on_the_way' && o.riderToken && !o.assignedRider && (
        <div className="rider-link-box">
          <span><i className="bi bi-geo-alt-fill" aria-hidden="true" /> {o.rider ? `Rider sharing location · ${agoText(o.rider.at)}` : 'Rider location not shared yet'}</span>
          <span className="d-flex gap-1 flex-wrap">
            <button type="button" className="btn btn-sm btn-outline-dark" onClick={copy}><i className="bi bi-link-45deg" aria-hidden="true" />Copy rider link</button>
            <Link className="btn btn-sm btn-outline-dark" to={`/rider/${o.riderToken}`} target="_blank" rel="noopener"><i className="bi bi-phone" aria-hidden="true" />Open rider page</Link>
          </span>
        </div>
      )}

      <div className="dash-money">
        {cash && !['cancelled', 'rejected'].includes(o.status)
          ? <span className="cash-due"><i className="bi bi-cash-coin" aria-hidden="true" /> {o.mode === 'pickup' ? 'Customer pays' : 'Cash to collect'} <strong>{rs(o.total)}</strong></span>
          : <span className="order-total">{rs(o.total)} <small className="text-body-secondary fw-normal">{o.payment}</small></span>}
        {o.tip > 0 && <span className="small text-body-secondary">incl. tip {rs(o.tip)}</span>}
      </div>

      {(forward.length > 0 || canReject || extra || printable) && (
        <div className="dash-actions">
          {forward.map(([s, label]) => (
            <button key={s} type="button" className="btn btn-mango btn-lg dash-next" disabled={Boolean(busy)} onClick={() => run(s)}>
              {busy === s ? <span className="spinner-border spinner-border-sm" aria-hidden="true" /> : <i className={`bi ${STEP_ICON[s] || 'bi-arrow-right'}`} aria-hidden="true" />}
              {' '}{STEP_LABEL[s] || label}
            </button>
          ))}
          <div className="dash-secondary">
            {canReject && (
              <button type="button" className="btn btn-outline-danger" disabled={Boolean(busy)} onClick={() => (onReject ? onReject(o) : run('rejected'))}>
                <i className="bi bi-x-circle" aria-hidden="true" /> Reject
              </button>
            )}
            {printable && (
              <button type="button" className="btn btn-outline-dark" onClick={() => { if (!printTicket(o)) toast('Allow pop-ups to print tickets', { icon: 'bi-printer' }); }}>
                <i className="bi bi-printer" aria-hidden="true" /> Print
              </button>
            )}
            {extra}
          </div>
        </div>
      )}
    </article>
  );
}
