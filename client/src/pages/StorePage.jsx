import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { rs, plural, ratingText, ratingCount, etaText, fmtHM, fmtDate, lahoreWeekday } from '../lib/format.js';
import { api } from '../lib/api.js';
import { optionsText } from '../components/Basket.jsx';
import { useCatalog } from '../context/CatalogContext.jsx';
import { useCart } from '../context/CartContext.jsx';
import { useUI } from '../context/UIContext.jsx';
import { ImgTile, VendorLogo, EmptyState, Loading } from '../components/Common.jsx';
import { FavButton, MenuItem } from '../components/ProductParts.jsx';
import useTitle from '../lib/useTitle.js';
import NotFound from './NotFound.jsx';

function SideBasket({ v }) {
  const cart = useCart();
  const { openCart } = useUI();
  const group = cart.groups.find((g) => g.vendor.id === v.id);
  const others = cart.count - (group ? group.lines.reduce((s, l) => s + l.qty, 0) : 0);
  if (!group) {
    return (
      <div className="side-basket">
        <h2>Your basket</h2>
        <p className="text-body-secondary small mb-0">Items you add from {v.name} appear here.{others > 0 && ` You also have ${plural(others, 'item')} from other places.`}</p>
        {others > 0 && <button type="button" className="btn btn-outline-dark w-100 mt-3" onClick={openCart}>View full basket</button>}
      </div>
    );
  }
  const short = cart.shortfalls.find((s) => s.vendor.id === v.id);
  return (
    <div className="side-basket">
      <h2>From {v.name}</h2>
      {group.lines.map((l) => (
        <div className="summary-line" key={l.key}>
          <span>{l.qty} × {l.product.name}{l.chosen.length > 0 && <small className="line-opts">{optionsText(l.chosen)}</small>}</span>
          <span>{rs(l.unit * l.qty)}</span>
        </div>
      ))}
      <div className="summary-line fw-bold border-top mt-2 pt-2"><span>Subtotal here</span><span>{rs(group.subtotal)}</span></div>
      {short && <p className="min-warn"><i className="bi bi-exclamation-circle" aria-hidden="true" /><span>Add {rs(short.short)} more for delivery.</span></p>}
      {others > 0 && <p className="tiny-note">Plus {plural(others, 'item')} from other places.</p>}
      <button type="button" className="btn btn-mango w-100 mt-3" onClick={openCart}>Review basket · {rs(cart.totals().total)}</button>
    </div>
  );
}

const DAY_NAMES = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

/** Opening hours, Monday first. hours[0] is Sunday. */
function HoursList({ hours }) {
  if (!Array.isArray(hours) || hours.length !== 7) return null;
  const today = lahoreWeekday();
  return (
    <details className="store-hours">
      <summary><i className="bi bi-clock-history" aria-hidden="true" />Opening hours</summary>
      <ul>
        {[1, 2, 3, 4, 5, 6, 0].map((d) => {
          const h = hours[d] || {};
          return (
            <li key={d} className={d === today ? 'today' : ''} aria-current={d === today ? 'date' : undefined}>
              <span>{DAY_NAMES[d]}{d === today && <span className="visually-hidden"> (today)</span>}</span>
              <span>{h.closed || !h.open ? 'Closed' : `${fmtHM(h.open)} – ${fmtHM(h.close)}`}</span>
            </li>
          );
        })}
      </ul>
      <p className="tiny-note mb-0">Times are Lahore time.</p>
    </details>
  );
}

const Stars = ({ n }) => (
  <span className="review-stars" role="img" aria-label={`${n} out of 5 stars`}>
    {[1, 2, 3, 4, 5].map((i) => <i key={i} className={`bi ${i <= n ? 'bi-star-fill' : 'bi-star'}`} aria-hidden="true" />)}
  </span>
);

