import { useEffect, useMemo, useState } from 'react';
import { api } from '../../lib/api.js';
import { EMAIL_RE } from '../../lib/format.js';
import { useUI } from '../../context/UIContext.jsx';
import { VendorLogo, EmptyState } from '../Common.jsx';

function OwnerForm({ store, refresh, onDone }) {
  const { toast, toastError } = useUI();
  const [email, setEmail] = useState('');
  const [busy, setBusy] = useState(false);
  return (
    <form className="d-flex gap-1 adm-owner-form" onSubmit={async (e) => {
      e.preventDefault();
      const clean = email.trim().toLowerCase();
      if (!EMAIL_RE.test(clean)) return toastError(new Error('Enter the owner’s email address.'));
      setBusy(true);
      try {
        await api(`/admin/stores/${encodeURIComponent(store.id)}/owner`, { method: 'POST', body: { email: clean } });
        toast(`${clean} now manages ${store.name}`, { type: 'ok' });
        setEmail(''); onDone?.(); refresh();
      } catch (err) { toastError(err); } finally { setBusy(false); }
    }}>
      <input type="email" className="form-control form-control-sm" placeholder="owner@email.com" aria-label={`Owner email for ${store.name}`} required value={email} onChange={(e) => setEmail(e.target.value)} />
      <button className="btn btn-sm btn-outline-dark" type="submit" disabled={busy}>Link</button>
      {onDone && <button className="btn btn-sm btn-link text-body" type="button" onClick={onDone}>Cancel</button>}
    </form>
  );
}

function CommissionInput({ store, refresh }) {
  const { toast, toastError } = useUI();
  const initial = store.commissionPercent ?? '';
  const [v, setV] = useState(String(initial));
  const [busy, setBusy] = useState(false);
  useEffect(() => { setV(String(store.commissionPercent ?? '')); }, [store.commissionPercent]);
  const save = async () => {
    const n = Number(v);
    if (v === String(initial)) return;
    if (v.trim() === '' || !Number.isFinite(n) || n < 0 || n > 50) {
      toastError(new Error('Commission must be a number from 0 to 50.'));
      setV(String(initial));
      return;
    }
    setBusy(true);
    try {
      await api(`/admin/stores/${encodeURIComponent(store.id)}`, { method: 'PATCH', body: { commissionPercent: Math.round(n * 10) / 10 } });
      toast(`${store.name}: commission set to ${n}%`, { type: 'ok' });
      refresh();
    } catch (err) { toastError(err); setV(String(initial)); } finally { setBusy(false); }
  };
  return (
    <div className="input-group input-group-sm adm-commission">
      <input type="number" min="0" max="50" step="0.5" inputMode="decimal" className="form-control" aria-label={`Commission percent for ${store.name}`}
        value={v} disabled={busy} onChange={(e) => setV(e.target.value)} onBlur={save}
        onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur(); } if (e.key === 'Escape') setV(String(initial)); }} />
      <span className="input-group-text">%</span>
    </div>
  );
}

export default function StoresTab({ stores, storeStatus, refresh }) {
  const { toast, toastError } = useUI();
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState('');
  const [editOwner, setEditOwner] = useState(null);
  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    return stores.filter((s) => (!filter || s.status === filter) && (!t || [s.name, s.area, s.ownerEmail].some((x) => String(x || '').toLowerCase().includes(t))));
  }, [stores, q, filter]);

  const toggleFeatured = async (s) => {
    try {
      await api(`/admin/stores/${encodeURIComponent(s.id)}`, { method: 'PATCH', body: { featured: !s.featured } });
      toast(s.featured ? `${s.name} is no longer featured` : `${s.name} is now featured`, { type: 'ok' });
      refresh();
    } catch (err) { toastError(err); }
  };

  return (
    <>
      <div className="adm-filters panel">
        <div className="adm-filter-grow">
          <label className="form-label small" htmlFor="sfSearch">Search stores</label>
          <input id="sfSearch" type="search" className="form-control" placeholder="Name, area or owner email" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div>
          <label className="form-label small" htmlFor="sfStatus">Status</label>
          <select id="sfStatus" className="form-select" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option value="">All</option><option value="pending">Waiting for approval</option><option value="active">Active</option><option value="suspended">Suspended</option>
          </select>
        </div>
      </div>
      {list.length ? (
        <div className="table-responsive panel p-0">
          <table className="table align-middle mb-0 dash-table adm-table">
            <thead><tr><th scope="col">Store</th><th scope="col">Area</th><th scope="col">Owner</th><th scope="col">Commission</th><th scope="col">Featured</th><th scope="col">Status</th><th scope="col"><span className="visually-hidden">Actions</span></th></tr></thead>
            <tbody>{list.map((s) => (
              <tr key={s.id}>
                <td data-label="Store">
                  <span className="d-flex align-items-center gap-2">
                    <VendorLogo vendor={s} />
                    <span><strong>{s.name}</strong>{s.isDemo && <span className="badge text-bg-light ms-1">Demo listing</span>}<br /><small className="text-body-secondary">{s.kind}</small></span>
                  </span>
                </td>
                <td data-label="Area">{s.area}</td>
                <td data-label="Owner">
                  {s.ownerEmail && editOwner !== s.id
                    ? <span className="d-inline-flex align-items-center gap-1 flex-wrap">{s.ownerEmail}<button type="button" className="btn btn-sm btn-link p-0 ms-1" onClick={() => setEditOwner(s.id)}>Change<span className="visually-hidden"> owner of {s.name}</span></button></span>
                    : <OwnerForm store={s} refresh={refresh} onDone={s.ownerEmail ? () => setEditOwner(null) : undefined} />}
                </td>
                <td data-label="Commission"><CommissionInput store={s} refresh={refresh} /></td>
                <td data-label="Featured">
                  <div className="form-check form-switch mb-0">
                    <input className="form-check-input" type="checkbox" role="switch" id={`ft-${s.id}`} checked={Boolean(s.featured)} onChange={() => toggleFeatured(s)} />
                    <label className="form-check-label visually-hidden" htmlFor={`ft-${s.id}`}>Feature {s.name} on the home page</label>
                  </div>
                </td>
                <td data-label="Status"><span className={`status-tag ${s.status === 'active' ? 'done' : s.status === 'suspended' ? 'stopped' : ''}`}>{s.status === 'pending' ? 'Waiting' : s.status === 'active' ? 'Active' : 'Suspended'}</span></td>
                <td data-label="Actions" className="text-end text-nowrap">
                  {s.status !== 'active'
                    ? <button type="button" className="btn btn-sm btn-dark" onClick={() => storeStatus(s, 'active')}>{s.status === 'pending' ? 'Approve' : 'Reactivate'}</button>
                    : <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => storeStatus(s, 'suspended')}>Suspend</button>}
                </td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : <EmptyState title="No stores match" text="Try another search or status." />}
    </>
  );
}
