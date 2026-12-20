import { useState } from 'react';
import { api } from '../../lib/api.js';
import { rs, fmtDate } from '../../lib/format.js';
import { useUI } from '../../context/UIContext.jsx';
import { EmptyState } from '../Common.jsx';
import { useAdminFetch, TabState, AdminModal, toDateInput } from './shared.jsx';

const BLANK = { code: '', description: '', type: 'flat', amount: '', maxDiscount: '', minOrder: '', firstOrderOnly: false, maxUses: '', startsAt: '', expiresAt: '', active: true };

export function promoText(p) {
  if (p.type === 'percent') return `${p.amount}% off${p.maxDiscount ? ` (up to ${rs(p.maxDiscount)})` : ''}`;
  return `${rs(p.amount)} off`;
}

function promoState(p) {
  const now = Date.now();
  if (!p.active) return ['Off', 'stopped'];
  if (p.expiresAt && new Date(p.expiresAt).getTime() < now) return ['Expired', 'stopped'];
  if (p.startsAt && new Date(p.startsAt).getTime() > now) return ['Scheduled', ''];
  if (p.maxUses && p.uses >= p.maxUses) return ['Used up', 'stopped'];
  return ['Live', 'done'];
}

// date input (YYYY-MM-DD, local) → ISO string. Start dates begin at 00:00, end dates finish at 23:59.
const fromDateInput = (v, endOfDay) => {
  if (!v) return null;
  const [y, m, d] = v.split('-').map(Number);
  return new Date(y, m - 1, d, endOfDay ? 23 : 0, endOfDay ? 59 : 0, endOfDay ? 59 : 0).toISOString();
};

function validate(f, editing) {
  const e = {};
  const num = (v) => (String(v).trim() === '' ? null : Number(v));
  if (!editing && !/^[A-Z0-9]{3,20}$/.test(f.code)) e.code = 'Code must be 3 to 20 capital letters or numbers, with no spaces.';
  const amount = num(f.amount);
  if (amount === null || !Number.isFinite(amount) || amount <= 0) e.amount = 'Enter a discount bigger than 0.';
  else if (f.type === 'percent' && amount > 100) e.amount = 'A percentage discount cannot be more than 100%.';
  else if (f.type === 'flat' && !Number.isInteger(amount)) e.amount = 'Use whole rupees.';
  for (const [k, label] of [['maxDiscount', 'Maximum discount'], ['minOrder', 'Minimum order'], ['maxUses', 'Total uses']]) {
    const v = num(f[k]);
    if (v !== null && (!Number.isFinite(v) || v < 0 || !Number.isInteger(v))) e[k] = `${label} must be a whole number of 0 or more.`;
  }
  if (f.type === 'flat' && num(f.minOrder) && amount && amount > num(f.minOrder)) e.minOrder = 'The minimum order should be at least the discount amount.';
  if (f.startsAt && f.expiresAt && f.expiresAt < f.startsAt) e.expiresAt = 'The end date must be on or after the start date.';
  if (f.description.length > 140) e.description = 'Keep the description under 140 characters.';
  return e;
}

