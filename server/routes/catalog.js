import { Router } from 'express';
import Store from '../models/Store.js';
import Product from '../models/Product.js';
import Order from '../models/Order.js';
import { asyncHandler, HttpError } from '../utils/helpers.js';
import { cached } from '../utils/cache.js';

const router = Router();

// GET /api/catalog  — every active store and its menu.
// Cached on the server for 30 s (opening hours are worked out when the cache fills) and sent with
// an ETag, so browsers that already have the latest copy get a tiny "304 Not Modified".
router.get('/', asyncHandler(async (_req, res) => {
  const body = await cached('catalog', 30000, async () => {
    const stores = await Store.find({ status: 'active' }).sort({ featured: -1, rating: -1 });
    const ids = stores.map((s) => s._id);
    const products = await Product.find({ store: { $in: ids } }).sort({ store: 1, sort: 1 });
    return { stores: stores.map((s) => s.toPublic()), products: products.map((p) => p.toPublic()) };
  });
  res.set('Cache-Control', 'no-cache'); // always revalidate, the ETag makes that cheap
  res.json(body);
}));

// GET /api/catalog/stores/:id/reviews  — latest written reviews and the rating breakdown
router.get('/stores/:id/reviews', asyncHandler(async (req, res) => {
  const id = String(req.params.id).slice(0, 60);
  const body = await cached(`reviews:${id}`, 60000, async () => {
    if (!(await Store.exists({ _id: id, status: 'active' }))) throw new HttpError(404, 'Store not found.');
    const [recent, breakdown] = await Promise.all([
      Order.find({ store: id, rating: { $ne: null } }, { rating: 1, review: 1, reviewReply: 1, contact: 1, updatedAt: 1 })
        .sort({ updatedAt: -1 }).limit(20),
      Order.aggregate([{ $match: { store: id, rating: { $ne: null } } }, { $group: { _id: '$rating', n: { $sum: 1 } } }]),
    ]);
    return {
      // only first names are shown publicly
      reviews: recent.filter((o) => o.review).map((o) => ({
        stars: o.rating, text: o.review, reply: o.reviewReply, at: o.updatedAt,
        name: String(o.contact?.name || 'Customer').trim().split(/\s+/)[0],
      })),
      breakdown: [5, 4, 3, 2, 1].map((s) => ({ stars: s, count: breakdown.find((b) => b._id === s)?.n || 0 })),
    };
  });
  res.set('Cache-Control', 'no-cache');
  res.json(body);
}));

export default router;
