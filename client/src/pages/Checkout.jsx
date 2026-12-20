import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AREAS, AREA_COORDS, COMSATS_LAHORE, inLahore } from '../lib/data.js';
import { rs, plural, PHONE_RE, EMAIL_RE, normPhone } from '../lib/format.js';
import { api } from '../lib/api.js';
import { useCart } from '../context/CartContext.jsx';
import { useAuth } from '../context/AuthContext.jsx';
import { useUI } from '../context/UIContext.jsx';
import { useCatalog } from '../context/CatalogContext.jsx';
import { useOrders } from '../context/OrdersContext.jsx';
import { EmptyState } from '../components/Common.jsx';
import { Totals, PromoBox, optionsText } from '../components/Basket.jsx';
import MapPicker from '../components/MapPicker.jsx';
import { addrIcon } from '../components/Overlays.jsx';
import useTitle from '../lib/useTitle.js';
import { playSound, primeAudio } from '../lib/notify.js';

const pinOf = (a) => (a && Number.isFinite(a.lat) && Number.isFinite(a.lng) ? { lat: a.lat, lng: a.lng } : null);

/** Field with a label, error text and aria wiring */
function Field({ id, label, req, opt, error, help, children }) {
  return (
    <>
      <label htmlFor={id} className="form-label">{label} {req && <span className="req">required</span>}{opt && <span className="opt">optional</span>}</label>
      {children}
      {help && <div className="form-text" id={`${id}Help`}>{help}</div>}
      <div className="invalid-feedback" id={`${id}Err`} style={error ? { display: 'block' } : undefined}>{error}</div>
    </>
  );
}

