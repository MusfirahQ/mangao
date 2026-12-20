import { useState } from 'react';
import { api } from '../../lib/api.js';
import { rs, fmtDate, agoText, EMAIL_RE } from '../../lib/format.js';
import { useUI } from '../../context/UIContext.jsx';
import { EmptyState } from '../Common.jsx';
import usePolling from '../../lib/usePolling.js';
import { useAdminFetch, TabState } from './shared.jsx';

const VEHICLES = ['Motorbike', 'Bicycle', 'Car', 'Rickshaw'];

function AddRider({ reload }) {
  const { toast, toastError } = useUI();
  const [email, setEmail] = useState('');
  const [vehicle, setVehicle] = useState('Motorbike');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    const clean = email.trim().toLowerCase();
    if (!EMAIL_RE.test(clean)) { setErr('Enter the email of an existing Mangao account.'); return; }
    setErr(''); setBusy(true);
    try {
      await api('/admin/riders', { method: 'POST', body: { email: clean, vehicle } });
      toast(`${clean} is now a rider`, { icon: 'bi-bicycle', type: 'ok' });
      setEmail('');
      reload();
    } catch (ex) { setErr(ex.message); toastError(ex); } finally { setBusy(false); }
  };
  return (
    <form className="panel adm-filters" onSubmit={submit} noValidate>
      <div className="adm-filter-grow">
        <label className="form-label small" htmlFor="arEmail">Add a rider — their account email</label>
        <input id="arEmail" type="email" className={`form-control ${err ? 'is-invalid' : ''}`} placeholder="rider@email.com" value={email} onChange={(e) => setEmail(e.target.value)} aria-describedby="arHelp arErr" />
        <div id="arErr" className="invalid-feedback">{err}</div>
        <div id="arHelp" className="form-text">The person must sign up first. Their customer account becomes a rider account.</div>
      </div>
      <div>
        <label className="form-label small" htmlFor="arVehicle">Vehicle</label>
        <select id="arVehicle" className="form-select" value={vehicle} onChange={(e) => setVehicle(e.target.value)}>
          {VEHICLES.map((v) => <option key={v}>{v}</option>)}
        </select>
      </div>
      <div className="align-self-start adm-filter-btn"><button type="submit" className="btn btn-dark" disabled={busy}><i className="bi bi-person-plus" aria-hidden="true" />{busy ? 'Adding…' : 'Add rider'}</button></div>
    </form>
  );
}

export default function RidersTab() {
  const { toast, toastError, confirm } = useUI();
  const { data, error, loading, reload } = useAdminFetch('/admin/riders');
  usePolling(reload, 20000);
  const riders = data?.riders || [];
  const remove = async (r) => {
    const ok = await confirm({
      title: `Remove ${r.name} as a rider?`,
      text: `Their account goes back to a normal customer account.${r.activeOrders ? ` They still have ${r.activeOrders} active order(s) — reassign them first.` : ''}${r.cashToHandIn ? ` They still owe ${rs(r.cashToHandIn)} in cash.` : ''}`,
      confirmLabel: 'Remove rider',
    });
    if (!ok) return;
    try { await api(`/admin/riders/${encodeURIComponent(r.id)}`, { method: 'DELETE' }); toast(`${r.name} is no longer a rider`, { type: 'ok' }); reload(); } catch (err) { toastError(err); }
  };
  const online = riders.filter((r) => r.online).length;
  return (
    <>
      <AddRider reload={reload} />
      <TabState loading={loading} error={error} reload={reload} hasData={Boolean(data)}>
        <p className="small text-body-secondary">{online} of {riders.length} riders online.</p>
        {riders.length ? (
          <div className="table-responsive panel p-0">
            <table className="table align-middle mb-0 dash-table adm-table">
              <thead><tr><th scope="col">Rider</th><th scope="col">Phone</th><th scope="col">Vehicle</th><th scope="col">Active</th><th scope="col">Delivered</th><th scope="col">Cash to hand in</th><th scope="col">Last seen</th><th scope="col"><span className="visually-hidden">Actions</span></th></tr></thead>
              <tbody>{riders.map((r) => (
                <tr key={r.id}>
                  <td data-label="Rider">
                    <span className={`adm-dot ${r.online ? 'on' : ''}`} aria-hidden="true" />
                    <strong>{r.name}</strong><span className="visually-hidden">{r.online ? ' (online)' : ' (offline)'}</span>
                    <br /><small className="text-body-secondary">{r.email}</small>
                  </td>
                  <td data-label="Phone">{r.phone ? <a href={`tel:${r.phone}`}>{r.phone}</a> : '—'}</td>
                  <td data-label="Vehicle">{r.vehicle || '—'}</td>
                  <td data-label="Active">{r.activeOrders || 0}</td>
                  <td data-label="Delivered">{r.deliveredCount || 0}</td>
                  <td data-label="Cash to hand in" className={r.cashToHandIn ? 'fw-semibold' : ''}>{rs(r.cashToHandIn)}</td>
                  <td data-label="Last seen">{r.lastSeenAt ? <span title={fmtDate(r.lastSeenAt)}>{agoText(r.lastSeenAt)}</span> : 'Never'}</td>
                  <td data-label="Actions" className="text-end"><button type="button" className="btn btn-sm btn-outline-danger" onClick={() => remove(r)}>Remove<span className="visually-hidden"> {r.name}</span></button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <EmptyState title="No riders yet" text="Add a rider above using the email of their Mangao account." />}
      </TabState>
    </>
  );
}