function PromoModal({ promo, onClose, onSaved }) {
  const { toast } = useUI();
  const editing = Boolean(promo);
  const [f, setF] = useState(() => (promo ? {
    ...BLANK, ...promo,
    description: promo.description || '',
    amount: String(promo.amount ?? ''), maxDiscount: promo.maxDiscount ? String(promo.maxDiscount) : '', minOrder: promo.minOrder ? String(promo.minOrder) : '',
    maxUses: promo.maxUses ? String(promo.maxUses) : '', startsAt: toDateInput(promo.startsAt), expiresAt: toDateInput(promo.expiresAt),
  } : BLANK));
  const [errs, setErrs] = useState({});
  const [serverErr, setServerErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  const submit = async (e) => {
    e.preventDefault();
    const x = validate(f, editing);
    setErrs(x);
    if (Object.keys(x).length) return;
    const n = (v) => (String(v).trim() === '' ? 0 : Number(v));
    const body = {
      description: f.description.trim(), type: f.type, amount: Number(f.amount),
      maxDiscount: f.type === 'percent' ? n(f.maxDiscount) : 0, minOrder: n(f.minOrder), maxUses: n(f.maxUses),
      firstOrderOnly: f.firstOrderOnly, active: f.active,
      startsAt: fromDateInput(f.startsAt, false), expiresAt: fromDateInput(f.expiresAt, true),
    };
    setBusy(true); setServerErr('');
    try {
      if (editing) await api(`/admin/promos/${encodeURIComponent(promo.code)}`, { method: 'PATCH', body });
      else await api('/admin/promos', { method: 'POST', body: { ...body, code: f.code } });
      toast(editing ? `${promo.code} saved` : `${f.code} created`, { icon: 'bi-ticket-perforated', type: 'ok' });
      onSaved();
    } catch (err) { setServerErr(err.message); } finally { setBusy(false); }
  };

  const field = (k, label, input, help) => (
    <div className="mb-3">
      <label className="form-label" htmlFor={`pm-${k}`}>{label}</label>
      {input}
      {errs[k] && <div className="invalid-feedback d-block" id={`pm-${k}-err`}>{errs[k]}</div>}
      {help && <div className="form-text">{help}</div>}
    </div>
  );
  const inv = (k) => (errs[k] ? 'is-invalid' : '');
  const allErrors = [...Object.values(errs), serverErr].filter(Boolean);

  return (
    <AdminModal title={editing ? `Edit ${promo.code}` : 'New promo code'} onClose={onClose}
      footer={<><button type="button" className="btn btn-link text-body" onClick={onClose}>Cancel</button><button type="submit" form="promoForm" className="btn btn-dark" disabled={busy}>{busy ? 'Saving…' : editing ? 'Save changes' : 'Create code'}</button></>}>
      <form id="promoForm" noValidate onSubmit={submit}>
        {allErrors.length > 0 && (
          <div className="form-error-summary" role="alert"><strong>Please fix these:</strong><ul>{allErrors.map((t) => <li key={t}>{t}</li>)}</ul></div>
        )}
        {field('code', 'Code', <input id="pm-code" className={`form-control text-uppercase ${inv('code')}`} maxLength={20} disabled={editing} autoComplete="off" value={f.code} onChange={(e) => setF({ ...f, code: e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, '') })} />, editing ? 'Codes cannot be renamed. Create a new code instead.' : 'Capital letters and numbers, e.g. WELCOME100.')}
        {field('description', 'Description shown to customers', <input id="pm-description" className={`form-control ${inv('description')}`} maxLength={140} value={f.description} onChange={set('description')} placeholder="e.g. Rs. 150 off your first order" />)}
        <fieldset className="mb-3">
          <legend className="form-label fs-6">Discount type</legend>
          <div className="d-flex gap-3">
            <div className="form-check"><input className="form-check-input" type="radio" name="pmType" id="pmFlat" checked={f.type === 'flat'} onChange={() => setF({ ...f, type: 'flat' })} /><label className="form-check-label" htmlFor="pmFlat">Fixed amount (Rs.)</label></div>
            <div className="form-check"><input className="form-check-input" type="radio" name="pmType" id="pmPct" checked={f.type === 'percent'} onChange={() => setF({ ...f, type: 'percent' })} /><label className="form-check-label" htmlFor="pmPct">Percentage (%)</label></div>
          </div>
        </fieldset>
        <div className="row g-2">
          <div className="col-6">{field('amount', f.type === 'percent' ? 'Percent off' : 'Rupees off', <input id="pm-amount" type="number" min="1" inputMode="numeric" className={`form-control ${inv('amount')}`} value={f.amount} onChange={set('amount')} />)}</div>
          {f.type === 'percent' && <div className="col-6">{field('maxDiscount', 'Maximum discount (Rs.)', <input id="pm-maxDiscount" type="number" min="0" inputMode="numeric" className={`form-control ${inv('maxDiscount')}`} value={f.maxDiscount} onChange={set('maxDiscount')} />, 'Leave empty for no cap.')}</div>}
          <div className="col-6">{field('minOrder', 'Minimum order (Rs.)', <input id="pm-minOrder" type="number" min="0" inputMode="numeric" className={`form-control ${inv('minOrder')}`} value={f.minOrder} onChange={set('minOrder')} />, 'Leave empty for none.')}</div>
          <div className="col-6">{field('maxUses', 'Total uses allowed', <input id="pm-maxUses" type="number" min="0" inputMode="numeric" className={`form-control ${inv('maxUses')}`} value={f.maxUses} onChange={set('maxUses')} />, 'Leave empty for unlimited.')}</div>
          <div className="col-6">{field('startsAt', 'Starts on', <input id="pm-startsAt" type="date" className={`form-control ${inv('startsAt')}`} value={f.startsAt} onChange={set('startsAt')} />, 'Empty = starts now.')}</div>
          <div className="col-6">{field('expiresAt', 'Ends on', <input id="pm-expiresAt" type="date" className={`form-control ${inv('expiresAt')}`} value={f.expiresAt} onChange={set('expiresAt')} />, 'Empty = never ends.')}</div>
        </div>
        <div className="form-check mb-2"><input className="form-check-input" type="checkbox" id="pmFirst" checked={f.firstOrderOnly} onChange={set('firstOrderOnly')} /><label className="form-check-label" htmlFor="pmFirst">Only for a customer’s first order</label></div>
        <div className="form-check form-switch"><input className="form-check-input" type="checkbox" role="switch" id="pmActive" checked={f.active} onChange={set('active')} /><label className="form-check-label" htmlFor="pmActive">Active (customers can use it)</label></div>
      </form>
    </AdminModal>
  );
}

