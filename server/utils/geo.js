// Approximate centre points (latitude, longitude) for Lahore areas. They are only starting
// positions: customers and stores drop an exact pin on the map, which is what deliveries use.
// The first group is around COMSATS University Lahore (Defence Road, off Raiwind Road).
export const COMSATS_LAHORE = [31.4007, 74.2105];
export const AREA_COORDS = {
  'Defence Road': [31.4040, 74.2160],
  'Raiwind Road': [31.4180, 74.2280],
  'Sukh Chayn Gardens': [31.4250, 74.2300],
  'Valencia Town': [31.4290, 74.2450],
  'Lake City': [31.3920, 74.2550],
  'DHA Rahbar': [31.3950, 74.2450],
  'Bahria Town': [31.3680, 74.1850],
  'Izmir Town': [31.4430, 74.2370],
  'EME Society': [31.4400, 74.2200],
  'Thokar Niaz Baig': [31.4720, 74.2400],
  'Wapda Town': [31.4300, 74.2650],
  'Johar Town': [31.4697, 74.2728],
  'Faisal Town': [31.4800, 74.3000],
  'Model Town': [31.4835, 74.3255],
  'Township': [31.4480, 74.3080],
  'Iqbal Town': [31.5090, 74.2860],
  'Garden Town': [31.5040, 74.3250],
  'Gulberg': [31.5204, 74.3487],
  'Shadman': [31.5400, 74.3300],
  'Samanabad': [31.5300, 74.3000],
  'Mall Road': [31.5600, 74.3200],
  'Walled City': [31.5800, 74.3100],
  'Shahdara': [31.6100, 74.2900],
  'Cantt': [31.5100, 74.3800],
  'DHA': [31.4730, 74.4040],
  // extra store locations used by the sample catalog
  'Gulberg III': [31.5130, 74.3460],
  'Gulberg II': [31.5260, 74.3520],
  'MM Alam Road': [31.5160, 74.3510],
  'Liberty': [31.5110, 74.3440],
  'Lakshmi Chowk': [31.5650, 74.3240],
  'DHA Phase 3': [31.4790, 74.3800],
  'DHA Phase 5': [31.4640, 74.4080],
  'DHA Phase 6': [31.4690, 74.4490],
  'Packages Mall': [31.4710, 74.3560],
  'Thokar Niaz Baig': [31.4720, 74.2400],
};
export const LAHORE = [31.5204, 74.3587];
/** Areas a customer can choose (store-only places such as "MM Alam Road" are left out). */
export const AREAS = Object.keys(AREA_COORDS).slice(0, Object.keys(AREA_COORDS).indexOf('DHA') + 1);

export function coordsFor(area) {
  return AREA_COORDS[area] || LAHORE;
}

// Accept any real-world coordinate (riders could be anywhere while testing).
export function validLatLng(lat, lng) {
  return Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}

// Rough box around Lahore district, used to reject pins dropped in the wrong city.
const LAHORE_BOX = { minLat: 31.20, maxLat: 31.75, minLng: 73.95, maxLng: 74.65 };
export const inLahore = (lat, lng) => validLatLng(lat, lng)
  && lat >= LAHORE_BOX.minLat && lat <= LAHORE_BOX.maxLat && lng >= LAHORE_BOX.minLng && lng <= LAHORE_BOX.maxLng;

/** Straight-line distance between two points in kilometres. */
export function distanceKm(a, b) {
  const R = 6371;
  const rad = (d) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/** Reads { lat, lng } from a request body. Returns a clean point inside Lahore, or null. */
export function pinFrom(raw) {
  const lat = Number(raw?.lat);
  const lng = Number(raw?.lng);
  return inLahore(lat, lng) ? { lat: Math.round(lat * 1e6) / 1e6, lng: Math.round(lng * 1e6) / 1e6 } : null;
}
