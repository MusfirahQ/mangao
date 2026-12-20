// Runs the app as a normal Node server (local development, or hosts like Render/Railway).
// On Vercel, api/index.js is used instead.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import express from 'express';
import app from './app.js';
import { isProd, jwtSecret } from './config.js';

if (isProd) {
  jwtSecret(); // fail at start-up rather than run with a weak secret
  if (!process.env.ADMIN_EMAIL || !process.env.ADMIN_PASSWORD || process.env.ADMIN_PASSWORD.length < 12) {
    console.warn('ADMIN_EMAIL / ADMIN_PASSWORD (12+ characters) are not set: no admin account will be created.');
  }
} else {
  // Local development only: ready-made accounts so you can try every role
  process.env.ADMIN_EMAIL ??= 'admin@mangao.local';
  process.env.ADMIN_PASSWORD ??= 'admin12345';
  process.env.DEMO_PARTNER_EMAIL ??= 'partner@mangao.local';
  process.env.DEMO_PARTNER_PASSWORD ??= 'partner12345';
  process.env.DEMO_RIDER_EMAIL ??= 'rider@mangao.local';
  process.env.DEMO_RIDER_PASSWORD ??= 'rider12345';
}

// Serve the built React app (after `npm run build`). Hashed asset files can be cached for a year.
const dist = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'dist');
if (existsSync(dist)) {
  app.use('/assets', express.static(path.join(dist, 'assets'), { immutable: true, maxAge: '365d' }));
  app.use(express.static(dist, { maxAge: 0 }));
  app.get(/^\/(?!api\/).*/, (_req, res) => res.sendFile(path.join(dist, 'index.html')));
}

const PORT = Number(process.env.PORT || 5000);
app.listen(PORT, () => console.log(`Mangao API running on http://localhost:${PORT}`));
