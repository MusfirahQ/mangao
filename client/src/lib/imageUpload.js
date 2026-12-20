// Shrinks a photo in the browser, then uploads it. Returns the "img:<id>" value to save on a product or store.
import { api } from './api.js';

const MAX_SIDE = 1200;
const TARGET_BYTES = 380 * 1024;
const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'image/gif', 'image/bmp'];

const bytesOf = (dataUrl) => Math.floor(((dataUrl.length - dataUrl.indexOf(',') - 1) * 3) / 4);

function loadImage(file) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('This photo could not be opened. Try a JPG or PNG photo.')); };
    img.src = url;
  });
}

const webpSupported = (() => {
  try { return typeof document !== 'undefined' && document.createElement('canvas').toDataURL('image/webp').startsWith('data:image/webp'); } catch { return false; }
})();

/**
 * Resizes to at most 1200 px on the longest side and re-encodes, lowering quality (then size)
 * until the file is 380 KB or less. Resolves to a data URL.
 */
export async function shrinkImage(file, { maxSide = MAX_SIDE, maxBytes = TARGET_BYTES } = {}) {
  if (!file) throw new Error('Choose a photo first.');
  if (file.type && !file.type.startsWith('image/')) throw new Error('That file is not a photo. Choose a JPG, PNG or WebP picture.');
  if (file.size > 25 * 1024 * 1024) throw new Error('This photo is too big (over 25 MB). Choose a smaller one.');
  const img = await loadImage(file);
  let side = maxSide;
  const type = webpSupported ? 'image/webp' : 'image/jpeg';
  for (let round = 0; round < 4; round += 1) {
    const scale = Math.min(1, side / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    const g = canvas.getContext('2d');
    g.fillStyle = '#fff'; // transparent PNGs get a white background in JPEG
    g.fillRect(0, 0, w, h);
    g.drawImage(img, 0, 0, w, h);
    for (let q = 0.86; q >= 0.42; q -= 0.08) {
      const url = canvas.toDataURL(type, q);
      if (bytesOf(url) <= maxBytes) return url;
    }
    side = Math.round(side * 0.75);
  }
  throw new Error('This photo is too detailed to upload. Try a different photo.');
}

/**
 * Shrinks and uploads a photo. `onProgress(stage)` gets 'resizing' | 'uploading' | 'done'.
 * Resolves to { image: 'img:<id>', url, dataUrl }.
 */
export async function uploadImage(file, { onProgress } = {}) {
  if (file?.type && !ACCEPTED.includes(file.type) && !file.type.startsWith('image/')) {
    throw new Error('That file is not a photo. Choose a JPG, PNG or WebP picture.');
  }
  onProgress?.('resizing');
  const dataUrl = await shrinkImage(file);
  onProgress?.('uploading');
  try {
    const res = await api('/images', { method: 'POST', body: { dataUrl } });
    onProgress?.('done');
    return { image: res.image, url: res.url, dataUrl };
  } catch (err) {
    if (err.status === 429) throw Object.assign(new Error('You have uploaded a lot of photos in the last hour. Please wait a little and try again.'), { status: 429 });
    if (err.status === 413) throw Object.assign(new Error('This photo is still too big. Try a different photo.'), { status: 413 });
    throw err;
  }
}