export default function PromosTab() {
  const { toast, toastError, confirm } = useUI();
  const { data, error, loading, reload } = useAdminFetch('/admin/promos');
  const [modal, setModal] = useState(null); // null | 'new' | promo
  const promos = data?.promos || [];

  const toggle = async (p) => {
    try { await api(`/admin/promos/${encodeURIComponent(p.code)}`, { method: 'PATCH', body: { active: !p.active } }); toast(`${p.code} ${p.active ? 'turned off' : 'turned on'}`, { type: 'ok' }); reload(); } catch (err) { toastError(err); }
  };
  const remove = async (p) => {
    if (!(await confirm({ title: `Delete ${p.code}?`, text: `Customers will no longer be able to use it. It has been used ${p.uses || 0} time(s). To pause it instead, turn it off.`, confirmLabel: 'Delete code' }))) return;
    try { await api(`/admin/promos/${encodeURIComponent(p.code)}`, { method: 'DELETE' }); toast(`${p.code} deleted`, { type: 'ok' }); reload(); } catch (err) { toastError(err); }
  };

  return (
    <>
      <div className="d-flex justify-content-between align-items-center flex-wrap gap-2 mb-3">
        <p className="mb-0 text-body-secondary">Promo codes customers can enter at checkout.</p>
        <button type="button" className="btn btn-dark" onClick={() => setModal('new')}><i className="bi bi-plus-lg" aria-hidden="true" />New promo code</button>
      </div>
      <TabState loading={loading} error={error} reload={reload} hasData={Boolean(data)}>
        {promos.length ? (
          <div className="table-responsive panel p-0">
            <table className="table align-middle mb-0 dash-table adm-table">
              <thead><tr><th scope="col">Code</th><th scope="col">Discount</th><th scope="col">Rules</th><th scope="col">Used</th><th scope="col">Dates</th><th scope="col">Status</th><th scope="col"><span className="visually-hidden">Actions</span></th></tr></thead>
              <tbody>{promos.map((p) => {
                const [label, cls] = promoState(p);
                return (
                  <tr key={p.code}>
                    <td data-label="Code"><strong className="adm-code">{p.code}</strong>{p.description && <><br /><small className="text-body-secondary">{p.description}</small></>}</td>
                    <td data-label="Discount">{promoText(p)}</td>
                    <td data-label="Rules" className="small">{p.minOrder ? `Min ${rs(p.minOrder)}` : 'No minimum'}{p.firstOrderOnly && <><br />First order only</>}</td>
                    <td data-label="Used">{p.uses || 0}{p.maxUses ? ` / ${p.maxUses}` : ''}</td>
                    <td data-label="Dates" className="small text-nowrap">{p.startsAt ? `From ${fmtDate(p.startsAt)}` : 'From now'}<br />{p.expiresAt ? `Until ${fmtDate(p.expiresAt)}` : 'No end date'}</td>
                    <td data-label="Status"><span className={`status-tag ${cls}`}>{label}</span></td>
                    <td data-label="Actions" className="text-end text-nowrap">
                      <div className="form-check form-switch d-inline-block me-2 align-middle mb-0">
                        <input className="form-check-input" type="checkbox" role="switch" id={`pa-${p.code}`} checked={Boolean(p.active)} onChange={() => toggle(p)} />
                        <label className="form-check-label visually-hidden" htmlFor={`pa-${p.code}`}>{p.code} active</label>
                      </div>
                      <button type="button" className="btn btn-sm btn-outline-dark me-1" onClick={() => setModal(p)}>Edit<span className="visually-hidden"> {p.code}</span></button>
                      <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => remove(p)} aria-label={`Delete ${p.code}`}><i className="bi bi-trash" aria-hidden="true" /></button>
                    </td>
                  </tr>
                );
              })}</tbody>
            </table>
          </div>
        ) : <EmptyState title="No promo codes" text="Create a code to give customers a discount." />}
      </TabState>
      {modal && <PromoModal promo={modal === 'new' ? null : modal} onClose={() => setModal(null)} onSaved={() => { setModal(null); reload(); }} />}
    </>
  );
}
