import { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { esc } from '../lib/escape.js';
import { api } from '../lib/api.js';
import { wheelZoomOnFocus, addBaseTiles } from './MapPicker.jsx';

// Tracking map: the store, the delivery spot and the rider, joined by the real road route.
// - The route comes from /api/route (road path, distance, time). If that fails, a straight dashed line is drawn.
// - While the order is on its way, the rider glides smoothly between GPS updates, an arrow shows the
//   direction of travel, and the route and ETA are worked out again from the rider's position.
// - The map keeps the rider and the delivery spot in view until the person drags it; "Re-centre" turns that back on.

// Leaflet moves markers with its own CSS transform, so the teardrop shape lives on an inner element.
const pin = (cls, html, size = 40, anchor = [20, 44]) => L.divIcon({ className: `map-pin ${cls}`, html: `<span class="pin-body">${html}</span>`, iconSize: [size, size], iconAnchor: anchor });
const riderIcon = () => L.divIcon({
  className: 'map-pin pin-rider',
  html: '<span class="rider-pulse"></span><span class="rider-heading" aria-hidden="true"></span><i class="bi bi-bicycle"></i>',
  iconSize: [44, 44], iconAnchor: [22, 22],
});

const rad = (d) => (d * Math.PI) / 180;
function km(a, b) {
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
}
function bearing(a, b) {
  const y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng));
  return (Math.atan2(y, x) * 180) / Math.PI;
}
// Motorbike time in Lahore traffic: road time from the router plus a margin, or ~18 km/h on a straight line.
const bikeMinutes = (route, a, b) => Math.max(1, Math.round(route ? route.minutes * 1.25 + 2 : (km(a, b) * 1.35 / 18) * 60 + 2));
const roadKm = (route, a, b) => (route ? route.distanceKm : km(a, b) * 1.35);
const kmLabel = (n) => (n < 1 ? `${Math.max(50, Math.round((n * 1000) / 50) * 50)} m` : `${n.toFixed(1)} km`);

async function getRoute(a, b) {
  try { return await api(`/route?from=${a.lat},${a.lng}&to=${b.lat},${b.lng}`); } catch { return null; }
}

/** Draws a route (white casing + coloured line) or a dashed straight line into `group`. */
function drawRoute(group, route, a, b, style) {
  if (!group) return;
  group.clearLayers();
  if (route?.coords?.length > 1) {
    L.polyline(route.coords, { color: '#fff', weight: style.weight + 4, opacity: style.opacity, lineJoin: 'round', interactive: false }).addTo(group);
    L.polyline(route.coords, { color: style.color, weight: style.weight, opacity: style.opacity, lineJoin: 'round', interactive: false }).addTo(group);
    // short dotted links from the exact pins to where the road starts and ends
    const first = route.coords[0];
    const last = route.coords[route.coords.length - 1];
    const dot = { color: style.color, weight: 2, dashArray: '2 6', opacity: style.opacity, interactive: false };
    L.polyline([[a.lat, a.lng], first], dot).addTo(group);
    L.polyline([last, [b.lat, b.lng]], dot).addTo(group);
  } else {
    L.polyline([[a.lat, a.lng], [b.lat, b.lng]], { color: style.color, weight: 3, dashArray: '6 8', opacity: style.opacity * 0.8, interactive: false }).addTo(group);
  }
}

