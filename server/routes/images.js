// Photos for menu items and store covers/logos. Store owners (and admins) upload a photo that the
// browser has already shrunk; it is kept in MongoDB and served with a long cache time (photos never
// change: a new upload gets a new id).
import { Router } from 'express';
import { randomBytes } from 'node:crypto';
import Image from '../models/Image.js';
import { requireAuth } from '../middleware/auth.js';
import { limit } from '../middleware/rateLimit.js';
import { asyncHandler, bad, HttpError } from '../utils/helpers.js';

const router = Router();
const MAX_BYTES = 400 * 1024;
const MAGIC = { 'image/jpeg': [0xff, 0xd8, 0xff], 'image/png': [0x89, 0x50, 0x4e, 0x47], 'image/webp': [0x52, 0x49, 0x46, 0x46] };

// GET /api/images/:id  — public, cacheable for a year
router.get('/:id', asyncHandler(async (req, res) => {
  if (!/^img_[a-f0-9]{16}$/.test(req.params.id)) throw new HttpError(404, 'Image not found.');
  const img = await Image.findById(req.params.id, { data: 1, type: 1 });
  if (!img) throw new HttpError(404, 'Image not found.');
  res.set({ 'Content-Type': img.type, 'Cache-Control': 'public, max-age=31536000, immutable', 'Content-Security-Policy': "default-src 'none'" });
  res.send(img.data);
}));

// POST /api/images { dataUrl }  — store owners and admins. Returns { id, url, image: "img:<id>" }
router.post('/', requireAuth('partner', 'admin'), limit('image-upload', 60, 3600, (req) => req.user._id), asyncHandler(async (req, res) => {
  const m = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(req.body.dataUrl || ''));
  if (!m) bad('Upload a JPG, PNG or WebP photo.');
  const data = Buffer.from(m[2], 'base64');
  if (data.length > MAX_BYTES) bad('That photo is too large. Please use one under 400 KB.');
  // check the file really is the type it claims (magic bytes)
  if (!MAGIC[m[1]].every((b, i) => data[i] === b)) bad('That file is not a valid photo.');
  const id = `img_${randomBytes(8).toString('hex')}`;
  await Image.create({ _id: id, owner: req.user._id, store: req.user.role === 'partner' ? req.user.store : null, type: m[1], size: data.length, data });
  res.status(201).json({ id, url: `/api/images/${id}`, image: `img:${id}` });
}));

export default router;

/**
 * Checks an image reference before saving it on a product or store: either a built-in picture
 * name (e.g. "burger") or "img:<id>" of a photo uploaded for this store. Returns the clean value.
 */
export async function checkImageRef(ref, user) {
  const s = String(ref || '').trim();
  if (!s.startsWith('img:')) return /^[a-zA-Z0-9]{1,30}$/.test(s) ? s : '';
  const id = s.slice(4);
  if (!/^img_[a-f0-9]{16}$/.test(id)) bad('That photo could not be found. Please upload it again.');
  const q = user.role === 'admin' ? { _id: id } : { _id: id, store: user.store };
  if (!(await Image.exists(q))) bad('That photo could not be found. Please upload it again.');
  return s;
}
