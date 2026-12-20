import { useState } from 'react';
import { api } from '../../lib/api.js';
import { AREA_COORDS, COMSATS_LAHORE } from '../../lib/data.js';
import { PHONE_RE, normPhone } from '../../lib/format.js';
import { useUI } from '../../context/UIContext.jsx';
import ImagePicker from '../ImagePicker.jsx';
import { vendorLogoUrl } from '../Common.jsx';
import MapPicker from '../MapPicker.jsx';

// Shown Monday first; the data uses 0 = Sunday.
const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
const DAY_NAME = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const DEFAULT_DAY = { closed: false, open: '11:00', close: '23:00' };

const formFrom = (s) => ({
  logo: s.logo || '', cover: s.cover || '', color: s.color || '#202124',
  kind: s.kind || '', phone: s.phone || '', address: s.address || '',
  etaMin: String(s.eta?.[0] ?? 30), etaMax: String(s.eta?.[1] ?? 45),
  deliveryFee: String(s.deliveryFee ?? 0), minOrder: String(s.minOrder ?? 0), freeDeliveryOver: String(s.freeDeliveryOver ?? 0),
  allDay: !(s.hours && s.hours.length === 7),
  hours: s.hours && s.hours.length === 7 ? s.hours.map((h) => ({ closed: Boolean(h.closed), open: h.open || '11:00', close: h.close || '23:00' })) : Array.from({ length: 7 }, () => ({ ...DEFAULT_DAY })),
  pin: s.location && Number.isFinite(s.location.lat) ? { lat: s.location.lat, lng: s.location.lng } : null,
});

/** Turns the form into a PATCH body holding only what changed. */
function diff(f, base) {
  const out = {};
  ['logo', 'cover', 'color', 'kind', 'address'].forEach((key) => { if (f[key] !== base[key]) out[key] = typeof f[key] === 'string' ? f[key].trim() : f[key]; });
  if (normPhone(f.phone) !== normPhone(base.phone)) out.phone = normPhone(f.phone);
  ['etaMin', 'etaMax', 'deliveryFee', 'minOrder', 'freeDeliveryOver'].forEach((key) => { if (f[key] !== base[key]) out[key] = Number(f[key]); });
  if (out.etaMin !== undefined || out.etaMax !== undefined) { out.etaMin = Number(f.etaMin); out.etaMax = Number(f.etaMax); }
  const hours = f.allDay ? [] : f.hours;
  const baseHours = base.allDay ? [] : base.hours;
  if (JSON.stringify(hours) !== JSON.stringify(baseHours)) out.hours = hours;
  if (f.pin && JSON.stringify(f.pin) !== JSON.stringify(base.pin)) out.pin = f.pin;
  return out;
}

function HoursEditor({ f, setF }) {
  const setDay = (i, patch) => setF({ ...f, hours: f.hours.map((h, n) => (n === i ? { ...h, ...patch } : h)) });
  const copyMonday = () => setF({ ...f, hours: f.hours.map(() => ({ ...f.hours[1] })) });
  return (
    <fieldset className="panel">
      <legend className="panel-title">Opening hours</legend>
      <div className="form-check form-switch mb-3">
        <input className="form-check-input" type="checkbox" role="switch" id="allDay" checked={f.allDay} onChange={(e) => setF({ ...f, allDay: e.target.checked })} />
        <label className="form-check-label fw-semibold" htmlFor="allDay">Open 24 hours (whenever the “Taking orders” switch is on)</label>
      </div>
      {!f.allDay && (
        <>
          <div className="hours-grid" role="table" aria-label="Opening hours by day">
            {DAY_ORDER.map((i) => {
              const h = f.hours[i];
              const overnight = !h.closed && h.close <= h.open;
              return (
                <div key={i} className={`hours-row ${h.closed ? 'closed' : ''}`} role="row">
                  <span className="hours-day" role="rowheader">{DAY_NAME[i]}</span>
                  <span role="cell" className="form-check m-0">
                    <input className="form-check-input" type="checkbox" id={`hc-${i}`} checked={h.closed} onChange={(e) => setDay(i, { closed: e.target.checked })} />
                    <label className="form-check-label" htmlFor={`hc-${i}`}>Closed</label>
                  </span>
                  <span role="cell" className="hours-times">
                    <label className="visually-hidden" htmlFor={`ho-${i}`}>{DAY_NAME[i]} opens at</label>
                    <input id={`ho-${i}`} type="time" className="form-control" value={h.open} disabled={h.closed} onChange={(e) => setDay(i, { open: e.target.value })} />
                    <span aria-hidden="true">to</span>
                    <label className="visually-hidden" htmlFor={`hx-${i}`}>{DAY_NAME[i]} closes at</label>
                    <input id={`hx-${i}`} type="time" className="form-control" value={h.close} disabled={h.closed} onChange={(e) => setDay(i, { close: e.target.value })} />
                  </span>
                  <span role="cell" className="small text-body-secondary">{overnight ? 'past midnight' : ''}</span>
                </div>
              );
            })}
          </div>
          <button type="button" className="btn btn-sm btn-outline-dark mt-2" onClick={copyMonday}><i className="bi bi-files" aria-hidden="true" /> Copy Monday to all days</button>
          <p className="small text-body-secondary mt-2 mb-0">Closing time earlier than opening time means you close after midnight.</p>
        </>
      )}
    </fieldset>
  );
}

