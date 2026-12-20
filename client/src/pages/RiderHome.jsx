import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { STATUS_LABEL, statusClass } from '../lib/data.js';
import { rs, fmtDate, agoText, plural } from '../lib/format.js';
import { api } from '../lib/api.js';
import usePolling from '../lib/usePolling.js';
import { notify, primeAudio } from '../lib/notify.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useUI } from '../context/UIContext.jsx';
import { EmptyState, Loading } from '../components/Common.jsx';
import { SoundToggle } from '../components/NotificationHost.jsx';
import useTitle from '../lib/useTitle.js';
import Mangi from '../components/Mangi.jsx';

const MapView = lazy(() => import('../components/MapView.jsx'));

const GPS_EVERY_MS = 8000;
const hasPoint = (p) => p && Number.isFinite(p.lat) && Number.isFinite(p.lng);
const mapsDir = (p) => `https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`;
const optionText = (i) => (i.options || []).map((op) => op.name).filter(Boolean).join(', ');

/**
 * Shares the phone's GPS while `active` is true: watchPosition, at most one POST per 15 s
 * (also re-sends the last fix every 15 s when standing still). Returns { state, error, lastSent, accuracy }.
 */
function useGpsSharing(active) {
  const [state, setState] = useState('off'); // off | waiting | sharing | denied | unsupported
  const [error, setError] = useState('');
  const [lastSent, setLastSent] = useState(0);
  const [accuracy, setAccuracy] = useState(null);
  const r = useRef({ last: null, lastPost: 0, sending: false, wakeLock: null });

  useEffect(() => {
    if (!active) { setState('off'); return undefined; }
    if (!navigator.geolocation) { setState('unsupported'); setError("This browser can't share location. Use Chrome or Safari on your phone."); return undefined; }
    const s = r.current;
    setState('waiting'); setError('');
    const send = async (force = false) => {
      if (!s.last || s.sending) return;
      if (!force && Date.now() - s.lastPost < GPS_EVERY_MS) return;
      s.sending = true; s.lastPost = Date.now();
      try {
        await api('/rider/me/location', { method: 'POST', body: s.last });
        setLastSent(Date.now()); setError(''); setState('sharing');
      } catch (err) { setError(err.status === 429 ? 'Sending location too often — slowing down.' : err.message); } finally { s.sending = false; }
    };
    const watchId = navigator.geolocation.watchPosition((pos) => {
      s.last = { lat: pos.coords.latitude, lng: pos.coords.longitude, accuracy: pos.coords.accuracy };
      setAccuracy(pos.coords.accuracy);
      send();
    }, (err) => {
      if (err.code === 1) { setState('denied'); setError('Location is blocked. Allow location for this site in your phone settings, then reload this page.'); return; }
      setError('Waiting for GPS… make sure location is turned on.');
    }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 30000 });
    const beat = setInterval(() => send(), 5000);
    navigator.wakeLock?.request('screen').then((lock) => { s.wakeLock = lock; }).catch(() => {});
    return () => {
      navigator.geolocation.clearWatch(watchId);
      clearInterval(beat);
      s.wakeLock?.release?.().catch?.(() => {});
      s.wakeLock = null;
    };
  }, [active]);

  return { state, error, lastSent, accuracy };
}

