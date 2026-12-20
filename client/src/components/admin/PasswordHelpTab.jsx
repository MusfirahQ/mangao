import { useState } from 'react';
import { api } from '../../lib/api.js';
import { fmtDate } from '../../lib/format.js';
import { useUI } from '../../context/UIContext.jsx';
import { EmptyState } from '../Common.jsx';
import { ResetLinkBox } from './shared.jsx';

function RequestCard({ r, refresh }) {
  const { toast, toastError } = useUI();
  const [link, setLink] = useState(null);
  const [busy, setBusy] = useState(false);
  const done = r.status === 'done';
  const create = async () => {
    setBusy(true);
    try { setLink(await api(`/admin/reset-requests/${encodeURIComponent(r.id)}/link`, { method: 'POST' })); } catch (err) {
      toastError(err.status === 404 ? new Error(`There is no account with ${r.email}. Ask the person which email they signed up with.`) : err);
    } finally { setBusy(false); }
  };
  const markDone = async () => {
    setBusy(true);
    try { await api(`/admin/reset-requests/${encodeURIComponent(r.id)}`, { method: 'POST', body: { status: 'done' } }); toast(`Request from ${r.email} marked done`, { type: 'ok' }); refresh(); } catch (err) { toastError(err); } finally { setBusy(false); }
  };
  return (
    <article className={`order-card adm-reset ${done ? 'adm-row-off' : ''}`}>
      <div className="order-top">
        <div>
          <p className="order-title">{r.email}</p>
          <span className="order-meta">{fmtDate(r.createdAt)}{r.phone && <> · <a href={`tel:${r.phone}`}>{r.phone}</a></>}</span>
        </div>
        <span className={`status-tag ${done ? 'done' : ''}`}>{done ? 'Done' : 'Waiting'}</span>
      </div>
      {r.note && <p className="mt-2 mb-2"><i className="bi bi-chat-left-text me-1" aria-hidden="true" />{r.note}</p>}
      {r.userExists === false && <p className="small text-danger mb-2"><i className="bi bi-exclamation-triangle me-1" aria-hidden="true" />No account uses this email. Contact the person to check which email they used.</p>}
      {link && <ResetLinkBox link={link} phone={r.phone} email={r.email} />}
      {!done && (
        <div className="d-flex gap-2 flex-wrap mt-2">
          <button type="button" className="btn btn-sm btn-dark" disabled={busy || r.userExists === false} onClick={create}><i className="bi bi-key" aria-hidden="true" />{link ? 'Create a new link' : 'Create reset link'}</button>
          <button type="button" className="btn btn-sm btn-outline-dark" disabled={busy} onClick={markDone}><i className="bi bi-check2" aria-hidden="true" />Mark done</button>
        </div>
      )}
    </article>
  );
}

export default function PasswordHelpTab({ requests, refresh }) {
  const [showDone, setShowDone] = useState(false);
  const open = requests.filter((r) => r.status !== 'done');
  const done = requests.filter((r) => r.status === 'done');
  return (
    <>
      <p className="text-body-secondary">People who used “Forgot password”. Check it is really them (for example by calling the phone number), then create a reset link and send it by WhatsApp or email. Links work once and expire after 24 hours.</p>
      {open.length ? <div className="dash-grid">{open.map((r) => <RequestCard key={r.id} r={r} refresh={refresh} />)}</div>
        : <EmptyState title="No one is waiting" text="New password help requests appear here." />}
      {done.length > 0 && (
        <div className="mt-4">
          <button type="button" className="btn btn-sm btn-outline-dark" aria-expanded={showDone} onClick={() => setShowDone(!showDone)}>
            {showDone ? 'Hide' : 'Show'} finished requests ({done.length})
          </button>
          {showDone && <div className="dash-grid mt-3">{done.map((r) => <RequestCard key={r.id} r={r} refresh={refresh} />)}</div>}
        </div>
      )}
    </>
  );
}
