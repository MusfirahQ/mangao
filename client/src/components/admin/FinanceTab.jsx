import { api } from '../../lib/api.js';
import { rs, fmtDate } from '../../lib/format.js';
import { useUI } from '../../context/UIContext.jsx';
import { useAdminFetch, TabState } from './shared.jsx';

export default function FinanceTab() {
  const { toast, toastError, confirm } = useUI();
  const { data, error, loading, reload } = useAdminFetch('/admin/finance');
  const stores = (data?.stores || []).filter((s) => s.payable > 0 || s.orders > 0);
  const riders = (data?.riders || []).filter((r) => r.cash > 0 || r.orders > 0);
  const totals = data?.totals || {};

  const settleStore = async (s) => {
    const ok = await confirm({
      title: `Mark ${rs(s.payable)} paid to ${s.name}?`,
      text: `Only do this after you have sent ${rs(s.payable)} to ${s.name}. It covers ${s.orders} order(s) worth ${rs(s.sales)} in sales, minus ${rs(s.commission)} Mangao commission.`,
      confirmLabel: `Yes, ${rs(s.payable)} paid`,
    });
    if (!ok) return;
    try {
      const res = await api(`/admin/finance/stores/${encodeURIComponent(s.storeId)}/settle`, { method: 'POST' });
      toast(`${s.name}: ${rs(res.amount ?? s.payable)} marked paid (${res.settled ?? s.orders} orders)`, { icon: 'bi-cash-coin', type: 'ok' });
    } catch (err) { toastError(err); }
    reload();
  };
  const settleRider = async (r) => {
    const ok = await confirm({
      title: `Mark ${rs(r.cash)} received from ${r.name}?`,
      text: `Only do this after ${r.name} has handed over ${rs(r.cash)} in cash for ${r.orders} delivered order(s).`,
      confirmLabel: `Yes, ${rs(r.cash)} received`,
    });
    if (!ok) return;
    try {
      const res = await api(`/admin/finance/riders/${encodeURIComponent(r.riderId)}/settle`, { method: 'POST' });
      toast(`${r.name}: ${rs(res.amount ?? r.cash)} marked received (${res.settled ?? r.orders} orders)`, { icon: 'bi-cash-coin', type: 'ok' });
    } catch (err) { toastError(err); }
    reload();
  };

  return (
    <TabState loading={loading} error={error} reload={reload} hasData={Boolean(data)}>
      <p className="text-body-secondary">Only amounts that have not been settled yet are shown. Everything is cash on delivery.</p>
      <div className="adm-stats adm-stats-3">
        <div className="adm-stat"><i className="bi bi-shop" aria-hidden="true" /><strong>{rs(totals.payable)}</strong><span>Owed to stores</span></div>
        <div className="adm-stat"><i className="bi bi-bicycle" aria-hidden="true" /><strong>{rs(totals.cash)}</strong><span>Cash riders still hold</span></div>
        <div className="adm-stat"><i className="bi bi-percent" aria-hidden="true" /><strong>{rs(totals.commission)}</strong><span>Mangao commission (unsettled)</span></div>
      </div>

      <section className="mb-4" aria-labelledby="finStores">
        <div className="d-flex justify-content-between align-items-center mb-2"><h2 className="h5 mb-0" id="finStores">Store payouts</h2><button type="button" className="btn btn-sm btn-outline-dark" onClick={reload}><i className="bi bi-arrow-clockwise" aria-hidden="true" />Refresh</button></div>
        {stores.length ? (
          <div className="table-responsive panel p-0">
            <table className="table align-middle mb-0 dash-table adm-table">
              <thead><tr><th scope="col">Store</th><th scope="col">Orders</th><th scope="col">Sales</th><th scope="col">Commission</th><th scope="col">To pay</th><th scope="col">Oldest unpaid</th><th scope="col"><span className="visually-hidden">Actions</span></th></tr></thead>
              <tbody>{stores.map((s) => (
                <tr key={s.storeId}>
                  <td data-label="Store"><strong>{s.name}</strong></td><td data-label="Orders">{s.orders}</td><td data-label="Sales">{rs(s.sales)}</td><td data-label="Commission">{rs(s.commission)}</td>
                  <td data-label="To pay" className="fw-semibold">{rs(s.payable)}</td>
                  <td data-label="Oldest unpaid" className="small">{s.oldestUnsettledAt ? fmtDate(s.oldestUnsettledAt) : '—'}</td>
                  <td data-label="Actions" className="text-end"><button type="button" className="btn btn-sm btn-dark text-nowrap" disabled={!(s.payable > 0)} onClick={() => settleStore(s)}>Mark paid<span className="visually-hidden"> to {s.name}</span></button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <p className="panel text-body-secondary">All store payouts are settled.</p>}
      </section>

      <section aria-labelledby="finRiders">
        <h2 className="h5 mb-2" id="finRiders">Rider cash</h2>
        {riders.length ? (
          <div className="table-responsive panel p-0">
            <table className="table align-middle mb-0 dash-table adm-table">
              <thead><tr><th scope="col">Rider</th><th scope="col">Phone</th><th scope="col">Orders</th><th scope="col">Cash to hand in</th><th scope="col"><span className="visually-hidden">Actions</span></th></tr></thead>
              <tbody>{riders.map((r) => (
                <tr key={r.riderId}>
                  <td data-label="Rider"><strong>{r.name}</strong></td>
                  <td data-label="Phone">{r.phone ? <a href={`tel:${r.phone}`}>{r.phone}</a> : '—'}</td>
                  <td data-label="Orders">{r.orders}</td>
                  <td data-label="Cash to hand in" className="fw-semibold">{rs(r.cash)}</td>
                  <td data-label="Actions" className="text-end"><button type="button" className="btn btn-sm btn-dark text-nowrap" disabled={!(r.cash > 0)} onClick={() => settleRider(r)}>Mark received<span className="visually-hidden"> from {r.name}</span></button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <p className="panel text-body-secondary">No rider is holding cash.</p>}
      </section>
    </TabState>
  );
}
