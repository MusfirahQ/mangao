// Road routes for the tracking map: GET /api/route?from=lat,lng&to=lat,lng
// Asks an OSRM routing server for the road path, distance and travel time.
// ROUTING_URL picks the server (default: the free public OSRM demo; self-host OSRM for heavy traffic).
// Results are cached in memory, keyed by points rounded to about 20 m.
// If routing fails, the browser falls back to a straight line, so this never blocks tracking.
import { Router } from 'express';
import { limit } from '../middleware/rateLimit.js';
import { asyncHandler, bad, HttpError } from '../utils/helpers.js';
import { inLahore } from '../utils/geo.js';

const router = Router();
const BASE = (process.env.ROUTING_URL || 'https://router.project-osrm.org').replace(/\/+$/, '');
const TTL_MS = 30 * 60 * 1000;
const MAX_CACHE = 500;
const cache = new Map(); // key -> { at, value }

function point(raw) {
  const [lat, lng] = String(raw || '').split(',').map(Number);
  if (!inLahore(lat, lng)) bad('Both points must be in Lahore.');
  return { lat: Math.round(lat * 5000) / 5000, lng: Math.round(lng * 5000) / 5000 }; // ~20 m grid
}

async function fetchRoute(a, b) {
  const url = `${BASE}/route/v1/driving/${a.lng},${a.lat};${b.lng},${b.lat}?overview=full&geometries=geojson&alternatives=false&steps=false`;
  const res = await fetch(url, { signal: AbortSignal.timeout(4000), headers: { 'User-Agent': 'Mangao/1.0 (food delivery, Lahore)' } });
  if (!res.ok) throw new Error(`routing ${res.status}`);
  const data = await res.json();
  const r = data.routes?.[0];
  if (data.code !== 'Ok' || !r?.geometry?.coordinates?.length) throw new Error('no route');
  // keep the payload small: about 5 decimals is 1 m, plenty for a map line
  const coords = r.geometry.coordinates.map(([lng, lat]) => [Math.round(lat * 1e5) / 1e5, Math.round(lng * 1e5) / 1e5]);
  return { coords, distanceKm: Math.round(r.distance / 10) / 100, minutes: r.duration / 60 };
}

router.get('/', limit('route', 60, 60), asyncHandler(async (req, res) => {
  const a = point(req.query.from);
  const b = point(req.query.to);
  const key = `${a.lat},${a.lng};${b.lat},${b.lng}`;
  const hit = cache.get(key);
  let value = hit && Date.now() - hit.at < TTL_MS ? hit.value : null;
  if (!value) {
    try { value = await fetchRoute(a, b); } catch { throw new HttpError(503, 'Road routes are not available right now.'); }
    if (cache.size >= MAX_CACHE) cache.delete(cache.keys().next().value);
    cache.set(key, { at: Date.now(), value });
  }
  res.set('Cache-Control', 'private, max-age=600');
  res.json(value);
}));

export default router;
