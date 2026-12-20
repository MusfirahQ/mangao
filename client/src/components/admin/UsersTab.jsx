import { useMemo, useState } from 'react';
import { api } from '../../lib/api.js';
import { fmtDate } from '../../lib/format.js';
import { useUI } from '../../context/UIContext.jsx';
import { useAuth } from '../../context/AuthContext.jsx';
import { EmptyState } from '../Common.jsx';
import { RoleBadge, ROLE_LABEL, ResetLinkBox, AdminModal } from './shared.jsx';

export default function UsersTab({ users, refresh }) {
  const { toast, toastError, confirm } = useUI();
  const { user: me } = useAuth();
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const [link, setLink] = useState(null); // { user, url, expiresAt }
  const [busyId, setBusyId] = useState(null);

  const list = useMemo(() => {
    const t = q.trim().toLowerCase();
    const td = t.replace(/\D/g, '');
    return users.filter((u) => (!role || (role === 'disabled' ? u.disabled : u.role === role))
      && (!t || [u.name, u.email].some((x) => String(x || '').toLowerCase().includes(t)) || (td.length >= 4 && String(u.phone || '').replace(/\D/g, '').includes(td))));
  }, [users, q, role]);

  const act = async (u, body, done) => {
    setBusyId(u.id);
    try { await api(`/admin/users/${encodeURIComponent(u.id)}`, { method: 'POST', body }); toast(done, { type: 'ok' }); await refresh(); } catch (err) { toastError(err); } finally { setBusyId(null); }
  };
  const toggleDisabled = async (u) => {
    if (u.disabled) {
      if (await confirm({ title: `Enable ${u.name}?`, text: 'They will be able to log in and order again.', confirmLabel: 'Enable account' })) act(u, { disabled: false }, `${u.name} can log in again`);
      return;
    }
    if (await confirm({ title: `Disable ${u.name}?`, text: `${u.email} will be logged out everywhere and cannot log in until you enable the account again.`, confirmLabel: 'Disable account' })) act(u, { disabled: true }, `${u.name} is disabled`);
  };
  const demote = async (u) => {
    if (await confirm({ title: `Make ${u.name} a customer?`, text: `They stop being a ${ROLE_LABEL[u.role].toLowerCase()}${u.role === 'partner' ? ' and lose access to their store dashboard' : ' and will not get deliveries'}. Their account and orders stay.`, confirmLabel: 'Make customer' })) {
      act(u, { role: 'customer' }, `${u.name} is now a customer`);
    }
  };
  const resetLink = async (u) => {
    setBusyId(u.id);
    try { const res = await api(`/admin/users/${encodeURIComponent(u.id)}/reset-link`, { method: 'POST' }); setLink({ user: u, ...res }); } catch (err) { toastError(err); } finally { setBusyId(null); }
  };

  return (
    <>
      <div className="adm-filters panel">
        <div className="adm-filter-grow">
          <label className="form-label small" htmlFor="ufSearch">Search accounts</label>
          <input id="ufSearch" type="search" className="form-control" placeholder="Name, email or phone" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <div>
          <label className="form-label small" htmlFor="ufRole">Show</label>
          <select id="ufRole" className="form-select" value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="">Everyone</option>
            {Object.entries(ROLE_LABEL).map(([k, l]) => <option key={k} value={k}>{l}s</option>)}
            <option value="disabled">Disabled accounts</option>
          </select>
        </div>
      </div>
      <p className="small text-body-secondary" aria-live="polite">Showing {list.length} of the newest {users.length} accounts.</p>
      {list.length ? (
        <div className="table-responsive panel p-0">
          <table className="table align-middle mb-0 dash-table adm-table">
            <thead><tr><th scope="col">Name</th><th scope="col">Contact</th><th scope="col">Role</th><th scope="col">Joined</th><th scope="col"><span className="visually-hidden">Actions</span></th></tr></thead>
            <tbody>{list.map((u) => {
              const self = me && me.id === u.id;
              const busy = busyId === u.id;
              return (
                <tr key={u.id} className={u.disabled ? 'adm-row-off' : ''}>
                  <td data-label="Name"><strong>{u.name}</strong>{u.disabled && <span className="badge text-bg-danger ms-1">Disabled</span>}{self && <span className="badge text-bg-light ms-1">You</span>}</td>
                  <td data-label="Contact" className="small">{u.email}<br />{u.phone || <span className="text-body-secondary">No phone</span>}</td>
                  <td data-label="Role"><RoleBadge role={u.role} />{u.storeId && <><br /><small className="text-body-secondary">{u.storeId}</small></>}</td>
                  <td data-label="Joined" className="small text-nowrap">{fmtDate(u.createdAt)}</td>
                  <td data-label="Actions" className="text-end">
                    <div className="d-inline-flex gap-1 flex-wrap justify-content-end">
                      <button type="button" className="btn btn-sm btn-outline-dark" disabled={busy} onClick={() => resetLink(u)}><i className="bi bi-key" aria-hidden="true" />Reset link<span className="visually-hidden"> for {u.name}</span></button>
                      {['partner', 'rider'].includes(u.role) && <button type="button" className="btn btn-sm btn-outline-dark" disabled={busy} onClick={() => demote(u)}>Make customer<span className="visually-hidden"> ({u.name})</span></button>}
                      {u.role !== 'admin' && !self && (
                        <button type="button" className={`btn btn-sm ${u.disabled ? 'btn-dark' : 'btn-outline-danger'}`} disabled={busy} onClick={() => toggleDisabled(u)}>
                          {u.disabled ? 'Enable' : 'Disable'}<span className="visually-hidden"> {u.name}</span>
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      ) : <EmptyState title="No accounts match" text="Try another search." />}
      {link && (
        <AdminModal title={`Password reset link for ${link.user.name}`} onClose={() => setLink(null)}
          footer={<button type="button" className="btn btn-dark" onClick={() => setLink(null)}>Done</button>}>
          <p className="small">Send this to <strong>{link.user.email}</strong>{link.user.phone && <> ({link.user.phone})</>}. Anyone with the link can set a new password, so only send it to the account owner.</p>
          <ResetLinkBox link={link} name={link.user.name} phone={link.user.phone} email={link.user.email} />
        </AdminModal>
      )}
    </>
  );
}
