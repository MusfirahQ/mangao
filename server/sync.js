// Keeps an existing database in step with the code, so a new Vercel deployment needs no manual
// database work. It runs once per deployment version (on the first request), under a lock so
// several serverless instances starting together don't do it twice.
//
// 1. Fills in fields that newer code added with their default values (for example optionGroups
//    on older products), so older records behave like new ones.
// 2. Replaces the sample ("demo") stores with the current list in catalog.json. Stores that real
//    owners created (isDemo: false) and all orders are never touched; orders keep their own copy
//    of the store name and address.
import { createHash } from 'node:crypto';
import mongoose from 'mongoose';
import Store from './models/Store.js';
import Product from './models/Product.js';
import User from './models/User.js';
import { coordsFor } from './utils/geo.js';

const meta = () => mongoose.connection.collection('appmeta');

/** Defaults to write into older documents: one entry per schema path that has a plain default. */
function defaultsFor(model) {
  const out = {};
  model.schema.eachPath((path, type) => {
    if (path === '_id' || path === '__v' || path.includes('.$')) return;
    if (type.instance === 'Array') { out[path] = []; return; }
    const d = type.defaultValue;
    if (d === undefined || typeof d === 'function') return; // e.g. Date.now: not safe to backfill
    out[path] = d;
  });
  return out;
}

export function storeDoc(s) {
  const [lat, lng] = s.location ? [s.location.lat, s.location.lng] : coordsFor(s.area);
  return {
    _id: s.id, name: s.name, type: s.type, kind: s.kind, tags: s.tags, rating: s.rating, ratings: s.ratings,
    eta: { min: s.eta[0], max: s.eta[1] }, deliveryFee: s.deliveryFee, freeDeliveryOver: s.freeDeliveryOver,
    minOrder: s.minOrder, area: s.area, address: s.address || '', color: s.color, cover: s.cover, featured: s.featured,
    hours: Array.isArray(s.hours) && s.hours.length === 7 ? s.hours : [],
    isDemo: true, location: { lat, lng },
  };
}

export function productDoc(p, i) {
  return {
    _id: p.id, store: p.vendorId, section: p.section, name: p.name, category: p.category, price: p.price,
    image: p.image, description: p.description, featured: p.featured, isNew: p.isNew, available: p.available, sort: i,
    optionGroups: p.optionGroups || [],
  };
}

async function backfillDefaults() {
  for (const model of Object.values(mongoose.models)) {
    const ops = Object.entries(defaultsFor(model)).map(([path, value]) => ({
      updateMany: { filter: { [path]: { $exists: false } }, update: { $set: { [path]: value } } },
    }));
    if (ops.length) await model.bulkWrite(ops, { ordered: false });
  }
}

/** Replaces the sample stores and their menus with the ones in catalog.json. */
async function syncCatalog(catalog) {
  const ids = catalog.stores.map((s) => s.id);
  await Store.bulkWrite(catalog.stores.map((s) => ({
    updateOne: {
      filter: { _id: s.id, isDemo: true },
      update: { $set: storeDoc(s), $setOnInsert: { status: 'active' } },
      upsert: true,
    },
  })), { ordered: false }).catch((err) => {
    if (err.code !== 11000) throw err; // a real owner's store already uses this id: leave it alone
  });
  // menus: catalog products are updated; products an owner added to a sample store stay
  await Product.bulkWrite(catalog.products.map((p, i) => ({
    updateOne: { filter: { _id: p.id }, update: { $set: productDoc(p, i) }, upsert: true },
  })), { ordered: false });

  // sample stores that are no longer in the catalog (older demo data) are removed with their menus
  const gone = await Store.find({ isDemo: true, _id: { $nin: ids } }).distinct('_id');
  if (gone.length) {
    await Product.deleteMany({ store: { $in: gone } });
    await Store.deleteMany({ _id: { $in: gone } });
    // demo owner accounts that managed a removed sample store now manage the first current one
    await User.updateMany({ role: 'partner', store: { $in: gone } }, { $set: { store: process.env.DEMO_PARTNER_STORE || ids[0] } });
  }
}

/**
 * @param {object} catalog  parsed catalog.json
 * @param {boolean} seedDemo  sample stores wanted (local development or SEED_DEMO=true)
 */
export async function syncDatabase(catalog, seedDemo) {
  const fingerprint = createHash('sha1').update(JSON.stringify({
    catalog,
    seedDemo,
    schemas: Object.values(mongoose.models).map((m) => [m.modelName, defaultsFor(m)]),
  })).digest('hex');

  const done = await meta().findOne({ _id: 'sync' });
  if (done?.version === fingerprint) return;

  // take the lock (expires after 2 minutes in case an instance dies halfway)
  const now = new Date();
  try {
    const claim = await meta().updateOne(
      { _id: 'sync', version: { $ne: fingerprint }, $or: [{ lockUntil: { $exists: false } }, { lockUntil: { $lt: now } }] },
      { $set: { lockUntil: new Date(now.getTime() + 120000) } },
      { upsert: true },
    );
    if (!claim.modifiedCount && !claim.upsertedCount) return;
  } catch (err) {
    if (err.code === 11000) return; // another instance holds the lock or has finished
    throw err;
  }

  try {
    await backfillDefaults();
    // A database that already has sample stores (for example the live site) gets the current
    // list; an empty production database stays empty unless SEED_DEMO=true.
    if (seedDemo || await Store.exists({ isDemo: true })) await syncCatalog(catalog);
    await meta().updateOne({ _id: 'sync' }, { $set: { version: fingerprint, syncedAt: new Date() }, $unset: { lockUntil: '' } });
  } catch (err) {
    await meta().updateOne({ _id: 'sync' }, { $unset: { lockUntil: '' } }).catch(() => {});
    throw err;
  }
}