/** Store & hours tab: photos, details, delivery settings, opening hours and map pin. Saves only changed fields. */
export default function StorePanel({ store, onStore }) {
  const defaultLogo = vendorLogoUrl({ id: store.id });
  const { toast } = useUI();
  const [base, setBase] = useState(() => formFrom(store));
  const [f, setF] = useState(base);
  const [errs, setErrs] = useState([]);
  const [busy, setBusy] = useState(false);
  const set = (key) => (e) => setF({ ...f, [key]: e.target.value });
  const changes = diff(f, base);
  const dirty = Object.keys(changes).length > 0;
  const center = f.pin ? [f.pin.lat, f.pin.lng] : AREA_COORDS[store.area] || COMSATS_LAHORE;

  const save = async (e) => {
    e?.preventDefault();
    const x = [];
    if (changes.kind !== undefined && changes.kind.length < 2) x.push('Enter what you sell, e.g. Burgers.');
    if (changes.address !== undefined && changes.address.length < 8) x.push('Enter your full address.');
    if (changes.phone !== undefined && changes.phone && !PHONE_RE.test(changes.phone)) x.push('Enter a contact number like 0300 1234567.');
    const nums = { etaMin: 'Fastest time', etaMax: 'Slowest time', deliveryFee: 'Delivery fee', minOrder: 'Minimum order', freeDeliveryOver: 'Free delivery over' };
    Object.entries(nums).forEach(([key, label]) => { const v = Number(f[key]); if (f[key] === '' || !Number.isFinite(v) || v < 0) x.push(`${label}: enter a number.`); });
    if (Number(f.etaMax) < Number(f.etaMin)) x.push('Slowest time must be the same as or more than the fastest time.');
    if (!f.allDay && f.hours.every((h) => h.closed)) x.push('You are closed every day. Open at least one day, or turn on “Open 24 hours”.');
    setErrs(x);
    if (x.length || !dirty) return;
    setBusy(true);
    try {
      const res = await api('/partner/store', { method: 'PATCH', body: changes });
      const next = formFrom(res.store);
      setBase(next); setF(next);
      onStore(res.store);
      toast('Store details saved', { icon: 'bi-check2-circle', type: 'ok' });
    } catch (err) { setErrs([err.message]); } finally { setBusy(false); }
  };

  return (
    <form noValidate onSubmit={save} className="store-form">
      {errs.length > 0 && <div className="form-error-summary" role="alert"><strong>Please fix:</strong><ul>{errs.map((t) => <li key={t}>{t}</li>)}</ul></div>}

      <section className="panel">
        <h2 className="panel-title">Photos</h2>
        <div className="row g-4">
          <div className="col-md-5"><ImagePicker label="Logo" shape="square" value={f.logo} fallbackSrc={defaultLogo} onChange={(logo) => setF((c) => ({ ...c, logo }))} hint="Square logo. Shown next to your name." /></div>
          <div className="col-md-7"><ImagePicker listingId={store.id} label="Cover photo" shape="wide" allowRemove={false} value={f.cover} onChange={(cover) => cover && setF((c) => ({ ...c, cover }))} hint="A wide photo of your food or shop." /></div>
          {!f.logo && !defaultLogo && (
            <div className="col-12 d-flex align-items-center gap-2">
              <label htmlFor="stColor" className="form-label mb-0">Logo colour (used when there is no logo photo)</label>
              <input id="stColor" type="color" className="form-control form-control-color" value={f.color} onChange={set('color')} />
            </div>
          )}
        </div>
      </section>

      <section className="panel">
        <h2 className="panel-title">Store details</h2>
        <div className="row g-3">
          <div className="col-sm-6"><label htmlFor="stKind" className="form-label">What do you sell?</label><input id="stKind" className="form-control" maxLength={40} value={f.kind} onChange={set('kind')} /></div>
          <div className="col-sm-6"><label htmlFor="stPhone" className="form-label">Store phone</label><input id="stPhone" type="tel" className="form-control" placeholder="03XX XXXXXXX" value={f.phone} onChange={set('phone')} /></div>
          <div className="col-12"><label htmlFor="stAddr" className="form-label">Full address</label><input id="stAddr" className="form-control" maxLength={200} value={f.address} onChange={set('address')} /></div>
        </div>
      </section>

      <section className="panel">
        <h2 className="panel-title">Delivery settings</h2>
        <div className="row g-3">
          <div className="col-6 col-md-4"><label htmlFor="stEtaMin" className="form-label">Fastest time (min)</label><input id="stEtaMin" type="number" min="5" max="180" inputMode="numeric" className="form-control" value={f.etaMin} onChange={set('etaMin')} /></div>
          <div className="col-6 col-md-4"><label htmlFor="stEtaMax" className="form-label">Slowest time (min)</label><input id="stEtaMax" type="number" min="5" max="240" inputMode="numeric" className="form-control" value={f.etaMax} onChange={set('etaMax')} /></div>
          <div className="col-6 col-md-4"><label htmlFor="stFee" className="form-label">Delivery fee (Rs.)</label><input id="stFee" type="number" min="0" max="1000" inputMode="numeric" className="form-control" value={f.deliveryFee} onChange={set('deliveryFee')} /></div>
          <div className="col-6 col-md-4"><label htmlFor="stMin" className="form-label">Minimum order (Rs.)</label><input id="stMin" type="number" min="0" inputMode="numeric" className="form-control" value={f.minOrder} onChange={set('minOrder')} /></div>
          <div className="col-12 col-md-4"><label htmlFor="stFree" className="form-label">Free delivery over (Rs.)</label><input id="stFree" type="number" min="0" inputMode="numeric" className="form-control" aria-describedby="stFreeHint" value={f.freeDeliveryOver} onChange={set('freeDeliveryOver')} />
            <span id="stFreeHint" className="form-text">0 = never free</span></div>
        </div>
      </section>

      <HoursEditor f={f} setF={setF} />

      <section className="panel">
        <h2 className="panel-title">Shop location</h2>
        <p className="small mb-2">Drag the pin to your shop's exact location — customers within 12 km can order.</p>
        <MapPicker value={f.pin} onChange={(pin) => setF((c) => ({ ...c, pin }))} center={center} height={320} label="Your shop's location on the map" />
      </section>

      <div className={`save-bar ${dirty ? 'dirty' : ''}`}>
        <span aria-live="polite">{dirty ? 'You have unsaved changes' : 'All changes saved'}</span>
        <div className="d-flex gap-2">
          {dirty && <button type="button" className="btn btn-link text-body" onClick={() => { setF(base); setErrs([]); }}>Undo changes</button>}
          <button type="submit" className="btn btn-mango btn-lg" disabled={busy || !dirty}>{busy ? 'Saving…' : 'Save changes'}</button>
        </div>
      </div>
    </form>
  );
}
