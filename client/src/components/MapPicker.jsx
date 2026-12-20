import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { COMSATS_LAHORE, LAHORE_MAX_BOUNDS, inLahore } from '../lib/data.js';

// Map for choosing an exact spot in Lahore (OpenStreetMap tiles via Leaflet).
// Tap the map or drag the pin; onChange gets { lat, lng } rounded to 6 decimals.

const round6 = (n) => Math.round(n * 1e6) / 1e6;
const toLatLng = (c) => (Array.isArray(c) ? c : c && Number.isFinite(c.lat) ? [c.lat, c.lng] : null);
const pinIcon = () => L.divIcon({ className: 'map-pin pin-home', html: '<span class="pin-body"><i class="bi bi-geo-alt-fill"></i></span>', iconSize: [40, 40], iconAnchor: [20, 44] });

/** OpenStreetMap street tiles (free, no key). CSS softens their colours so pins and routes stand out. */
export function addBaseTiles(m) {
  m.getContainer().classList.add('soft-tiles');
  return L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
  }).addTo(m);
}

/** Scroll-wheel zoom only after the map is clicked or focused, so the page still scrolls past it. */
export function wheelZoomOnFocus(m) {
  const box = m.getContainer();
  const on = () => m.scrollWheelZoom.enable();
  const off = () => m.scrollWheelZoom.disable();
  m.on('click', on);
  box.addEventListener('focus', on);
  box.addEventListener('blur', off);
  box.addEventListener('mouseleave', off);
}

/** Ask the browser where the person is. Resolves { lat, lng, accuracy } or rejects with a friendly Error. */
export function locateMe() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) { reject(new Error('Your browser cannot share your location. Tap the map instead.')); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: round6(p.coords.latitude), lng: round6(p.coords.longitude), accuracy: p.coords.accuracy }),
      (err) => reject(new Error(err.code === 1
        ? 'Location access is blocked. Allow it in your browser settings, or tap the map instead.'
        : 'We could not find your location. Tap the map instead.')),
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 60000 },
    );
  });
}

export default function MapPicker({ value, onChange, center, height = 300, label = 'Choose the location on the map', zoom = 15, showLocate = true }) {
  const el = useRef(null);
  const map = useRef(null);
  const marker = useRef(null);
  const change = useRef(onChange);
  change.current = onChange;
  const [msg, setMsg] = useState('');
  const [locating, setLocating] = useState(false);

  const pick = (ll) => { setMsg(''); change.current?.({ lat: round6(ll.lat), lng: round6(ll.lng) }); };
  const start = value ? [value.lat, value.lng] : toLatLng(center) || COMSATS_LAHORE;

  // create the map once
  useEffect(() => {
    const m = L.map(el.current, { scrollWheelZoom: false, minZoom: 11, maxBounds: LAHORE_MAX_BOUNDS, maxBoundsViscosity: 1 });
    addBaseTiles(m);
    m.setView(start, zoom);
    m.on('click', (e) => pick(e.latlng));
    wheelZoomOnFocus(m);
    map.current = m;
    const t = setTimeout(() => { try { m.invalidateSize(); } catch { /* removed */ } }, 60);
    return () => { clearTimeout(t); m.remove(); map.current = null; marker.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // show, move or hide the pin when the value changes
  useEffect(() => {
    const m = map.current;
    if (!m) return;
    if (!value) {
      if (marker.current) { marker.current.remove(); marker.current = null; }
      return;
    }
    const ll = [value.lat, value.lng];
    if (!marker.current) {
      marker.current = L.marker(ll, { icon: pinIcon(), draggable: true, autoPan: true, title: 'Your pin', keyboard: false }).addTo(m);
      marker.current.on('dragend', () => pick(marker.current.getLatLng()));
    } else {
      marker.current.setLatLng(ll);
    }
    if (!m.getBounds().pad(-0.1).contains(ll)) m.panTo(ll);
  }, [value?.lat, value?.lng]); // eslint-disable-line react-hooks/exhaustive-deps

  // with no pin yet, follow the suggested centre (e.g. when the area changes)
  const c = toLatLng(center);
  useEffect(() => {
    if (map.current && !value && c) map.current.setView(c, zoom);
  }, [c?.[0], c?.[1]]); // eslint-disable-line react-hooks/exhaustive-deps

  const locate = async () => {
    setLocating(true); setMsg('');
    try {
      const p = await locateMe();
      if (!inLahore(p.lat, p.lng)) { setMsg('You seem to be outside Lahore. Tap the map to drop your pin instead.'); return; }
      pick(p);
      map.current?.setView([p.lat, p.lng], 17);
      if (p.accuracy > 150) setMsg(`Your location may be off by about ${Math.round(p.accuracy)} m. Drag the pin to the right spot if needed.`);
    } catch (err) { setMsg(err.message); } finally { setLocating(false); }
  };

  return (
    <div className="map-picker">
      <div className="map-picker-box" style={{ height }}>
        <div ref={el} className="map-picker-map" role="application" aria-label={`${label}. Use the buttons below if you can't use a map.`} />
        {!value && <div className="map-picker-hint" aria-hidden="true"><i className="bi bi-hand-index-thumb" /> Tap the map to drop your pin</div>}
      </div>
      <div className="map-picker-tools">
        {showLocate && (
          <button type="button" className="btn btn-sm btn-outline-dark" onClick={locate} disabled={locating}>
            {locating ? <><span className="spinner-border spinner-border-sm" aria-hidden="true" /> Finding you…</> : <><i className="bi bi-crosshair" aria-hidden="true" /> Use my current location</>}
          </button>
        )}
        <button type="button" className="btn btn-sm btn-link text-body" onClick={() => map.current && pick(map.current.getCenter())}>
          Put the pin in the middle of the map
        </button>
        <span className="map-picker-status" aria-live="polite">{value ? 'Pin set. Drag it to adjust.' : 'No pin yet'}</span>
      </div>
      {msg && <p className="map-picker-msg" role="status">{msg}</p>}
    </div>
  );
}
