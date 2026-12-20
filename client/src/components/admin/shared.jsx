import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { api } from '../../lib/api.js';
import { fmtDate } from '../../lib/format.js';
import { useUI } from '../../context/UIContext.jsx';

/** Loads an admin endpoint once (and again on `reload`). */
export function useAdminFetch(path) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const reload = useCallback(async () => {
    setLoading(true);
    try { setData(await api(path)); setError(''); } catch (err) { setError(err.message); } finally { setLoading(false); }
  }, [path]);
  useEffect(() => { reload(); }, [reload]);
  return { data, error, loading, reload };
}

/** Copies text, falling back to a prompt where the clipboard is blocked. */
export async function copyText(text, toast, what = 'Link') {
  try {
    await navigator.clipboard.writeText(text);
    toast(`${what} copied`, { icon: 'bi-clipboard-check' });
  } catch {
    window.prompt(`Copy this ${what.toLowerCase()}`, text);
  }
}

/** Pakistani mobile number → https://wa.me link, or null when the number is not usable. */
export function waLink(phone, text) {
  let n = String(phone || '').replace(/\D/g, '');
  if (n.startsWith('0092')) n = n.slice(2);
  if (n.startsWith('0')) n = `92${n.slice(1)}`;
  else if (n.length === 10 && n.startsWith('3')) n = `92${n}`;
  if (!/^923\d{9}$/.test(n)) return null;
  return `https://wa.me/${n}?text=${encodeURIComponent(text)}`;
}

export const ROLE_LABEL = { customer: 'Customer', partner: 'Store partner', rider: 'Rider', admin: 'Admin' };
export function RoleBadge({ role }) {
  return <span className={`adm-role adm-role-${role}`}>{ROLE_LABEL[role] || role}</span>;
}

/** Shows a password reset link with Copy and WhatsApp buttons. */
export function ResetLinkBox({ link, name, phone, email }) {
  const { toast } = useUI();
  const inputRef = useRef(null);
  const inputId = useId();
  useEffect(() => { inputRef.current?.focus(); inputRef.current?.select(); }, [link.url]);
  const msg = `Hi${name ? ` ${name}` : ''}, here is your Mangao password reset link: ${link.url}\nIt works once and expires ${link.expiresAt ? fmtDate(link.expiresAt) : 'in 24 hours'}.`;
  const wa = waLink(phone, msg);
  const mail = email ? `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent('Reset your Mangao password')}&body=${encodeURIComponent(msg)}` : null;
  return (
    <div className="adm-link-box" role="status">
      <p className="mb-2 small"><strong>Reset link ready.</strong> It works once and expires {link.expiresAt ? <>on {fmtDate(link.expiresAt)}</> : 'in 24 hours'}. Send it only to the account owner.</p>
      <div className="d-flex gap-2 flex-wrap">
        <label className="visually-hidden" htmlFor={inputId}>Password reset link</label>
        <input id={inputId} ref={inputRef} className="form-control form-control-sm adm-link-input" readOnly value={link.url} onFocus={(e) => e.target.select()} />
        <button type="button" className="btn btn-sm btn-dark" onClick={() => copyText(link.url, toast)}><i className="bi bi-clipboard" aria-hidden="true" />Copy</button>
        {wa && <a className="btn btn-sm btn-success" href={wa} target="_blank" rel="noopener noreferrer"><i className="bi bi-whatsapp" aria-hidden="true" />Send on WhatsApp</a>}
        {mail && <a className="btn btn-sm btn-outline-dark" href={mail}><i className="bi bi-envelope" aria-hidden="true" />Email</a>}
      </div>
      {!wa && phone && <p className="small text-body-secondary mt-2 mb-0">The phone number {phone} does not look like a Pakistani mobile number, so WhatsApp is not offered.</p>}
    </div>
  );
}

/** Simple accessible modal used by the admin panel. */
export function AdminModal({ title, onClose, children, footer, size = '' }) {
  const ref = useRef(null);
  const titleId = useId();
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const prev = document.activeElement;
    const onKey = (e) => { if (e.key === 'Escape') closeRef.current(); };
    document.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    const first = ref.current?.querySelector('input:not([disabled]), select, textarea, button');
    first?.focus();
    return () => { document.removeEventListener('keydown', onKey); document.body.style.overflow = ''; prev?.focus?.(); };
  }, []);
  return (
    <div className="modal d-block adm-modal" role="dialog" aria-modal="true" aria-labelledby={titleId} onClick={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal-dialog modal-dialog-centered modal-dialog-scrollable ${size}`}>
        <div className="modal-content" ref={ref}>
          <div className="modal-header">
            <h2 className="modal-title h5" id={titleId}>{title}</h2>
            <button type="button" className="btn-close" aria-label="Close" onClick={onClose} />
          </div>
          <div className="modal-body">{children}</div>
          {footer && <div className="modal-footer">{footer}</div>}
        </div>
      </div>
    </div>
  );
}

/** Loading / error states for tabs that load their own data. */
export function TabState({ loading, error, reload, children, hasData }) {
  if (error && !hasData) {
    return (
      <div className="panel text-center">
        <p className="mb-3">{error}</p>
        <button type="button" className="btn btn-mango" onClick={reload}>Try again</button>
      </div>
    );
  }
  if (loading && !hasData) {
    return <div className="panel text-center"><div className="spinner-border text-warning" role="status"><span className="visually-hidden">Loading…</span></div></div>;
  }
  return children;
}

export const toDateInput = (iso) => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
