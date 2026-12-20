import Mangi from '../components/Mangi.jsx';
import WorkspaceNav from '../components/WorkspaceNav.jsx';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AREAS, AREA_COORDS, COMSATS_LAHORE, isActive } from '../lib/data.js';
import { rs, PHONE_RE, normPhone, plural } from '../lib/format.js';
import { api } from '../lib/api.js';
import usePolling from '../lib/usePolling.js';
import useStatusChange from '../lib/useStatusChange.js';
import { notify } from '../lib/notify.js';
import { useAuth } from '../context/AuthContext.jsx';
import { useCatalog } from '../context/CatalogContext.jsx';
import { useUI } from '../context/UIContext.jsx';
import { EmptyState, Loading } from '../components/Common.jsx';
import MapPicker from '../components/MapPicker.jsx';
import TopBar from '../components/partner/TopBar.jsx';
import OrdersBoard from '../components/partner/OrdersBoard.jsx';
import MenuPanel from '../components/partner/MenuPanel.jsx';
import StorePanel from '../components/partner/StorePanel.jsx';
import ReviewsPanel from '../components/partner/ReviewsPanel.jsx';
import SalesPanel from '../components/partner/SalesPanel.jsx';
import useTitle from '../lib/useTitle.js';

function ApplyForm() {
  const { setUser } = useAuth();
  const { toast } = useUI();
  const [f, setF] = useState({ name: '', type: 'restaurant', kind: '', area: '', address: '', phone: '' });
  const [pin, setPin] = useState(null);
  const [errs, setErrs] = useState([]);
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    const x = [];
    if (f.name.trim().length < 2) x.push('Enter your restaurant or shop name.');
    if (f.kind.trim().length < 2) x.push('Enter what you sell, e.g. Burgers or Supermarket.');
    if (!f.area) x.push('Choose your area.');
    if (f.address.trim().length < 8) x.push('Enter the full address of your restaurant or shop.');
    if (!PHONE_RE.test(normPhone(f.phone))) x.push('Enter a contact number like 0300 1234567.');
    setErrs(x);
    if (x.length) return;
    setBusy(true);
    try {
      const res = await api('/partner/apply', { method: 'POST', body: { ...f, ...(pin ? { pin } : {}) } });
      setUser(res.user);
      toast('Application sent! Add your menu while you wait for approval.', { icon: 'bi-shop', type: 'ok', ms: 5000 });
    } catch (err) { setErrs([err.message]); } finally { setBusy(false); }
  };
  return (
    <div className="auth-card wide">
      <h1 id="partnerTitle" className="h3 d-flex align-items-center gap-2"><Mangi mood="wave" className="brand-mark" />Sell on Mangao</h1>
      <p className="page-sub mb-3">Tell us about your restaurant or shop. Once our team approves it, customers can order from you and you'll manage orders from your dashboard.</p>
      <form noValidate onSubmit={submit}>
        {errs.length > 0 && <div className="form-error-summary" role="alert"><strong>Please fix:</strong><ul>{errs.map((t) => <li key={t}>{t}</li>)}</ul></div>}
        <div className="row g-3">
          <div className="col-sm-8"><label htmlFor="paName" className="form-label">Restaurant or shop name</label><input id="paName" className="form-control" maxLength={60} value={f.name} onChange={set('name')} /></div>
          <div className="col-sm-4"><label htmlFor="paType" className="form-label">Type</label><select id="paType" className="form-select" value={f.type} onChange={set('type')}><option value="restaurant">Restaurant</option><option value="shop">Shop</option></select></div>
          <div className="col-sm-6"><label htmlFor="paKind" className="form-label">What do you sell?</label><input id="paKind" className="form-control" maxLength={40} placeholder="e.g. Burgers, Supermarket" value={f.kind} onChange={set('kind')} /></div>
          <div className="col-sm-6"><label htmlFor="paArea" className="form-label">Area</label><select id="paArea" className="form-select" value={f.area} onChange={set('area')}><option value="">Choose an area</option>{AREAS.map((a) => <option key={a}>{a}</option>)}</select></div>
          <div className="col-12"><label htmlFor="paAddress" className="form-label">Full address</label><input id="paAddress" className="form-control" maxLength={200} value={f.address} onChange={set('address')} /></div>
          <div className="col-sm-6"><label htmlFor="paPhone" className="form-label">Contact number</label><input id="paPhone" type="tel" className="form-control" placeholder="03XX XXXXXXX" value={f.phone} onChange={set('phone')} /></div>
          <div className="col-12">
            <span className="form-label d-block">Exact location on the map <span className="opt">optional</span></span>
            <p className="small text-body-secondary mb-2">Drop the pin on your shop so riders find you. You can change it later.</p>
            <MapPicker value={pin} onChange={setPin} center={AREA_COORDS[f.area] || COMSATS_LAHORE} height={260} label="Your shop's location" />
          </div>
        </div>
        <button type="submit" className="btn btn-mango btn-lg mt-3" disabled={busy}>{busy ? 'Sending…' : 'Submit for approval'}</button>
      </form>
    </div>
  );
}