/** Written reviews and the star breakdown, from GET /api/catalog/stores/:id/reviews */
function Reviews({ v }) {
  const [data, setData] = useState(null);
  const [state, setState] = useState('loading');
  useEffect(() => {
    let live = true;
    setState('loading');
    api(`/catalog/stores/${encodeURIComponent(v.id)}/reviews`)
      .then((res) => { if (live) { setData(res); setState('ready'); } })
      .catch(() => { if (live) setState('error'); });
    return () => { live = false; };
  }, [v.id]);
  const total = data ? data.breakdown.reduce((s, b) => s + b.count, 0) : 0;
  return (
    <section className="store-reviews panel" aria-labelledby="reviewsTitle">
      <h2 className="panel-title" id="reviewsTitle">Reviews</h2>
      {state === 'loading' && <p className="text-body-secondary mb-0">Loading reviews…</p>}
      {state === 'error' && <p className="text-body-secondary mb-0">Reviews could not be loaded right now.</p>}
      {state === 'ready' && (
        <>
          {total > 0 && (
            <div className="review-summary">
              <div className="review-score"><strong>{ratingText(v)}</strong><Stars n={Math.round(v.rating || 0)} /><small>{plural(total, 'rating')}</small></div>
              <ul className="review-bars">
                {data.breakdown.map((b) => (
                  <li key={b.stars}>
                    <span>{b.stars} <i className="bi bi-star-fill" aria-hidden="true" /><span className="visually-hidden"> stars</span></span>
                    <span className="bar" aria-hidden="true"><span style={{ width: `${total ? (b.count / total) * 100 : 0}%` }} /></span>
                    <span className="n">{b.count}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          {data.reviews.length ? (
            <ul className="review-list">
              {data.reviews.map((r, i) => (
                <li key={`${r.at}-${i}`}>
                  <div className="review-head"><strong>{r.name}</strong><Stars n={r.stars} /><small>{fmtDate(r.at)}</small></div>
                  <p className="mb-0">{r.text}</p>
                  {r.reply && <div className="review-reply"><strong>Reply from {v.name}</strong><p className="mb-0">{r.reply}</p></div>}
                </li>
              ))}
            </ul>
          ) : <p className="text-body-secondary mb-0">{total ? 'No written reviews yet.' : 'No reviews yet. Order and be the first to rate it.'}</p>}
        </>
      )}
    </section>
  );
}

export default function StorePage() {
  const { id } = useParams();
  const { products, status, vendorById } = useCatalog();
  const { mode } = useCart();
  const [q, setQ] = useState('');
  const v = vendorById(id);
  useTitle(v ? `${v.name} — Mangao` : 'Store — Mangao');
  if (status === 'loading') return <Loading />;
  if (!v) return <NotFound />;

  const needle = q.trim().toLowerCase();
  const items = products.filter((p) => p.vendorId === v.id && (!needle || `${p.name} ${p.description} ${p.section}`.toLowerCase().includes(needle)));
  const sections = [...new Set(items.map((p) => p.section))];
  const fee = mode === 'pickup' ? 'No delivery fee' : v.deliveryFee === 0 ? 'Free delivery' : `${rs(v.deliveryFee)} delivery`;

  return (
    <section aria-labelledby="vendorName">
      <div className="vendor-hero">
        <ImgTile image={v.cover} listingId={v.id} cat={v.type === 'shop' ? 'shop' : 'food'} className="vendor-cover" />
        <div className="container-xl vendor-head">
          <div className="vendor-head-card">
            <VendorLogo vendor={v} />
            <div>
              <p className="mb-1"><Link to={v.type === 'shop' ? '/shops' : '/restaurants'} className="back-link small"><i className="bi bi-arrow-left" aria-hidden="true" /> {v.type === 'shop' ? 'Shops' : 'Restaurants'}</Link></p>
              <h1 id="vendorName">{v.name}</h1>
              <p className="page-sub">{[(v.tags || []).join(', '), `${v.area ? `${v.area}, ` : ''}Lahore`].filter(Boolean).join(' · ')}</p>
              {v.address && <p className="store-address"><i className="bi bi-geo-alt" aria-hidden="true" />{v.address}</p>}
              <div className="vendor-pills">
                {!v.isOpen
                  ? <span className="v-pill closed-pill"><i className="bi bi-moon" aria-hidden="true" />{v.openText || 'Closed now'}</span>
                  : v.openText && <span className="v-pill open-pill"><i className="bi bi-door-open" aria-hidden="true" />{v.openText}</span>}
                <span className="v-pill"><i className="bi bi-star-fill" aria-hidden="true" />{ratingText(v)} <span className="text-body-secondary fw-normal">({v.ratings ? `${ratingCount(v.ratings)} ratings` : 'no ratings yet'})</span></span>
                <span className="v-pill"><i className="bi bi-clock" aria-hidden="true" />{etaText(v, mode)}</span>
                <span className="v-pill"><i className="bi bi-bicycle" aria-hidden="true" />{fee}</span>
                {mode === 'delivery' && v.minOrder > 0 && <span className="v-pill"><i className="bi bi-basket" aria-hidden="true" />Min. {rs(v.minOrder)}</span>}
                {mode === 'delivery' && v.freeDeliveryOver > 0 && <span className="v-pill"><i className="bi bi-gift" aria-hidden="true" />Free delivery over {rs(v.freeDeliveryOver)}</span>}
              </div>
              <HoursList hours={v.hours} />
              {v.isDemo && <p className="demo-tag mt-3 mb-0"><i className="bi bi-info-circle" aria-hidden="true" />Sample store with a made-up name, for testing.</p>}
            </div>
            <FavButton kind="vendors" id={v.id} name={v.name} />
          </div>
        </div>
      </div>
      <div className="container-xl vendor-layout">
        <div className="vendor-main">
          <div className="vendor-tools">
            <div className="chip-row sticky-sections" role="navigation" aria-label="Menu sections">
              {sections.map((s, i) => (
                <button key={s} type="button" className="chip" onClick={() => document.getElementById(`sec-${i}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' })}>{s}</button>
              ))}
            </div>
            <div className="inline-search">
              <label htmlFor="vendorSearch" className="visually-hidden">Search this menu</label>
              <i className="bi bi-search" aria-hidden="true" />
              <input type="search" id="vendorSearch" className="form-control" placeholder="Search this menu" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
          </div>
          {!items.length ? (needle
            ? <EmptyState mood="sad" title={`No items match “${q}”`} text={`Try a different word, or browse the full ${v.name} menu.`}><button type="button" className="btn btn-mango" onClick={() => setQ('')}>Show full menu</button></EmptyState>
            : <EmptyState title="The menu is coming soon" text={`${v.name} hasn't added items yet.`} />)
            : sections.map((s, i) => (
              <section className="menu-section" id={`sec-${i}`} aria-labelledby={`sech-${i}`} key={s}>
                <h2 id={`sech-${i}`}>{s}</h2>
                <div className="menu-list">{items.filter((p) => p.section === s).map((p) => <MenuItem key={p.id} product={p} />)}</div>
              </section>
            ))}
          <Reviews v={v} />
        </div>
        <aside className="vendor-side" aria-label="Basket summary"><SideBasket v={v} /></aside>
      </div>
    </section>
  );
}
