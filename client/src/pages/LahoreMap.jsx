import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import L from 'leaflet';
import { COMSATS_LAHORE, LAHORE_BOUNDS, LAHORE_MAX_BOUNDS, inLahore } from '../lib/data.js';
import { esc } from '../lib/escape.js';
import { initials, isLight, ratingText, distanceKm, kmText, plural } from '../lib/format.js';
import { useCatalog } from '../context/CatalogContext.jsx';
import { VendorLogo, EmptyState, Loading, imageUrl } from '../components/Common.jsx';
import { wheelZoomOnFocus, locateMe } from '../components/MapPicker.jsx';
import useTitle from '../lib/useTitle.js';

// Every store in Lahore on one map, with a list sorted by distance.
const COMSATS = { lat: COMSATS_LAHORE[0], lng: COMSATS_LAHORE[1] };
const hasLoc = (s) => s.location && Number.isFinite(s.location.lat) && Number.isFinite(s.location.lng);
const okColor = (c) => (/^#[0-9a-fA-F]{6}$/.test(c) ? c : '#202124');

function storeIcon(s) {
  const color = okColor(s.color);
  const logo = typeof s.logo === 'string' && s.logo.startsWith('img:') ? imageUrl(s.logo) : null;
  const inner = logo
    ? `<img src="${esc(logo)}" alt="">`
    : `<span style="color:${isLight(color) ? '#202124' : '#fff'}">${esc(initials(s.name))}</span>`;
  return L.divIcon({
    className: `lm-marker ${s.isOpen ? '' : 'is-closed'}`,
    html: `<span class="lm-marker-badge" style="background:${color};border-color:${color}">${inner}</span>`,
    iconSize: [40, 40], iconAnchor: [20, 20], popupAnchor: [0, -18],
  });
}

/** Popup built as DOM so its "View menu" link can use the app's router (no page reload). */
function popupFor(s, go) {
  const box = document.createElement('div');
  box.className = 'lm-popup';
  box.innerHTML = `<strong>${esc(s.name)}</strong>
    <span class="lm-kind">${esc([s.kind, s.area].filter(Boolean).join(' · '))}</span>
    <span class="lm-meta"><i class="bi bi-star-fill" aria-hidden="true"></i> ${esc(ratingText(s))}${s.ratings ? ` (${esc(s.ratings)})` : ''}</span>
    <span class="lm-open ${s.isOpen ? 'open' : 'closed'}">${esc(s.openText || (s.isOpen ? 'Open now' : 'Closed now'))}</span>`;
  const a = document.createElement('a');
  a.href = `/store/${encodeURIComponent(s.id)}`;
  a.className = 'btn btn-sm btn-mango mt-2';
  a.textContent = 'View menu';
  a.addEventListener('click', (e) => { e.preventDefault(); go(`/store/${encodeURIComponent(s.id)}`); });
  box.appendChild(a);
  return box;
}

export default function LahoreMap() {
  useTitle('Map of Lahore — Mangao');
  const { stores, status, reload } = useCatalog();
  const navigate = useNavigate();
  const el = useRef(null);
  const map = useRef(null);
  const layer = useRef(null);
  const markers = useRef(new Map());
  const meMarker = useRef(null);
  const fitted = useRef(false);
  const go = useRef(navigate);
  go.current = navigate;
  const [type, setType] = useState('all');
  const [openOnly, setOpenOnly] = useState(false);
  const [origin, setOrigin] = useState({ ...COMSATS, label: 'COMSATS' });
  const [msg, setMsg] = useState('');
  const [locating, setLocating] = useState(false);

  const placed = useMemo(() => stores.filter(hasLoc), [stores]);
  const shown = useMemo(() => placed.filter((s) => (type === 'all' || s.type === type) && (!openOnly || s.isOpen)), [placed, type, openOnly]);
  const sorted = useMemo(() => shown.map((s) => ({ s, km: distanceKm(origin, s.location) })).sort((a, b) => a.km - b.km), [shown, origin]);

  const wholeLahore = () => {
    const m = map.current;
    if (!m) return;
    if (placed.length > 1) m.fitBounds(placed.map((s) => [s.location.lat, s.location.lng]), { padding: [30, 30], maxZoom: 14 });
    else m.fitBounds(LAHORE_BOUNDS);
  };

  // create the map once
  useEffect(() => {
    const m = L.map(el.current, { scrollWheelZoom: false, minZoom: 11, maxBounds: LAHORE_MAX_BOUNDS, maxBoundsViscosity: 1 });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
    }).addTo(m);
    m.fitBounds(LAHORE_BOUNDS);
    L.marker(COMSATS_LAHORE, { icon: L.divIcon({ className: 'lm-landmark', html: '<i class="bi bi-mortarboard-fill"></i>', iconSize: [30, 30], iconAnchor: [15, 15] }), title: 'COMSATS University Lahore', keyboard: false })
      .addTo(m).bindTooltip('COMSATS University Lahore');
    layer.current = L.layerGroup().addTo(m);
    wheelZoomOnFocus(m);
    map.current = m;
    const t = setTimeout(() => { try { m.invalidateSize(); } catch { /* removed */ } }, 60);
    return () => { clearTimeout(t); m.remove(); map.current = null; layer.current = null; meMarker.current = null; };
  }, []);

  // redraw the store markers when the filters or the stores change
  useEffect(() => {
    const g = layer.current;
    if (!g) return;
    g.clearLayers();
    markers.current.clear();
    shown.forEach((s) => {
      const mk = L.marker([s.location.lat, s.location.lng], { icon: storeIcon(s), title: s.name, alt: s.name, riseOnHover: true, zIndexOffset: s.isOpen ? 100 : 0 })
        .bindPopup(() => popupFor(s, (to) => go.current(to)))
        .addTo(g);
      markers.current.set(s.id, mk);
    });
  }, [shown]);

  // fit to all the stores the first time they arrive
  useEffect(() => {
    if (!fitted.current && placed.length && map.current) { fitted.current = true; wholeLahore(); }
  }, [placed]); // eslint-disable-line react-hooks/exhaustive-deps

  const nearComsats = () => {
    setOrigin({ ...COMSATS, label: 'COMSATS' });
    setMsg('');
    map.current?.flyTo(COMSATS_LAHORE, 14);
  };

  const nearMe = async () => {
    setLocating(true); setMsg('');
    try {
      const p = await locateMe();
      if (!inLahore(p.lat, p.lng)) { setMsg('You seem to be outside Lahore, so the list is sorted from COMSATS instead.'); return; }
      setOrigin({ lat: p.lat, lng: p.lng, label: 'you' });
      const m = map.current;
      if (m) {
        if (!meMarker.current) {
          meMarker.current = L.marker([p.lat, p.lng], { icon: L.divIcon({ className: 'lm-me', html: '<span></span>', iconSize: [20, 20], iconAnchor: [10, 10] }), title: 'You are here', keyboard: false })
            .addTo(m).bindTooltip('You are here');
        } else meMarker.current.setLatLng([p.lat, p.lng]);
        m.flyTo([p.lat, p.lng], 14);
      }
    } catch (err) { setMsg(err.message); } finally { setLocating(false); }
  };

  const focusStore = (s) => {
    const m = map.current;
    if (!m) return;
    m.flyTo([s.location.lat, s.location.lng], 16);
    const mk = markers.current.get(s.id);
    if (mk) setTimeout(() => mk.openPopup(), 400);
    el.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  return (
    <section className="container-xl page-pad" aria-labelledby="mapPageTitle">
      <div className="page-head">
        <div>
          <h1 id="mapPageTitle">All places on the map</h1>
          <p className="page-sub">Every restaurant and shop on Mangao across Lahore. Tap a pin to see the place.</p>
        </div>
      </div>

      <div className="lm-tools">
        <div className="chip-row" role="group" aria-label="Show">
          {[['all', 'All places'], ['restaurant', 'Restaurants'], ['shop', 'Shops']].map(([v, label]) => (
            <button key={v} type="button" className="chip" aria-pressed={type === v} onClick={() => setType(v)}>{label}</button>
          ))}
          <button type="button" className="toggle-chip" aria-pressed={openOnly} onClick={() => setOpenOnly(!openOnly)}><i className="bi bi-door-open" aria-hidden="true" />Open now</button>
        </div>
        <div className="lm-buttons">
          <button type="button" className="btn btn-sm btn-outline-dark" onClick={nearComsats}><i className="bi bi-mortarboard" aria-hidden="true" /> Near COMSATS</button>
          <button type="button" className="btn btn-sm btn-outline-dark" onClick={nearMe} disabled={locating}>
            {locating ? <><span className="spinner-border spinner-border-sm" aria-hidden="true" /> Finding you…</> : <><i className="bi bi-crosshair" aria-hidden="true" /> Near me</>}
          </button>
          <button type="button" className="btn btn-sm btn-outline-dark" onClick={wholeLahore}><i className="bi bi-arrows-fullscreen" aria-hidden="true" /> Whole Lahore</button>
        </div>
      </div>
      {msg && <p className="map-picker-msg" role="status">{msg}</p>}

      <div className="lm-layout">
        <div className="lm-map-wrap">
          <div ref={el} className="lm-map" role="region" aria-label="Map of Lahore with a pin for each place. The list next to it has the same places." />
          {status === 'loading' && <div className="lm-map-loading"><Loading text="Loading places…" /></div>}
        </div>
        <aside className="lm-list panel" aria-labelledby="lmListTitle">
          <h2 className="panel-title" id="lmListTitle">{plural(sorted.length, 'place')}, nearest to {origin.label}</h2>
          {status === 'error' && (
            <EmptyState mood="sad" title="Could not load the places" text="Check your connection and try again.">
              <button type="button" className="btn btn-mango" onClick={reload}>Try again</button>
            </EmptyState>
          )}
          {status === 'ready' && !sorted.length && <p className="text-body-secondary mb-0">No places match these filters.</p>}
          <ol className="lm-items">
            {sorted.map(({ s, km }) => (
              <li key={s.id} className={s.isOpen ? '' : 'is-closed'}>
                <VendorLogo vendor={s} />
                <div className="lm-item-text">
                  <Link to={`/store/${s.id}`} className="lm-item-name">{s.name}</Link>
                  <small>{[s.kind, kmText(km)].filter(Boolean).join(' · ')}</small>
                  <small className={s.isOpen ? 'lm-open-txt' : 'lm-closed-txt'}>{s.openText || (s.isOpen ? 'Open now' : 'Closed now')}</small>
                </div>
                <button type="button" className="btn btn-sm btn-link text-body" onClick={() => focusStore(s)} aria-label={`Show ${s.name} on the map`}>
                  <i className="bi bi-geo-alt" aria-hidden="true" />
                </button>
              </li>
            ))}
          </ol>
        </aside>
      </div>
    </section>
  );
}
