// Prepares the database on first use: updates it for this version (see sync.js), then makes sure
// the promo code and the admin and demo accounts exist.
import { readFileSync } from 'node:fs';
import bcrypt from 'bcryptjs';
import Promo from './models/Promo.js';
import User from './models/User.js';
import { syncDatabase } from './sync.js';
import { seedDemo } from './config.js';

const catalog = JSON.parse(readFileSync(new URL('./catalog.json', import.meta.url), 'utf8'));

export async function seed() {
  // Brings older records and the sample stores up to date with this version of the code
  await syncDatabase(catalog, seedDemo);

  if (seedDemo && !(await Promo.exists({ _id: 'MANGO150' }))) {
    await Promo.create({ _id: 'MANGO150', amount: 150, active: true, description: 'Rs. 150 off, once per customer' }).catch(() => {});
  }

  const adminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  if (adminEmail && process.env.ADMIN_PASSWORD) {
    const admin = await User.findOne({ email: adminEmail });
    if (!admin) {
      await User.create({ name: 'Mangao Admin', email: adminEmail, role: 'admin', passwordHash: await bcrypt.hash(process.env.ADMIN_PASSWORD, 10) }).catch(() => {});
    } else if (admin.role !== 'admin') {
      admin.role = 'admin';
      await admin.save();
    }
  }

  // Optional demo accounts: a store owner (manages the first sample store by default) and a rider
  const demoEmail = (process.env.DEMO_PARTNER_EMAIL || '').trim().toLowerCase();
  if (demoEmail && process.env.DEMO_PARTNER_PASSWORD && !(await User.exists({ email: demoEmail }))) {
    await User.create({
      name: 'Demo Partner', email: demoEmail, role: 'partner', store: process.env.DEMO_PARTNER_STORE || catalog.stores[0]?.id,
      passwordHash: await bcrypt.hash(process.env.DEMO_PARTNER_PASSWORD, 10),
    }).catch(() => {});
  }
  const riderEmail = (process.env.DEMO_RIDER_EMAIL || '').trim().toLowerCase();
  if (riderEmail && process.env.DEMO_RIDER_PASSWORD && !(await User.exists({ email: riderEmail }))) {
    await User.create({
      name: 'Demo Rider', email: riderEmail, phone: '03001234567', role: 'rider', riderInfo: { vehicle: 'Motorbike' },
      passwordHash: await bcrypt.hash(process.env.DEMO_RIDER_PASSWORD, 10),
    }).catch(() => {});
  }
}