export default function Checkout() {
  useTitle('Checkout — Mangao');
  const cart = useCart();
  const { user, addresses, reloadAddresses } = useAuth();
  const { toast } = useUI();
  const { reload: reloadCatalog } = useCatalog();
  const { setOrders } = useOrders();
  const navigate = useNavigate();
  const pickup = cart.mode === 'pickup';
  const addr = addresses.find((a) => a.id === cart.addressId) || addresses.find((a) => a.isDefault) || addresses[0];

  const [f, setF] = useState(() => ({
    name: user?.name || '', phone: user?.phone || '', email: user?.email || '',
    address: addr?.line || '', landmark: addr?.landmark || '', area: addr?.area || '', pin: pinOf(addr),
    riderNote: '', pickupNote: '', saveAddress: true, notes: '',
  }));
  const [errors, setErrors] = useState({});
  const [summary, setSummary] = useState(null);
  const [busy, setBusy] = useState(false);
  const topRef = useRef(null);
  const set = (k) => (e) => { const v = e.target.type === 'checkbox' ? e.target.checked : e.target.value; setF((x) => ({ ...x, [k]: v })); setErrors((x) => ({ ...x, [k]: undefined })); };

  useEffect(() => { if (summary) topRef.current?.focus(); }, [summary]);

  if (!cart.count) {
    return (
      <section className="container-xl page-pad" aria-labelledby="checkoutTitle">
        <Link to="/" className="back-link"><i className="bi bi-arrow-left" aria-hidden="true" /> Keep shopping</Link>
        <h1 id="checkoutTitle" className="mt-2">Checkout</h1>
        <EmptyState title="Nothing to check out yet" text="Your basket is empty. Add a few things and come back here to place your order.">
          <Link to="/browse" className="btn btn-mango">Browse products</Link>
        </EmptyState>
      </section>
    );
  }

  const blocked = [
    ...cart.shortfalls.map((s) => `Add ${rs(s.short)} more from ${s.vendor.name} to reach its delivery minimum, or switch to Pickup.`),
    ...cart.problems,
  ];

  const validate = () => {
    const e = {};
    if (!pickup) {
      if (!f.address.trim()) e.address = 'Enter your delivery address.';
      else if (f.address.trim().length < 8) e.address = 'Add a bit more detail, such as house number and street.';
      if (f.landmark.trim().length > 80) e.landmark = 'Keep the landmark under 80 characters.';
      if (!f.pin) e.pin = 'Drop a pin on the map to show exactly where to deliver.';
      else if (!inLahore(f.pin.lat, f.pin.lng)) e.pin = 'Your pin is outside Lahore. Move it to your delivery spot.';
    }
    if (!f.name.trim()) e.name = 'Enter your name.';
    else if (f.name.trim().length < 2) e.name = 'Your name should be at least 2 characters.';
    const phone = normPhone(f.phone.trim());
    if (!phone && !f.email.trim()) e.phone = 'Add a mobile number or an email so you can be reached about the order.';
    if (phone && !PHONE_RE.test(phone)) e.phone = 'Enter a Pakistani mobile number like 0300 1234567.';
    if (f.email.trim() && !EMAIL_RE.test(f.email.trim())) e.email = 'Enter an email like name@example.com.';
    return e;
  };

  const submit = async (ev) => {
    ev.preventDefault();
    if (!user) { navigate('/login', { state: { from: '/checkout', reason: 'Log in to place your order. Your basket is saved.' } }); return; }
    const e = validate();
    setErrors(e);
    const msgs = [...Object.values(e), ...blocked];
    if (msgs.length) { setSummary({ title: `Please fix ${plural(msgs.length, 'thing')}:`, items: msgs }); return; }
    setSummary(null);
    setBusy(true);
    primeAudio(); // unlock audio during the click, so the 'placed' sound can play when the server answers
    try {
      const res = await api('/orders', {
        method: 'POST',
        body: {
          mode: cart.mode,
          items: cart.lines.map((l) => ({ productId: l.productId, qty: l.qty, options: l.options })),
          contact: { name: f.name.trim(), phone: f.phone.trim(), email: f.email.trim() },
          address: pickup ? '' : f.address.trim(), area: pickup ? '' : f.area,
          landmark: pickup ? '' : f.landmark.trim(), pin: pickup ? undefined : f.pin,
          riderNote: f.riderNote.trim(), pickupNote: f.pickupNote.trim(),
          saveAddress: !pickup && f.saveAddress, notes: f.notes.trim(),
          tip: cart.tip, promo: cart.promo ? cart.promo.code : '',
        },
      });
      setOrders((list) => [...res.orders, ...list]);
      playSound('placed');
      cart.clear();
      cart.setTip(null);
      reloadAddresses().catch(() => {});
      if (res.orders.length > 1) {
        navigate('/orders');
        toast(`${res.orders.length} orders placed — one for each place`, { icon: 'bi-bag-check-fill', type: 'ok', ms: 4500 });
      } else {
        navigate(`/track/${res.orders[0].id}`);
        toast(`Order ${res.orders[0].id} placed`, { icon: 'bi-bag-check-fill', type: 'ok' });
      }
    } catch (err) {
      setSummary({ title: "Your order wasn't placed.", items: [err.message] });
      if (err.status === 400) reloadCatalog();
    } finally {
      setBusy(false);
    }
  };

  const inv = (k) => (errors[k] ? 'is-invalid' : '');
  const mapCenter = AREA_COORDS[f.area] || COMSATS_LAHORE;
  const pickSaved = (a) => {
    const pin = pinOf(a);
    setF((x) => ({ ...x, address: a.line, landmark: a.landmark || '', area: a.area || '', pin: pin || x.pin }));
    setErrors((x) => ({ ...x, address: undefined, landmark: undefined, pin: pin ? undefined : x.pin }));
    cart.setAddressId(a.id);
  };

  return (
    <section className="container-xl page-pad" aria-labelledby="checkoutTitle">
      <Link to="/" className="back-link"><i className="bi bi-arrow-left" aria-hidden="true" /> Keep shopping</Link>
      <h1 id="checkoutTitle" className="mt-2">Checkout</h1>
      {!user && <p className="demo-note"><i className="bi bi-info-circle" aria-hidden="true" /> You'll be asked to log in when you place the order. Your basket stays saved.</p>}
      <div className="checkout-grid">
        <form id="checkoutForm" noValidate onSubmit={submit}>
          {summary && (
            <div className="form-error-summary" role="alert" tabIndex={-1} ref={topRef}>
              <strong>{summary.title}</strong>
              <ul>{summary.items.map((t) => <li key={t}>{t}</li>)}</ul>
            </div>
          )}

          <fieldset className="panel">
            <legend className="panel-title"><span className="step-no" aria-hidden="true">1</span>How do you want it?</legend>
            <div className="mode-cards" role="radiogroup" aria-label="Order mode">
              <label className="mode-card"><input type="radio" name="coMode" value="delivery" checked={!pickup} onChange={() => cart.setMode('delivery')} /><span><i className="bi bi-bicycle" aria-hidden="true" /><strong>Delivery</strong><small>To your door</small></span></label>
              <label className="mode-card"><input type="radio" name="coMode" value="pickup" checked={pickup} onChange={() => cart.setMode('pickup')} /><span><i className="bi bi-bag" aria-hidden="true" /><strong>Pickup</strong><small>Collect it yourself, no delivery fee</small></span></label>
            </div>
            {!pickup ? (
              <div className="mt-3">
                {addresses.length > 0 && (
                  <div className="mb-3">
                    <span className="form-label d-block" id="savedAddrLabel">Use a saved address</span>
                    <div className="saved-addr-row" role="group" aria-labelledby="savedAddrLabel">
                      {addresses.map((a) => (
                        <button key={a.id} type="button" className="chip" aria-pressed={cart.addressId === a.id} onClick={() => pickSaved(a)}>
                          <i className={`bi ${addrIcon(a.label)}`} aria-hidden="true" />{a.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
                <div className="mb-3">
                  <Field id="coAddress" label="Street address" req error={errors.address} help="House no., street and block.">
                    <textarea id="coAddress" className={`form-control ${inv('address')}`} rows={2} maxLength={200} placeholder="e.g. House 12, Street 4, Block C"
                      autoComplete="street-address" aria-invalid={Boolean(errors.address)} aria-describedby="coAddressHelp coAddressErr" value={f.address} onChange={set('address')} />
                  </Field>
                </div>
                <div className="row g-3">
                  <div className="col-sm-6">
                    <Field id="coLandmark" label="Landmark" opt error={errors.landmark}>
                      <input id="coLandmark" className={`form-control ${inv('landmark')}`} maxLength={80} placeholder="e.g. near Hafeez Centre"
                        aria-invalid={Boolean(errors.landmark)} aria-describedby="coLandmarkErr" value={f.landmark} onChange={set('landmark')} />
                    </Field>
                  </div>
                  <div className="col-sm-6">
                    <Field id="coArea" label="Area" opt>
                      <select id="coArea" className="form-select" value={f.area} onChange={set('area')}>
                        <option value="">Choose an area</option>
                        {AREAS.map((a) => <option key={a}>{a}</option>)}
                      </select>
                    </Field>
                  </div>
                </div>
                <div className="mt-3">
                  <span className="form-label d-block" id="coPinLabel">Your exact spot on the map <span className="req">required</span></span>
                  <p className="form-text mt-0 mb-2" id="coPinHelp">Tap the map, or drag the pin, to the door the rider should come to.</p>
                  <div id="coPin" role="group" className={`pin-field ${errors.pin ? 'is-invalid' : ''}`} aria-labelledby="coPinLabel" aria-describedby="coPinHelp coPinErr">
                    <MapPicker value={f.pin} center={mapCenter} height={300} label="Delivery location map"
                      onChange={(pin) => { setF((x) => ({ ...x, pin })); setErrors((x) => ({ ...x, pin: undefined })); }} />
                  </div>
                  <div className="invalid-feedback" id="coPinErr" style={errors.pin ? { display: 'block' } : undefined}>{errors.pin}</div>
                </div>
                <div className="row g-3 mt-0">
                  <div className="col-12">
                    <Field id="coRiderNote" label="Note for rider" opt>
                      <input id="coRiderNote" className="form-control" maxLength={80} placeholder="e.g. Ring the bell twice" value={f.riderNote} onChange={set('riderNote')} />
                    </Field>
                  </div>
                </div>
                <div className="form-check mt-2">
                  <input className="form-check-input" type="checkbox" id="coSaveAddr" checked={f.saveAddress} onChange={set('saveAddress')} />
                  <label className="form-check-label small" htmlFor="coSaveAddr">Save this address to my account</label>
                </div>
              </div>
            ) : (
              <div className="mt-3">
                <div className="pickup-info">
                  <strong>Pickup points</strong>
                  <ul className="mb-0 mt-1 ps-3">{cart.groups.map((g) => <li key={g.vendor.id}>{g.vendor.name}, {g.vendor.area} — ready in about {Math.max(10, g.vendor.eta[0] - 10)} min</li>)}</ul>
                </div>
                <label htmlFor="coPickupNote" className="form-label mt-2">Pickup note <span className="opt">optional</span></label>
                <input id="coPickupNote" className="form-control" maxLength={80} placeholder="e.g. I'll arrive in a white car" value={f.pickupNote} onChange={set('pickupNote')} />
              </div>
            )}
          </fieldset>

          <fieldset className="panel">
            <legend className="panel-title"><span className="step-no" aria-hidden="true">2</span>Your details</legend>
            <div className="row g-3">
              <div className="col-12">
                <Field id="coName" label="Full name" req error={errors.name}>
                  <input id="coName" className={`form-control ${inv('name')}`} autoComplete="name" maxLength={60} aria-invalid={Boolean(errors.name)} aria-describedby="coNameErr" value={f.name} onChange={set('name')} />
                </Field>
              </div>
              <div className="col-sm-6">
                <Field id="coPhone" label="Mobile number" error={errors.phone}>
                  <input id="coPhone" className={`form-control ${inv('phone')}`} type="tel" inputMode="tel" autoComplete="tel" placeholder="03XX XXXXXXX" aria-invalid={Boolean(errors.phone)} aria-describedby="coPhoneErr coContactHelp" value={f.phone} onChange={set('phone')} />
                </Field>
              </div>
              <div className="col-sm-6">
                <Field id="coEmail" label="Email" error={errors.email}>
                  <input id="coEmail" className={`form-control ${inv('email')}`} type="email" autoComplete="email" placeholder="you@example.com" aria-invalid={Boolean(errors.email)} aria-describedby="coEmailErr coContactHelp" value={f.email} onChange={set('email')} />
                </Field>
              </div>
              <div className="col-12"><div className="form-text mt-0" id="coContactHelp">Give at least one way to reach you — a mobile number or an email.</div></div>
            </div>
          </fieldset>

          <fieldset className="panel">
            <legend className="panel-title"><span className="step-no" aria-hidden="true">3</span>Payment and extras</legend>
            <div className="row g-3">
              <div className="col-12">
                <p className="pay-cash-note"><i className="bi bi-cash-stack" aria-hidden="true" />
                  <span><strong>Payment: Cash {pickup ? 'at pickup' : 'on delivery'}</strong>
                    <small>{pickup ? 'Pay at the counter when you collect your order.' : 'Pay the rider when your order arrives.'} Cash is the only option for now.</small></span>
                </p>
              </div>
              {!pickup && (
                <div className="col-12">
                  <span className="form-label d-block" id="tipLabel">Tip your rider <span className="opt">optional, 100% goes to the rider</span></span>
                  <div className="tip-row" role="radiogroup" aria-labelledby="tipLabel">
                    {[0, 50, 100, 150].map((t) => (
                      <label className="tip-opt" key={t}><input type="radio" name="coTip" value={t} checked={cart.tip === t} onChange={() => cart.setTip(t)} /><span>{t ? rs(t) : 'No tip'}</span></label>
                    ))}
                  </div>
                </div>
              )}
              <div className="col-12">
                <label htmlFor="coNotes" className="form-label">Order notes <span className="opt">optional</span></label>
                <textarea id="coNotes" className="form-control" rows={2} maxLength={200} placeholder="e.g. No onions in the burger" aria-describedby="coNotesCount" value={f.notes} onChange={set('notes')} />
                <div className="form-text text-end" id="coNotesCount">{f.notes.length} / 200</div>
              </div>
            </div>
          </fieldset>
        </form>

        <aside className="panel summary-panel" aria-labelledby="summaryTitle">
          <h2 id="summaryTitle" className="panel-title">Order summary</h2>
          {cart.groups.map((g) => (
            <div key={g.vendor.id}>
              <p className="summary-vendor mb-1">{g.vendor.name}</p>
              {g.lines.map((l) => (
                <div className="summary-line" key={l.key}>
                  <span>{l.qty} × {l.product.name}{l.chosen.length > 0 && <small className="line-opts">{optionsText(l.chosen)}</small>}</span>
                  <span>{rs(l.unit * l.qty)}</span>
                </div>
              ))}
            </div>
          ))}
          <div className="mt-2"><Totals withTip /></div>
          {cart.groups.length > 1 && <p className="tiny-note">Each place prepares its part separately, so you'll get {cart.groups.length} order numbers to track.</p>}
          {blocked.map((t) => <p className="min-warn" key={t}><i className="bi bi-exclamation-circle" aria-hidden="true" /><span>{t}</span></p>)}
          <div className="promo-form mt-3"><PromoBox id="coPromo" /></div>
          <button type="submit" form="checkoutForm" className="btn btn-mango btn-lg w-100 mt-3" disabled={busy}>
            {busy ? <><span className="spinner-border spinner-border-sm" aria-hidden="true" /> Placing order…</> : `Place order · ${rs(cart.totals(true).total)}`}
          </button>
          <p className="tiny-note">Your order is sent straight to the store. You can follow it live on the tracking page.</p>
        </aside>
      </div>
    </section>
  );
}
