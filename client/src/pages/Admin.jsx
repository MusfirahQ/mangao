import WorkspaceNav from '../components/WorkspaceNav.jsx';
import { useCallback, useEffect, useState } from 'react';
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
import AssistantTab from '../components/admin/AssistantTab.jsx';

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
  ['assistant', 'AI assistant', 'bi-stars'],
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

  const storeStatus = async (s, status) => {
    if (status === 'suspended' && !(await confirm({ title: `Suspend ${s.name}?`, text: 'Customers will not see it or be able to order from it until you reactivate it.', confirmLabel: 'Suspend store' }))) return;
    try {
      await api(`/admin/stores/${encodeURIComponent(s.id)}`, { method: 'POST', body: { status } });
      toast(`${s.name} is now ${status === 'active' ? 'active' : status}`, { type: 'ok' });
      load(); reloadCatalog?.();
    } catch (err) { toastError(err); }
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
    <section className="container-xl page-pad adm work-grid" aria-labelledby="adminTitle">
      <WorkspaceNav tabs={TABS} active={tab} counts={counts} onChange={goTo} label="Admin sections" panel="admPanel" />
      <div className="work-content">
        <div className="page-head">
          <div>
            <h1 id="adminTitle">{TABS.find(([key]) => key === tab)[1]}</h1>
            <p className="page-sub">Updates every 20 seconds{updatedAt && <> · last update {updatedAt.toLocaleTimeString('en-GB', { hour: 'numeric', minute: '2-digit' })}</>}{error && <span className="text-danger"> · could not refresh: {error}</span>}</p>
          </div>
          <button type="button" className="btn btn-outline-dark work-refresh" aria-label="Refresh" onClick={load}><i className="bi bi-arrow-clockwise" aria-hidden="true" /><span>Refresh</span></button>
        </div>

        <div role="tabpanel" id="admPanel" aria-labelledby={"admPanel" + tab} tabIndex={-1}>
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
          {tab === 'assistant' && <AssistantTab />}
        </div>
      </div>
    </section>
  );
}
