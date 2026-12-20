import { useCallback, useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { isActive } from '../../lib/data.js';
import { rs } from '../../lib/format.js';
import usePolling from '../../lib/usePolling.js';
import { useUI } from '../../context/UIContext.jsx';
import { EmptyState } from '../Common.jsx';
import DashOrderCard from '../DashOrderCard.jsx';
import PortalModal from './PortalModal.jsx';

const REASONS = ['Too busy right now', 'Some items are sold out', 'We are closing soon', 'Cannot deliver to this address'];
const COLUMNS = [
  { key: 'new', title: 'New', icon: 'bi-bell-fill', statuses: ['placed'], empty: 'New orders appear here with a sound.' },
  { key: 'prep', title: 'Preparing', icon: 'bi-fire', statuses: ['accepted', 'preparing'], empty: 'Accepted orders you are making.' },
  { key: 'out', title: 'Ready / On the way', icon: 'bi-bicycle', statuses: ['ready', 'on_the_way'], empty: 'Orders waiting for pickup or out with a rider.' },
];

function RejectDialog({ order, onClose, onConfirm }) {
  const [reason, setReason] = useState(REASONS[0]);
  const [other, setOther] = useState('');
  const [busy, setBusy] = useState(false);
  const note = reason === 'other' ? other.trim() : reason;
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true);
    try { await onConfirm(note || 'Store could not take the order'); } finally { setBusy(false); }
  };
  return (
    <PortalModal title={`Reject order ${order.id}?`} onClose={onClose} size="" labelId="rejTitle"
      footer={<>
        <button type="button" className="btn btn-link text-body" onClick={onClose}>Keep order</button>
        <button type="submit" form="rejectForm" className="btn btn-danger btn-lg" disabled={busy || (reason === 'other' && !other.trim())}>
          {busy ? 'Rejecting…' : 'Reject order'}
        </button>
      </>}>
      <form id="rejectForm" onSubmit={submit}>
        <p className="mb-2">The customer will see this reason. Choose one:</p>
        <fieldset>
          <legend className="visually-hidden">Reason</legend>
          {REASONS.map((r) => (
            <label key={r} className="reason-opt">
              <input type="radio" name="rejReason" value={r} checked={reason === r} onChange={() => setReason(r)} /> <span>{r}</span>
            </label>
          ))}
          <label className="reason-opt">
            <input type="radio" name="rejReason" value="other" checked={reason === 'other'} onChange={() => setReason('other')} /> <span>Other reason</span>
          </label>
        </fieldset>
        {reason === 'other' && (
          <div className="mt-2">
            <label htmlFor="rejOther" className="form-label">Write the reason</label>
            <input id="rejOther" className="form-control" maxLength={140} value={other} onChange={(e) => setOther(e.target.value)} autoFocus />
          </div>
        )}
      </form>
    </PortalModal>
  );
}

/** Orders tab: three columns New → Preparing → Ready/On the way, plus today's finished orders. */
export default function OrdersBoard({ orders, onStatus, refresh, freshIds }) {
  const { toast, toastError } = useUI();
  const [riders, setRiders] = useState(null);
  const [rejecting, setRejecting] = useState(null);
  const [showPast, setShowPast] = useState(false);
  const active = orders.filter(isActive);
  const needRiders = active.some((o) => o.mode === 'delivery');

  const loadRiders = useCallback(async () => {
    try { setRiders((await api('/orders/riders/available')).riders); } catch { setRiders((r) => r || []); }
  }, []);
  useEffect(() => { if (needRiders) loadRiders(); }, [needRiders, loadRiders]);
  usePolling(loadRiders, 30000, needRiders);

  const assign = async (o, riderId) => {
    try {
      await api(`/orders/${encodeURIComponent(o.id)}/assign`, { method: 'POST', body: { riderId } });
      const r = riders?.find((x) => x.id === riderId);
      toast(riderId ? `${r?.name || 'Rider'} will deliver ${o.id}` : `Rider removed from ${o.id}`, { icon: 'bi-scooter', type: 'ok' });
      await Promise.all([refresh(), loadRiders()]);
    } catch (e) { toastError(e); }
  };

  const today = new Date().toDateString();
  const past = orders.filter((o) => !isActive(o) && new Date(o.createdAt).toDateString() === today);
  const older = orders.filter((o) => !isActive(o) && new Date(o.createdAt).toDateString() !== today).slice(0, 30);
  const doneToday = past.filter((o) => ['delivered', 'collected'].includes(o.status));

  const card = (o) => (
    <DashOrderCard key={o.id} order={o} onStatus={onStatus} printable isNew={freshIds?.has(o.id)}
      riders={riders} onAssign={assign} onReject={setRejecting} />
  );

  return (
    <>
      <div className="stat-row portal-stats">
        <div className="stat"><strong>{active.length}</strong><span>Active orders</span></div>
        <div className="stat"><strong>{doneToday.length}</strong><span>Completed today</span></div>
        <div className="stat"><strong>{rs(doneToday.reduce((t, o) => t + (o.subtotal || 0), 0))}</strong><span>Sales today</span></div>
      </div>

      {active.length === 0 ? (
        <EmptyState title="No active orders" text="Keep this page open. New orders appear here with a sound." />
      ) : (
        <div className="order-board">
          {COLUMNS.map((c) => {
            const list = active.filter((o) => c.statuses.includes(o.status));
            return (
              <section key={c.key} className={`board-col col-${c.key}`} aria-labelledby={`col-${c.key}`}>
                <h2 className="board-title" id={`col-${c.key}`}><i className={`bi ${c.icon}`} aria-hidden="true" /> {c.title} <span className="seg-count">{list.length}</span></h2>
                {list.length ? list.map(card) : <p className="board-empty">{c.empty}</p>}
              </section>
            );
          })}
        </div>
      )}

      <div className="mt-4">
        <button type="button" className="btn btn-outline-dark" aria-expanded={showPast} onClick={() => setShowPast(!showPast)}>
          <i className={`bi ${showPast ? 'bi-chevron-up' : 'bi-clock-history'}`} aria-hidden="true" /> {showPast ? 'Hide past orders' : `Past orders (${past.length} today)`}
        </button>
        {showPast && (
          <div className="mt-3">
            {past.length + older.length === 0 ? <p className="text-body-secondary">No finished orders yet.</p> : (
              <div className="dash-grid">{[...past, ...older].map((o) => <DashOrderCard key={o.id} order={o} onStatus={onStatus} />)}</div>
            )}
          </div>
        )}
      </div>

      {rejecting && (
        <RejectDialog order={rejecting} onClose={() => setRejecting(null)}
          onConfirm={async (note) => { const ok = await onStatus(rejecting, 'rejected', { note, confirmed: true }); if (ok !== false) setRejecting(null); }} />
      )}
    </>
  );
}