function JobCard({ order: o, onStep }) {
  const cash = o.payment === 'Cash';
  const picked = o.status === 'on_the_way';
  const [busy, setBusy] = useState(false);
  const [showMap, setShowMap] = useState(false);
  const step = async (s) => { setBusy(true); try { await onStep(o, s); } finally { setBusy(false); } };
  const notReady = ['placed', 'accepted', 'preparing'].includes(o.status);
  return (
    <article className={`job-card ${picked ? 'picked' : ''}`} aria-labelledby={`job-${o.id}`}>
      <div className="job-head">
        <h3 id={`job-${o.id}`} className="h5 mb-0">{o.id}</h3>
        <span className={`status-tag ${statusClass(o.status)}`}>{STATUS_LABEL[o.status]}</span>
      </div>

      {cash && o.total > 0 && (
        <p className="job-cash"><i className="bi bi-cash-coin" aria-hidden="true" /> Collect <strong>{rs(o.total)}</strong> cash</p>
      )}
      {!cash && <p className="job-cash paid"><i className="bi bi-check2-circle" aria-hidden="true" /> Already paid — collect nothing</p>}

      <div className={`job-leg leg-store ${picked ? 'done' : ''}`}>
        <span className="leg-dot" aria-hidden="true">1</span>
        <div>
          <p className="leg-title">Pick up from <strong>{o.storeName}</strong></p>
          {(o.storeAddress || o.storeArea) && <p className="leg-line">{o.storeAddress || o.storeArea}</p>}
          <div className="leg-links">
            {hasPoint(o.storeLocation) && <a className="btn btn-sm btn-outline-dark" href={mapsDir(o.storeLocation)} target="_blank" rel="noopener noreferrer"><i className="bi bi-map" aria-hidden="true" /> Map to store</a>}
            {o.storePhone && <a className="btn btn-sm btn-outline-dark" href={`tel:${o.storePhone}`}><i className="bi bi-telephone" aria-hidden="true" /> Call store</a>}
          </div>
        </div>
      </div>
      <div className="job-leg leg-home">
        <span className="leg-dot" aria-hidden="true">2</span>
        <div>
          <p className="leg-title">Deliver to <strong>{o.contact?.name}</strong></p>
          <p className="leg-line">{o.address}</p>
          {o.landmark && <p className="leg-line"><i className="bi bi-signpost" aria-hidden="true" /> Near {o.landmark}</p>}
          {o.riderNote && <p className="leg-line"><i className="bi bi-chat-left-text" aria-hidden="true" /> {o.riderNote}</p>}
          <div className="leg-links">
            {o.contact?.phone && <a className="btn btn-sm btn-outline-dark" href={`tel:${o.contact.phone}`}><i className="bi bi-telephone" aria-hidden="true" /> Call {o.contact.phone}</a>}
            {hasPoint(o.destination) && <a className="btn btn-sm btn-dark" href={mapsDir(o.destination)} target="_blank" rel="noopener noreferrer"><i className="bi bi-sign-turn-right" aria-hidden="true" /> Open in Google Maps</a>}
          </div>
        </div>
      </div>

      {hasPoint(o.storeLocation) && hasPoint(o.destination) && (
        <div className="job-map">
          <button type="button" className="btn btn-sm btn-outline-dark" aria-expanded={showMap} onClick={() => setShowMap((v) => !v)}>
            <i className={`bi ${showMap ? 'bi-chevron-up' : 'bi-signpost-split'}`} aria-hidden="true" /> {showMap ? 'Hide route' : 'Show route'}
          </button>
          {showMap && (
            <Suspense fallback={<p className="small text-body-secondary mt-2">Loading map…</p>}>
              <MapView store={o.storeLocation} storeName={o.storeName} dest={{ ...o.destination, approximate: false }} label={`Route from ${o.storeName} to ${o.contact?.name || 'the customer'}`} />
            </Suspense>
          )}
        </div>
      )}

      <details className="job-items">
        <summary>{plural(o.items.reduce((t, i) => t + i.qty, 0), 'item')} in this order</summary>
        <ul className="dash-items">{o.items.map((i, n) => <li key={`${i.productId}-${n}`}><strong>{i.qty}×</strong> {i.name}{optionText(i) && <span className="dash-opts">{optionText(i)}</span>}</li>)}</ul>
      </details>

      <div className="job-actions">
        {!picked && (
          <button type="button" className="btn btn-mango btn-lg w-100" disabled={busy} onClick={() => step('on_the_way')}>
            <i className="bi bi-box-seam" aria-hidden="true" /> Picked up — on the way
          </button>
        )}
        {!picked && notReady && <p className="small text-body-secondary mt-1 mb-0">The store is still getting this order ready.</p>}
        {picked && (
          <button type="button" className="btn btn-dark btn-lg w-100" disabled={busy} onClick={() => step('delivered')}>
            <i className="bi bi-house-check" aria-hidden="true" /> Delivered{cash ? ` · got ${rs(o.total)}` : ''}
          </button>
        )}
      </div>
    </article>
  );
}

