import { isActive } from '../../lib/data.js';
import { rs, fmtDate } from '../../lib/format.js';
import { VendorLogo, EmptyState } from '../Common.jsx';
import { AdminOrderCard } from './OrdersTab.jsx';

function Stat({ value, label, icon, onClick, alert }) {
  const body = (<><i className={`bi ${icon}`} aria-hidden="true" /><strong>{value}</strong><span>{label}</span></>);
  return onClick
    ? <button type="button" className={`adm-stat ${alert ? 'alert' : ''}`} onClick={onClick}>{body}</button>
    : <div className={`adm-stat ${alert ? 'alert' : ''}`}>{body}</div>;
}

function Section({ title, count, action, children }) {
  return (
    <section className="panel adm-section">
      <div className="adm-section-head">
        <h2 className="panel-title mb-0">{title}{count !== undefined && <span className="seg-count ms-1">{count}</span>}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

export default function OverviewTab({ d, riders, goTo, onStatus, storeStatus, refresh }) {
  const st = d.stats || {};
  const pending = (d.stores || []).filter((s) => s.status === 'pending');
  const openTickets = (d.tickets || []).filter((t) => t.status !== 'resolved');
  const openResets = (d.resetRequests || []).filter((r) => r.status !== 'done');
  const live = (d.orders || []).filter(isActive);
  const more = (tab, label) => <button type="button" className="btn btn-sm btn-link" onClick={() => goTo(tab)}>{label}</button>;

  return (
    <>
      <div className="adm-stats">
        <Stat value={st.activeOrders ?? live.length} label="Active orders" icon="bi-lightning-charge" onClick={() => goTo('orders')} />
        <Stat value={st.orders ?? 0} label="All orders" icon="bi-receipt" onClick={() => goTo('orders')} />
        <Stat value={rs(st.revenue)} label="Completed sales" icon="bi-cash-stack" />
        <Stat value={rs(st.commission)} label="Mangao commission" icon="bi-percent" onClick={() => goTo('finance')} />
        <Stat value={st.ridersOnline ?? 0} label="Riders online" icon="bi-bicycle" onClick={() => goTo('riders')} />
        <Stat value={st.users ?? 0} label="Accounts" icon="bi-people" onClick={() => goTo('users')} />
        <Stat value={st.pendingStores ?? pending.length} label="Stores to approve" icon="bi-shop" alert={(st.pendingStores ?? 0) > 0} onClick={() => goTo('stores')} />
        <Stat value={st.openTickets ?? openTickets.length} label="Open reports" icon="bi-flag" alert={(st.openTickets ?? 0) > 0} onClick={() => goTo('support')} />
        <Stat value={st.openResetRequests ?? openResets.length} label="Password help requests" icon="bi-key" alert={(st.openResetRequests ?? 0) > 0} onClick={() => goTo('password')} />
      </div>

      <div className="adm-overview-grid">
        <Section title="Stores waiting for approval" count={pending.length} action={more('stores', 'All stores')}>
          {pending.length ? (
            <ul className="adm-list">
              {pending.slice(0, 5).map((s) => (
                <li key={s.id}>
                  <span className="d-flex align-items-center gap-2"><VendorLogo vendor={s} /><span><strong>{s.name}</strong><br /><small className="text-body-secondary">{s.kind} · {s.area}{s.ownerEmail && ` · ${s.ownerEmail}`}</small></span></span>
                  <button type="button" className="btn btn-sm btn-dark" onClick={() => storeStatus(s, 'active')}>Approve</button>
                </li>
              ))}
            </ul>
          ) : <p className="text-body-secondary mb-0">Nothing to approve.</p>}
        </Section>

        <Section title="Open problem reports" count={openTickets.length} action={more('support', 'Open support')}>
          {openTickets.length ? (
            <ul className="adm-list">
              {openTickets.slice(0, 4).map((t) => (
                <li key={t.id}><span><strong>{t.type}</strong>{t.order && ` · ${t.order}`}<br /><small className="text-body-secondary">{t.userName} · {fmtDate(t.createdAt)}</small></span></li>
              ))}
            </ul>
          ) : <p className="text-body-secondary mb-0">No open reports.</p>}
        </Section>

        <Section title="Password help requests" count={openResets.length} action={more('password', 'Open password help')}>
          {openResets.length ? (
            <ul className="adm-list">
              {openResets.slice(0, 4).map((r) => (
                <li key={r.id}><span><strong>{r.email}</strong>{r.phone && ` · ${r.phone}`}<br /><small className="text-body-secondary">{fmtDate(r.createdAt)}{r.userExists === false && ' · no account with this email'}</small></span></li>
              ))}
            </ul>
          ) : <p className="text-body-secondary mb-0">No one is waiting.</p>}
        </Section>
      </div>

      <h2 className="h5 mt-2 mb-3">Live orders <span className="seg-count">{live.length}</span></h2>
      {live.length
        ? <div className="dash-grid">{live.map((o) => <AdminOrderCard key={o.id} order={o} riders={riders} onStatus={onStatus} refresh={refresh} />)}</div>
        : <EmptyState title="No live orders" text="New orders from every store appear here." />}
    </>
  );
}
