import { useMemo, useState } from 'react';
import { STATUS_LABEL, isActive } from '../../lib/data.js';
import { api } from '../../lib/api.js';
import { useUI } from '../../context/UIContext.jsx';
import { EmptyState } from '../Common.jsx';
import DashOrderCard from '../DashOrderCard.jsx';

const ASSIGNABLE = ['accepted', 'preparing', 'on_the_way'];

/** Rider picker for one delivery order. `riders` comes from GET /orders/riders/available. */
export function AssignRider({ order, riders, refresh }) {
  const { toast, toastError } = useUI();
  const [busy, setBusy] = useState(false);
  if (order.mode !== 'delivery' || !ASSIGNABLE.includes(order.status)) return null;
  const current = order.assignedRider?.id || '';
  const change = async (e) => {
    const riderId = e.target.value || null;
    setBusy(true);
    try {
      await api(`/orders/${encodeURIComponent(order.id)}/assign`, { method: 'POST', body: { riderId } });
      const r = riders.find((x) => x.id === riderId);
      toast(riderId ? `${order.id}: given to ${r?.name || 'rider'}` : `${order.id}: rider removed`, { icon: 'bi-bicycle', type: 'ok' });
      await refresh();
    } catch (err) { toastError(err); } finally { setBusy(false); }
  };
  const list = current && !riders.some((r) => r.id === current) ? [{ id: current, name: order.assignedRider.name, online: false, activeOrders: 0 }, ...riders] : riders;
  return (
    <span className="adm-assign">
      <label className="visually-hidden" htmlFor={`as-${order.id}`}>Rider for order {order.id}</label>
      <select id={`as-${order.id}`} className="form-select form-select-sm" value={current} disabled={busy} onChange={change}>
        <option value="">{list.length ? 'No rider yet' : 'No riders added'}</option>
        {list.map((r) => (
          <option key={r.id} value={r.id}>{r.online ? '● ' : '○ '}{r.name}{r.vehicle ? ` · ${r.vehicle}` : ''}{r.activeOrders ? ` · ${r.activeOrders} active` : ''}</option>
        ))}
      </select>
    </span>
  );
}

/** One order card with admin extras: rider picker and Cancel. */
export function AdminOrderCard({ order, riders, onStatus, refresh }) {
  return (
    <DashOrderCard order={order} showStore onStatus={onStatus}
      extra={isActive(order) ? (
        <>
          <AssignRider order={order} riders={riders} refresh={refresh} />
          <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => onStatus(order, 'cancelled')}>Cancel</button>
        </>
      ) : null} />
  );
}

const digits = (v) => String(v || '').replace(/\D/g, '');

export default function OrdersTab({ orders, stores, riders, onStatus, refresh }) {
  const [status, setStatus] = useState('active');
  const [store, setStore] = useState('');
  const [q, setQ] = useState('');
  const list = useMemo(() => {
    const term = q.trim().toLowerCase();
    const termDigits = digits(term).replace(/^92/, '').replace(/^0/, '');
    return orders.filter((o) => {
      if (status === 'active' && !isActive(o)) return false;
      if (status !== 'active' && status !== 'all' && o.status !== status) return false;
      if (store && o.storeId !== store) return false;
      if (!term) return true;
      if (String(o.id).toLowerCase().includes(term)) return true;
      return termDigits.length >= 4 && digits(o.contact?.phone).includes(termDigits);
    });
  }, [orders, status, store, q]);

  return (
    <>
      <div className="adm-filters panel">
        <div>
          <label className="form-label small" htmlFor="ofStatus">Status</label>
          <select id="ofStatus" className="form-select" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="active">Active (not finished)</option>
            <option value="all">All statuses</option>
            {Object.entries(STATUS_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </div>
        <div>
          <label className="form-label small" htmlFor="ofStore">Store</label>
          <select id="ofStore" className="form-select" value={store} onChange={(e) => setStore(e.target.value)}>
            <option value="">All stores</option>
            {stores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
        <div className="adm-filter-grow">
          <label className="form-label small" htmlFor="ofSearch">Order number or customer phone</label>
          <input id="ofSearch" type="search" className="form-control" placeholder="e.g. MG-1234 or 0300 1234567" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      <p className="small text-body-secondary" aria-live="polite">Showing {list.length} of the latest {orders.length} orders.</p>
      {list.length
        ? <div className="dash-grid">{list.map((o) => <AdminOrderCard key={o.id} order={o} riders={riders} onStatus={onStatus} refresh={refresh} />)}</div>
        : <EmptyState title="No orders match" text="Try another status, store or search." />}
    </>
  );
}