export default function MapView({ store, storeName, dest, rider, live = false, label }) {
  const el = useRef(null);
  const map = useRef(null);
  const layers = useRef({});
  const anim = useRef({ raf: 0, last: null });
  const liveRoute = useRef({ from: null, at: 0, route: null });
  const followRef = useRef(true);
  const [follow, setFollow] = useState(true);
  const [info, setInfo] = useState(null);

  const setFollowing = (v) => { followRef.current = v; setFollow(v); };

  const points = useCallback(() => {
    const pts = [];
    const r = anim.current.last;
    if (live && r) pts.push([r.lat, r.lng]);
    if (store) pts.push([store.lat, store.lng]);
    if (dest) pts.push([dest.lat, dest.lng]);
    return pts;
  }, [live, store, dest]);

  const fit = useCallback((animate = true) => {
    const m = map.current;
    const pts = points();
    if (!m || !pts.length) return;
    if (pts.length === 1) m.setView(pts[0], 15, { animate });
    else m.fitBounds(pts, { padding: [56, 56], maxZoom: 16, animate });
  }, [points]);

  // create the map, pins and the store → home route once
  useEffect(() => {
    const box = el.current;
    const m = L.map(box, { scrollWheelZoom: false });
    addBaseTiles(m);
    const lg = layers.current;
    lg.base = L.layerGroup().addTo(m);
    lg.live = L.layerGroup().addTo(m);
    if (store) {
      L.marker([store.lat, store.lng], { icon: pin('pin-store', '<i class="bi bi-shop"></i>'), title: storeName, zIndexOffset: 200 }).addTo(m)
        .bindTooltip(esc(storeName || 'Store'), { permanent: true, direction: 'top', offset: [0, -42], className: 'map-label' });
    }
    if (dest) {
      const approx = dest.approximate !== false;
      L.marker([dest.lat, dest.lng], { icon: pin('pin-home', '<i class="bi bi-house-door-fill"></i>'), title: approx ? 'Delivery area' : 'Delivery location', zIndexOffset: 300 }).addTo(m)
        .bindTooltip(approx ? 'Your area' : 'You', { permanent: true, direction: 'top', offset: [0, -42], className: 'map-label map-label-home' });
      if (approx) L.circle([dest.lat, dest.lng], { radius: 700, color: '#F07824', weight: 1, fillOpacity: 0.08 }).addTo(m);
    }
    const stopFollow = () => setFollowing(false);
    m.on('dragstart', stopFollow);
    box.addEventListener('wheel', stopFollow, { passive: true });
    wheelZoomOnFocus(m);
    map.current = m;
    if (store || dest) fit(false); else m.setView([31.5204, 74.3587], 12);
    const t = setTimeout(() => { try { m.invalidateSize(); } catch { /* removed */ } }, 60);

    let alive = true;
    if (store && dest) {
      drawRoute(lg.base, null, store, dest, { color: '#202124', weight: 4, opacity: 0.55 });
      getRoute(store, dest).then((route) => {
        if (!alive) return;
        drawRoute(lg.base, route, store, dest, { color: '#202124', weight: 4, opacity: live ? 0.3 : 0.7 });
        if (!anim.current.last) setInfo({ kind: 'trip', km: roadKm(route, store, dest), min: bikeMinutes(route, store, dest) });
      });
    }
    return () => {
      alive = false;
      clearTimeout(t);
      box.removeEventListener('wheel', stopFollow);
      cancelAnimationFrame(anim.current.raf);
      m.remove();
      map.current = null;
      layers.current = {};
      anim.current = { raf: 0, last: null };
      liveRoute.current = { from: null, at: 0, route: null };
    };
  }, [store?.lat, store?.lng, dest?.lat, dest?.lng, dest?.approximate]); // eslint-disable-line react-hooks/exhaustive-deps

  // the rider: glide to each new position, re-route from where they are, keep them in view
  useEffect(() => {
    const m = map.current;
    const lg = layers.current;
    if (!m) return;
    if (!rider) {
      if (lg.rider) { lg.rider.remove(); lg.rider = null; lg.acc?.remove(); lg.acc = null; lg.live?.clearLayers(); anim.current.last = null; }
      return;
    }
    const to = { lat: rider.lat, lng: rider.lng };
    if (!lg.rider) {
      lg.rider = L.marker([to.lat, to.lng], { icon: riderIcon(), title: 'Rider', zIndexOffset: 1000, keyboard: false }).addTo(m);
      if (rider.accuracy > 30) lg.acc = L.circle([to.lat, to.lng], { radius: rider.accuracy, color: '#2E9D5B', weight: 1, fillOpacity: 0.08, interactive: false }).addTo(m);
      anim.current.last = to;
    } else {
      const from = lg.rider.getLatLng();
      const a = { lat: from.lat, lng: from.lng };
      if (km(a, to) > 0.005) {
        const head = lg.rider.getElement()?.querySelector('.rider-heading');
        if (head) { head.style.transform = `rotate(${bearing(a, to)}deg)`; head.classList.add('on'); }
      }
      cancelAnimationFrame(anim.current.raf);
      const t0 = performance.now();
      const ms = 1600;
      const step = (now) => {
        const k = Math.min(1, (now - t0) / ms);
        const e = k < 0.5 ? 2 * k * k : 1 - ((-2 * k + 2) ** 2) / 2;
        const ll = [a.lat + (to.lat - a.lat) * e, a.lng + (to.lng - a.lng) * e];
        lg.rider?.setLatLng(ll);
        lg.acc?.setLatLng(ll);
        if (k < 1) anim.current.raf = requestAnimationFrame(step);
      };
      anim.current.raf = requestAnimationFrame(step);
      anim.current.last = to;
      lg.acc?.setRadius(rider.accuracy || 0);
    }

    if (dest) {
      const near = km(to, dest);
      const lr = liveRoute.current;
      const stale = !lr.from || km(lr.from, to) > 0.15 || Date.now() - lr.at > 90000;
      const show = (route) => setInfo(near < 0.15
        ? { kind: 'here' }
        : { kind: 'live', km: roadKm(route, to, dest), min: bikeMinutes(route, to, dest) });
      if (stale) {
        liveRoute.current = { from: to, at: Date.now(), route: lr.route };
        if (!lr.route) drawRoute(lg.live, null, to, dest, { color: '#2E9D5B', weight: 6, opacity: 0.95 });
        show(lr.route);
        getRoute(to, dest).then((route) => {
          if (!map.current || liveRoute.current.from !== to) return;
          liveRoute.current.route = route;
          drawRoute(layers.current.live, route, to, dest, { color: '#2E9D5B', weight: 6, opacity: 0.95 });
          show(route);
        });
      } else {
        show(lr.route);
      }
    }
    if (followRef.current) fit(true);
  }, [rider?.lat, rider?.lng, rider?.accuracy]); // eslint-disable-line react-hooks/exhaustive-deps

  const recentre = () => { setFollowing(true); fit(true); };

  let chip = null;
  if (info?.kind === 'here') chip = <><i className="bi bi-geo-alt-fill" aria-hidden="true" /><span><strong>Arriving now</strong><small>Your rider is at your location</small></span></>;
  else if (info?.kind === 'live') chip = <><i className="bi bi-bicycle" aria-hidden="true" /><span><strong>{info.min} min away</strong><small>{kmLabel(info.km)} by road</small></span></>;
  else if (info?.kind === 'trip') chip = <><i className="bi bi-signpost-split" aria-hidden="true" /><span><strong>{kmLabel(info.km)} by road</strong><small>about {info.min} min ride from the store</small></span></>;

  return (
    <div className="track-map-wrap">
      <div className="track-map" ref={el} role="img" aria-label={label || 'Map'} data-rider={rider ? `${rider.lat},${rider.lng}` : ''} />
      {chip && <div className={`map-chip ${info.kind}`} role="status" aria-live="polite">{chip}</div>}
      {!follow && (store || dest) && (
        <button type="button" className="map-recentre" onClick={recentre} aria-label="Re-centre the map">
          <i className="bi bi-crosshair" aria-hidden="true" /> Re-centre
        </button>
      )}
    </div>
  );
}
