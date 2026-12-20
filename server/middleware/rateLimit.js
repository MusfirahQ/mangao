// Rate limiting stored in MongoDB, so it works on serverless hosts where memory isn't shared.
// Each key counts requests in a fixed time window; old windows are removed automatically (TTL index).
import mongoose from 'mongoose';
import { HttpError } from '../utils/helpers.js';

const hitSchema = new mongoose.Schema({
  _id: String, // "<name>:<key>:<window number>"
  count: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true },
});
hitSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
const Hit = mongoose.models.RateHit || mongoose.model('RateHit', hitSchema);

/** Adds one hit and returns true when the limit is exceeded. */
export async function hit(name, key, max, windowSec) {
  const start = Math.floor(Date.now() / (windowSec * 1000));
  const doc = await Hit.findOneAndUpdate(
    { _id: `${name}:${key}:${start}` },
    { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date((start + 1) * windowSec * 1000 + 60000) } },
    { upsert: true, new: true },
  );
  return doc.count > max;
}

/**
 * Express middleware: limit(name, max, windowSec, keyFn). keyFn defaults to the visitor's IP.
 * Several limits can be stacked (e.g. per IP and per email for logins).
 */
export const limit = (name, max, windowSec, keyFn = (req) => req.ip) => async (req, _res, next) => {
  try {
    const key = String(keyFn(req) || 'none').slice(0, 120);
    if (await hit(name, key, max, windowSec)) {
      const mins = Math.ceil(windowSec / 60);
      return next(new HttpError(429, `Too many attempts. Please wait ${mins > 1 ? `${mins} minutes` : 'a minute'} and try again.`));
    }
    next();
  } catch (err) { next(err); }
};