/** Home page for logged-in riders: online switch, money summary, jobs, GPS sharing. */
export default function RiderHome() {
  useTitle('Rider — Mangao');
  const { user, logout } = useAuth();
  const { toast, toastError, confirm } = useUI();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [vehicle, setVehicle] = useState('');
  const [savingOnline, setSavingOnline] = useState(false);
  const known = useRef(null);
  const statuses = useRef(new Map()); // job id → last status we saw
  const isRider = user?.role === 'rider';

  const load = useCallback(async () => {
    if (!isRider) return;
    try {
      const res = await api('/rider/me');
      const fresh = known.current ? res.active.filter((o) => !known.current.has(o.id)) : [];
      fresh.forEach((o) => notify({
        kind: 'assign', title: 'New delivery job',
        body: `${o.storeName} → ${o.contact?.name || 'customer'} · ${o.payment === 'Cash' ? `collect ${rs(o.total)}` : 'already paid'}`,
        href: '/rider',
      }));
      if (known.current) {
        // the store started cooking one of my jobs: time to head over
        res.active.forEach((o) => {
          const was = statuses.current.get(o.id);
          if (was && was !== o.status && o.status === 'preparing') {
            notify({ kind: 'status', sound: 'stage-preparing', title: `Being prepared · #${o.id}`, body: `${o.storeName} is preparing it. Head to the store for pickup.`, icon: 'bi-fire', stage: { steps: [], at: -1, tone: 'preparing' }, href: '/rider' });
          }
        });
        // a job I was carrying or about to collect was cancelled
        res.recent.forEach((o) => {
          if (statuses.current.has(o.id) && ['cancelled', 'rejected'].includes(o.status) && !['cancelled', 'rejected'].includes(statuses.current.get(o.id))) {
            notify({ kind: 'status', sound: 'stage-cancelled', title: `Job cancelled · #${o.id}`, body: `${o.storeName} → ${o.contact?.name || 'customer'} was cancelled. You don't need to deliver it.`, icon: 'bi-x-circle-fill', stage: { steps: [], at: -1, tone: 'cancelled' }, href: '/rider' });
          }
        });
      }
      statuses.current = new Map([...res.active, ...res.recent].map((o) => [o.id, o.status]));
      known.current = new Set([...(known.current || []), ...res.active.map((o) => o.id)]);
      setData(res);
      setVehicle((v) => v || res.rider.vehicle || '');
      setError('');
    } catch (err) { setError(err.message); }
  }, [isRider]);
  useEffect(() => { load(); }, [load]);
  usePolling(load, 12000, isRider, { whileHidden: true });

  const online = Boolean(data?.rider.online);
  const carrying = Boolean(data?.active.some((o) => o.status === 'on_the_way'));
  const gps = useGpsSharing(online && carrying);

  if (!user) {
    return (
      <section className="container-xl page-pad narrow">
        <EmptyState title="Rider login" text="Log in with your rider account to see your delivery jobs.">
          <Link className="btn btn-mango btn-lg" to="/login" state={{ from: '/rider' }}>Log in</Link>
        </EmptyState>
      </section>
    );
  }
  if (!isRider) {
    return (
      <section className="container-xl page-pad narrow" aria-labelledby="becomeRider">
        <div className="rider-join">
          <div className="rider-join-art" aria-hidden="true"><Mangi mood="ride" /></div>
          <p className="rider-kicker">Mangao rider portal</p>
          <h1 id="becomeRider" className="rider-hello">Deliver with Mangao</h1>
          <p className="rider-join-lead">You're logged in as <strong>{user.email}</strong>, which is a {user.role === 'partner' ? 'store owner' : user.role === 'admin' ? 'admin' : 'customer'} account, not a rider account.</p>
        </div>
        <ol className="rider-join-steps">
          <li><span>1</span><div><strong>Use your own account</strong><p>Sign up on Mangao with the email you want to ride with (or use this one).</p></div></li>
          <li><span>2</span><div><strong>Ask Mangao to add you</strong><p>Send that email to the Mangao team. An admin adds you under Admin → Riders.</p></div></li>
          <li><span>3</span><div><strong>Come back here</strong><p>Log in, open the rider portal and go online to start getting delivery jobs.</p></div></li>
        </ol>
        <div className="d-flex gap-2 flex-wrap mt-3">
          <Link className="btn btn-mango btn-lg" to="/help">Contact Mangao</Link>
          <button type="button" className="btn btn-outline-dark btn-lg" onClick={async () => { await logout(); }}>Log in as a rider</button>
        </div>
        <p className="small text-body-secondary mt-3 mb-0">Got a delivery link from a store? Open that link instead: it works without an account.</p>
      </section>
    );
  }
  if (!data) {
    return error
      ? <section className="container-xl page-pad narrow"><EmptyState mood="sad" title="Could not load your jobs" text={error}><button type="button" className="btn btn-mango" onClick={load}>Try again</button></EmptyState></section>
      : <Loading text="Loading your jobs…" />;
  }

  const setOnline = async (next) => {
    primeAudio();
    setSavingOnline(true);
    try {
      await api('/rider/me', { method: 'PATCH', body: { online: next } });
      toast(next ? 'You are online. New jobs will ring.' : 'You are offline. No new jobs.', { icon: next ? 'bi-broadcast' : 'bi-moon', type: 'ok' });
      await load();
    } catch (e) { toastError(e); } finally { setSavingOnline(false); }
  };
  const saveVehicle = async () => {
    if (vehicle.trim() === (data.rider.vehicle || '')) return;
    try { await api('/rider/me', { method: 'PATCH', body: { vehicle: vehicle.trim() } }); toast('Vehicle saved', { icon: 'bi-check2' }); load(); } catch (e) { toastError(e); }
  };
  const onStep = async (o, status) => {
    if (status === 'delivered' && !(await confirm({
      title: `Delivered ${o.id}?`,
      text: o.payment === 'Cash' ? `Only tap this after you hand over the order and collect ${rs(o.total)}.` : 'Only tap this after you hand over the order.',
      confirmLabel: 'Yes, delivered',
    }))) return;
    try {
      await api(`/rider/me/orders/${encodeURIComponent(o.id)}/status`, { method: 'POST', body: { status } });
      toast(status === 'delivered' ? 'Delivered. Great job!' : 'On the way. Your location is now shared with the customer.', { icon: 'bi-check2-circle', type: 'ok' });
    } catch (e) { toastError(e); }
    load();
  };

  const sm = data.summary;
  const gpsText = {
    off: carrying ? 'Go online to share your location.' : 'Location sharing starts when you pick up an order.',
    waiting: 'Finding your location…',
    sharing: `Sharing your location · sent ${gps.lastSent ? agoText(gps.lastSent) : 'just now'}${gps.accuracy ? ` · accurate to about ${Math.round(gps.accuracy)} m` : ''}`,
    denied: 'Location is blocked.',
    unsupported: 'This browser cannot share location.',
  }[gps.state];

  return (
    <section className="container-xl page-pad narrow rider-home" aria-labelledby="riderHomeTitle">
      <div className={`rider-hero ${online ? 'on' : ''}`}>
        <div className="rider-hero-text">
          <p className="rider-kicker">Mangao rider · {new Date().toLocaleDateString('en-PK', { weekday: 'long', day: 'numeric', month: 'short' })}</p>
          <h1 id="riderHomeTitle" className="rider-hello">Hi, {data.rider.name?.split(' ')[0] || 'rider'}</h1>
          <p className="rider-pill" role="status">
            <span className="rider-pill-dot" aria-hidden="true" />
            {!online ? 'Offline' : carrying ? 'On a delivery' : data.active.length ? 'Job waiting' : 'Waiting for jobs'}
          </p>
        </div>
        <div className="rider-hero-art" aria-hidden="true"><Mangi mood={online ? 'ride' : 'happy'} /></div>
      </div>
      <div className="rider-sound"><SoundToggle testKind="assign" /></div>

      <div className={`online-card ${online ? 'on' : ''}`}>
        <button type="button" role="switch" aria-checked={online} className="big-switch" disabled={savingOnline} onClick={() => setOnline(!online)} aria-describedby="onlineText">
          <span className="big-switch-track" aria-hidden="true"><span className="big-switch-thumb" /></span>
          <span className="big-switch-label">{online ? 'Online' : 'Offline'}</span>
        </button>
        <p id="onlineText" className="mb-0">{online ? 'You can get new delivery jobs. Keep this page open.' : 'Go online to start getting delivery jobs.'}</p>
        <div className="vehicle-field">
          <label htmlFor="rhVehicle" className="form-label small mb-1">Your vehicle</label>
          <input id="rhVehicle" className="form-control" maxLength={40} placeholder="e.g. Honda CD 70 · LEA-1234" value={vehicle}
            onChange={(e) => setVehicle(e.target.value)} onBlur={saveVehicle} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }} />
        </div>
      </div>

      {(online && carrying) || gps.state === 'denied' ? (
        <p className={`gps-status ${gps.state}`} role="status"><i className={`bi ${gps.state === 'sharing' ? 'bi-broadcast' : gps.state === 'denied' ? 'bi-geo-alt-fill' : 'bi-hourglass-split'}`} aria-hidden="true" /> {gpsText}{gps.error && gps.state !== 'denied' ? ` ${gps.error}` : ''}{gps.state === 'denied' ? ` ${gps.error}` : ''}</p>
      ) : carrying && !online ? (
        <p className="gps-status off" role="status"><i className="bi bi-exclamation-triangle" aria-hidden="true" /> You are carrying an order but offline. Go online so the customer can see you on the map.</p>
      ) : null}

      <div className="rider-stats">
        <div className="stat st-done"><i className="bi bi-bag-check-fill" aria-hidden="true" /><strong>{sm.deliveredToday}</strong><span>Deliveries today</span></div>
        <div className="stat st-tips"><i className="bi bi-gift-fill" aria-hidden="true" /><strong>{rs(sm.tips)}</strong><span>Tips earned</span></div>
        <div className={`stat st-cash ${sm.cashToHandIn ? 'highlight' : ''}`}><i className="bi bi-wallet2" aria-hidden="true" /><strong>{rs(sm.cashToHandIn)}</strong><span>Cash to hand in to Mangao</span></div>
      </div>

      <h2 className="rider-section h5 mt-4 mb-3"><i className="bi bi-lightning-charge-fill" aria-hidden="true" /> Your jobs {data.active.length > 0 && <span className="seg-count">{data.active.length}</span>}</h2>
      {data.active.length ? data.active.map((o) => <JobCard key={o.id} order={o} onStep={onStep} />)
        : <EmptyState title={online ? 'No jobs right now' : 'You are offline'} text={online ? 'New jobs will ring and appear here. Keep this page open.' : 'Go online to get delivery jobs.'} />}

      {data.recent.length > 0 && (
        <section className="mt-4" aria-labelledby="recentTitle">
          <h2 id="recentTitle" className="rider-section h5 mb-3"><i className="bi bi-clock-history" aria-hidden="true" /> Recent deliveries</h2>
          <ul className="recent-list">
            {data.recent.map((o) => (
              <li key={o.id}>
                <span className={`recent-ic ${o.status}`} aria-hidden="true"><i className={`bi ${o.status === 'delivered' ? 'bi-check-lg' : 'bi-x-lg'}`} /></span>
                <div className="recent-main"><strong>{o.id}</strong> · {o.storeName} → {o.contact?.name}<br /><span className="small text-body-secondary">{fmtDate(o.createdAt)}</span></div>
                <div className="text-end">
                  <span className={`status-tag ${statusClass(o.status)}`}>{STATUS_LABEL[o.status]}</span>
                  <div className="small mt-1">
                    {o.cashCollected > 0 && <>{rs(o.cashCollected)} cash{o.riderCashSettledAt ? ' · handed in' : ' · to hand in'}</>}
                    {o.tip > 0 && <> · tip {rs(o.tip)}</>}
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </section>
  );
}