/** "Delivery to Johar Town" — the area name from the address if we can spot one. */
function whereText(o) {
  if (o.mode === 'pickup') return 'Pickup';
  const area = AREAS.find((a) => (o.address || '').toLowerCase().includes(a.toLowerCase()));
  if (area) return `Delivery to ${area}`;
  const short = (o.address || '').split(',').map((s) => s.trim()).filter(Boolean).pop();
  return short ? `Delivery to ${short.slice(0, 30)}` : 'Delivery';
}

function PendingNotice({ store, products }) {
  const steps = [
    [products.length > 0, 'Add your menu items', 'menu'],
    [products.some((p) => p.image && String(p.image).startsWith('img:')) || Boolean(store.logo), 'Add photos of your food and your logo', 'store'],
    [Boolean(store.hours?.length) || Boolean(store.location), 'Set your opening hours and map pin', 'store'],
  ];
  return (
    <section className="pending-hero" aria-labelledby="pendingTitle">
      <i className="bi bi-hourglass-split" aria-hidden="true" />
      <div>
        <h2 id="pendingTitle" className="h5 mb-1">We're reviewing your store</h2>
        <p className="mb-2">The Mangao team will check your details, usually within one working day. You can get everything ready now:</p>
        <ul className="pending-steps">
          {steps.map(([done, text]) => <li key={text} className={done ? 'done' : ''}><i className={`bi ${done ? 'bi-check-circle-fill' : 'bi-circle'}`} aria-hidden="true" /> {text}</li>)}
        </ul>
      </div>
    </section>
  );
}

const TABS = [
  ['orders', 'Orders', 'bi-receipt'],
  ['menu', 'Menu', 'bi-journal-text'],
  ['store', 'Store & hours', 'bi-shop'],
  ['reviews', 'Reviews', 'bi-star'],
  ['sales', 'Sales', 'bi-graph-up'],
];

// Alerts the shop gets when someone else moves one of its orders on.
const PARTNER_STAGE_ALERTS = {
  cancelled: { title: 'Order cancelled', tone: 'cancelled', icon: 'bi-x-circle-fill', body: (o) => `${o.contact?.name || 'The customer'}'s order was cancelled. Stop preparing it.` },
  on_the_way: { title: 'Rider picked up', tone: 'on_the_way', icon: 'bi-bicycle', body: (o) => `${o.rider?.name || 'The rider'} is taking it to ${o.contact?.name || 'the customer'}.` },
  delivered: { title: 'Delivered', tone: 'delivered', icon: 'bi-house-heart-fill', body: (o) => `Delivered to ${o.contact?.name || 'the customer'} · ${rs(o.total)}` },
};

