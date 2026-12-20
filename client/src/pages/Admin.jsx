import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { api } from '../lib/api.js';
import usePolling from '../lib/usePolling.js';
import useStatusChange from '../lib/useStatusChange.js';
import useTitle from '../lib/useTitle.js';
import { useCatalog } from '../context/CatalogContext.jsx';
import { useUI } from '../context/UIContext.jsx';
import { EmptyState, Loading } from '../components/Common.jsx';
import OverviewTab from '../components/admin/OverviewTab.jsx';
import StoresTab from '../components/admin/StoresTab.jsx';
import OrdersTab from '../components/admin/OrdersTab.jsx';
import RidersTab from '../components/admin/RidersTab.jsx';
import PromosTab from '../components/admin/PromosTab.jsx';
import FinanceTab from '../components/admin/FinanceTab.jsx';
import UsersTab from '../components/admin/UsersTab.jsx';
import PasswordHelpTab from '../components/admin/PasswordHelpTab.jsx';
import SupportTab from '../components/admin/SupportTab.jsx';
import ActivityTab from '../components/admin/ActivityTab.jsx';

const TABS = [
  ['overview', 'Overview', 'bi-speedometer2'],
  ['stores', 'Stores', 'bi-shop'],
  ['orders', 'Orders', 'bi-receipt'],
  ['riders', 'Riders', 'bi-bicycle'],
  ['promos', 'Promos', 'bi-ticket-perforated'],
  ['finance', 'Finance', 'bi-cash-coin'],
  ['users', 'Users', 'bi-people'],
  ['password', 'Password help', 'bi-key'],
  ['support', 'Support', 'bi-chat-dots'],
  ['activity', 'Activity log', 'bi-clock-history'],
];

export default function Admin() {
  useTitle('Admin — Mangao');
  const { reload: reloadCatalog } = useCatalog();
  const { toast, toastError, confirm } = useUI();
  const [params, setParams] = useSearchParams();
  const tab = TABS.some(([k]) => k === params.get('tab')) ? params.get('tab') : 'overview';
  const [d, setD] = useState(null);
  const [riders, setRiders] = useState([]);
  const [error, setError] = useState('');
  const [updatedAt, setUpdatedAt] = useState(null);
  const tabRefs = useRef({});

  const load = useCallback(async () => {
    const [ov, rd] = await Promise.allSettled([api('/admin/overview'), api('/orders/riders/available')]);
    if (ov.status === 'fulfilled') { setD(ov.value); setError(''); setUpdatedAt(new Date()); } else setError(ov.reason.message);
    if (rd.status === 'fulfilled') setRiders(rd.value.riders || []);
  }, []);
  useEffect(() => { load(); }, [load]);
  usePolling(load, 20000);
  const onStatus = useStatusChange(load);

  const goTo = useCallback((k) => {
    setParams(k === 'overview' ? {} : { tab: k }, { replace: false });
    window.scrollTo({ top: 0 });
  }, [setParams]);
  useEffect(() => { tabRefs.current[tab]?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); }, [tab]);

  const storeStatus = async (s, status) => {
    if (status === 'suspended' && !(await confirm({ title: `Suspend ${s.name}?`, text: 'Customers will not see it or be able to order from it until you reactivate it.', confirmLabel: 'Suspend store' }))) return;
    try {
      await api(`/admin/stores/${encodeURIComponent(s.id)}`, { method: 'POST', body: { status } });
      toast(`${s.name} is now ${status === 'active' ? 'active' : status}`, { type: 'ok' });
      load(); reloadCatalog?.();
    } catch (err) { toastError(err); }
  };

  const onTabKey = (e) => {
    const i = TABS.findIndex(([k]) => k === tab);
    let next = null;
    if (e.key === 'ArrowRight') next = (i + 1) % TABS.length;
    else if (e.key === 'ArrowLeft') next = (i - 1 + TABS.length) % TABS.length;
    else if (e.key === 'Home') next = 0;
    else if (e.key === 'End') next = TABS.length - 1;
    if (next === null) return;
    e.preventDefault();
    goTo(TABS[next][0]);
    tabRefs.current[TABS[next][0]]?.focus();
  };

  if (!d) {
    return (
      <section className="container-xl page-pad">
        {error ? <EmptyState mood="sad" title="Could not load the admin panel" text={error}><button type="button" className="btn btn-mango" onClick={load}>Try again</button></EmptyState> : <Loading text="Loading admin panel…" />}
      </section>
    );
  }
  const st = d.stats || {};
  const counts = { orders: st.activeOrders, stores: st.pendingStores, password: st.openResetRequests, support: st.openTickets };
  const refresh = async () => { await load(); };

  return (
    <section className="container-xl page-pad adm" aria-labelledby="adminTitle">
      <div className="page-head">
        <div>
          <h1 id="adminTitle">Admin panel</h1>
          <p className="page-sub">Updates every 20 seconds{updatedAt && <> · last update {updatedAt.toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit' })}</>}{error && <span className="text-danger"> · could not refresh: {error}</span>}</p>
        </div>
        <button type="button" className="btn btn-outline-dark" onClick={load}><i className="bi bi-arrow-clockwise" aria-hidden="true" />Refresh</button>
      </div>

      <div className="adm-tabs-wrap">
        <div className="adm-tabs" role="tablist" aria-label="Admin sections" onKeyDown={onTabKey}>
          {TABS.map(([k, label, icon]) => (
            <button key={k} ref={(el) => { tabRefs.current[k] = el; }} type="button" role="tab" id={`atab-${k}`} aria-controls="admPanel"
              aria-selected={tab === k} tabIndex={tab === k ? 0 : -1} className="adm-tab" onClick={() => goTo(k)}>
              <i className={`bi ${icon}`} aria-hidden="true" />{label}
              {counts[k] > 0 && <span className="seg-count">{counts[k]}</span>}
            </button>
          ))}
        </div>
      </div>

      <div role="tabpanel" id="admPanel" aria-labelledby={`atab-${tab}`} tabIndex={-1}>
        {tab === 'overview' && <OverviewTab d={d} riders={riders} goTo={goTo} onStatus={onStatus} storeStatus={storeStatus} refresh={refresh} />}
        {tab === 'stores' && <StoresTab stores={d.stores || []} storeStatus={storeStatus} refresh={() => { load(); reloadCatalog?.(); }} />}
        {tab === 'orders' && <OrdersTab orders={d.orders || []} stores={d.stores || []} riders={riders} onStatus={onStatus} refresh={refresh} />}
        {tab === 'riders' && <RidersTab />}
        {tab === 'promos' && <PromosTab />}
        {tab === 'finance' && <FinanceTab />}
        {tab === 'users' && <UsersTab users={d.users || []} refresh={refresh} />}
        {tab === 'password' && <PasswordHelpTab requests={d.resetRequests || []} refresh={refresh} />}
        {tab === 'support' && <SupportTab tickets={d.tickets || []} conversations={d.conversations || []} refresh={refresh} />}
        {tab === 'activity' && <ActivityTab />}
      </div>
    </section>
  );
}