function Dashboard() {
  const { reload: reloadCatalog } = useCatalog();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('orders');
  const [freshIds, setFreshIds] = useState(() => new Set());
  const seen = useRef(null); // every order id seen so far (null until the first load)
  const statuses = useRef(new Map()); // order id → last status we saw
  const ownChanges = useRef(new Set()); // "id:status" changes made from this screen (no alert for those)
  const onStatusRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const res = await api('/partner/store');
      const fresh = res.orders.filter((o) => o.status === 'placed' && seen.current && !seen.current.has(o.id));
      if (fresh.length) {
        setFreshIds((prev) => new Set([...prev, ...fresh.map((o) => o.id)]));
        if (fresh.length > 2) {
          notify({ kind: 'order', title: `${fresh.length} new orders`, body: `${rs(fresh.reduce((t, o) => t + o.total, 0))} in total · tap to see them`, href: '/partner' });
        } else {
          fresh.forEach((o) => notify({
            kind: 'order',
            title: `New order #${o.id}`,
            body: `${plural(o.items.reduce((t, i) => t + i.qty, 0), 'item')} · ${rs(o.total)} · ${whereText(o)}`,
            href: '/partner',
            actions: [{ label: 'Accept', primary: true, onClick: () => onStatusRef.current?.(o, 'accepted') }, { label: 'View', href: '/partner' }],
          }));
        }
        setTab('orders');
      }
      // stage alerts for changes made by someone else: the customer cancelled, the rider picked up or delivered
      if (seen.current) {
        res.orders.forEach((o) => {
          const was = statuses.current.get(o.id);
          if (!was || was === o.status) return;
          if (ownChanges.current.delete(`${o.id}:${o.status}`)) return;
          const alert = PARTNER_STAGE_ALERTS[o.status];
          if (alert) notify({ kind: 'status', sound: `stage-${o.status}`, title: `${alert.title} · #${o.id}`, body: alert.body(o), icon: alert.icon, stage: { steps: [], at: -1, tone: alert.tone }, href: '/partner' });
        });
      }
      statuses.current = new Map(res.orders.map((o) => [o.id, o.status]));
      seen.current = new Set([...(seen.current || []), ...res.orders.map((o) => o.id)]);
      // stop highlighting orders that have moved on
      setFreshIds((prev) => {
        const still = new Set([...prev].filter((id) => res.orders.some((o) => o.id === id && o.status === 'placed')));
        return still.size === prev.size ? prev : still;
      });
      setData(res);
      setError('');
    } catch (err) { setError(err.message); }
  }, []);
  const refresh = useCallback(async () => { await load(); reloadCatalog(); }, [load, reloadCatalog]);
  useEffect(() => { load(); }, [load]);
  usePolling(load, 10000, true, { whileHidden: true }); // keep checking in a background tab so the chime still plays
  const changeStatus = useStatusChange(load);
  const onStatus = useCallback((o, status, opts) => { ownChanges.current.add(`${o.id}:${status}`); return changeStatus(o, status, opts); }, [changeStatus]);
  onStatusRef.current = onStatus;
  const onStore = useCallback((store) => { setData((d) => (d ? { ...d, store } : d)); reloadCatalog(); }, [reloadCatalog]);

  if (!data) {
    return error
      ? <EmptyState mood="sad" title="Could not load your store" text={error}><button type="button" className="btn btn-mango" onClick={load}>Try again</button></EmptyState>
      : <Loading text="Loading your store…" />;
  }

  const s = data.store;
  const activeCount = data.orders.filter(isActive).length;
  const newCount = data.orders.filter((o) => o.status === 'placed').length;
  const unanswered = data.orders.filter((o) => o.rating && o.review && !o.reviewReply).length;
  const counts = { orders: activeCount, menu: data.products.length, reviews: unanswered || undefined };


  return (
    <div className="portal work-grid">
      <WorkspaceNav tabs={TABS} active={tab} counts={counts} onChange={setTab} label="Store sections" panel="ppanel" urgent={newCount > 0} />
      <div className="work-content">
        <TopBar store={s} onStore={onStore} />
        {s.status === 'pending' && <PendingNotice store={s} products={data.products} />}
        {s.status === 'suspended' && <p className="min-warn"><i className="bi bi-exclamation-octagon" aria-hidden="true" /><span>Your store is suspended and hidden from customers. Please contact Mangao support.</span></p>}
        {error && <p className="min-warn" role="status"><i className="bi bi-wifi-off" aria-hidden="true" /><span>Connection problem: {error} We'll keep trying.</span></p>}

        <div role="tabpanel" id="ppanel" aria-labelledby={"ppanel" + tab} tabIndex={-1}>
          {tab === 'orders' && <OrdersBoard orders={data.orders} onStatus={onStatus} refresh={load} freshIds={freshIds} />}
          {tab === 'menu' && <MenuPanel products={data.products} refresh={refresh} />}
          {tab === 'store' && <StorePanel key={s.id} store={s} onStore={onStore} />}
          {tab === 'reviews' && <ReviewsPanel store={s} orders={data.orders} refresh={load} />}
          {tab === 'sales' && <SalesPanel />}
        </div>
      </div>
    </div>
  );
}

export default function Partner() {
  useTitle('My store — Mangao');
  const { user } = useAuth();
  return (
    <section className="container-xl page-pad" aria-labelledby="partnerTitle">
      {!user ? (
        <div className="auth-card wide">
          <h1 id="partnerTitle" className="h3 d-flex align-items-center gap-2"><Mangi mood="wave" className="brand-mark" />Sell on Mangao</h1>
          <p className="page-sub">Reach customers across Lahore. Create an account or log in, then fill in a short form about your restaurant or shop.</p>
          <Link to="/login" state={{ from: '/partner', reason: 'Log in or create an account to sell on Mangao.' }} className="btn btn-mango btn-lg">Log in or sign up</Link>
        </div>
      ) : user.role === 'admin' ? (
        <EmptyState title="You are an admin" text="Admins manage every store from the admin panel."><Link className="btn btn-mango" to="/admin">Open admin panel</Link></EmptyState>
      ) : user.role === 'rider' ? (
        <EmptyState title="This is a rider account" text="Riders see their delivery jobs on the rider page."><Link className="btn btn-mango" to="/rider">Open rider page</Link></EmptyState>
      ) : user.role === 'partner' ? <Dashboard /> : <ApplyForm />}
    </section>
  );
}
