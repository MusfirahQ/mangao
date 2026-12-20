# Mangao — MERN food, groceries & essentials ordering app

**Stack:** MongoDB (Mongoose) · Express · React 18 (Vite) · Node.js 22

Customers order from restaurants and shops in Lahore, store owners manage orders and menus,
an admin approves stores and answers support, and riders share live GPS that the customer sees on a map.

## Folder structure
```
client/            React frontend (Vite)
  src/main.jsx       app entry: providers + router
  src/App.jsx        all page routes
  src/context/       global state: Auth, Cart, Catalog, Orders, Settings, UI
  src/pages/         one file per page (Home, StorePage, Checkout, Track, Partner, Admin, Rider …)
  src/components/    reusable pieces (Layout, StoreCard, ProductCard, Basket, MapView …)
  src/lib/           api() helper, formatting, pricing, small hooks
server/            Express backend
  app.js             express app: middleware + routers
  index.js           local server (also serves the built React app)
  db.js / seed.js    MongoDB connection, first-run sample data
  models/            Mongoose schemas: User, Store, Product, Order, Promo, Ticket, Message
  routes/            REST API: auth, catalog, me, orders, rider, partner, support, admin
  middleware/auth.js JWT cookie login + role checks
api/index.js       Vercel serverless entry (exports the Express app)
```

## Run locally
1. Install Node 22 and either run MongoDB locally or create a free MongoDB Atlas cluster.
2. `npm install`
3. Create `.env` (or export variables):
   ```
   MONGODB_URI=mongodb://127.0.0.1:27017/mangao
   JWT_SECRET=any-long-random-text
   ```
4. `npm run dev` → React on http://localhost:5173, API on http://localhost:5000
   (or `npm run build && npm start` → everything on http://localhost:5000)

Outside production an empty database is filled with sample stores (made-up names, marked "Demo listing")
around COMSATS Lahore, and these logins are created:
admin `admin@mangao.local / admin12345`, store owner `partner@mangao.local / partner12345`,
rider `rider@mangao.local / rider12345`.

## Settings (environment variables)
| Variable | Needed | What it does |
|---|---|---|
| `MONGODB_URI` | yes | MongoDB connection string |
| `JWT_SECRET` | yes in production | Signs login cookies. Production refuses to start unless it is at least 32 random characters. |
| `ROUTING_URL` | no | Road-route server for the tracking map (OSRM API). Defaults to the free public OSRM demo, which has light usage limits; for heavy traffic run your own OSRM and put its URL here. If routing fails, the map draws a straight line. |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | yes in production | First admin account (password 12+ characters). |
| `PUBLIC_URL` | recommended | Site address used in password reset links, e.g. `https://mangao.pk`. |
| `SEED_DEMO` | no | `true` adds the sample stores even in production; `false` never does. Default: only outside production. |
| `DELIVERY_RADIUS_KM` | no | How far from a store customers can order delivery (default 12). |
| `ANTHROPIC_API_KEY` | no | Lets the help assistant answer questions its fixed answers don't cover, using Claude (`claude-opus-5-5`, low effort, Mangao topics only). Without it the assistant still answers common questions and looks up the customer's own orders. |
| `DEMO_PARTNER_EMAIL/PASSWORD`, `DEMO_RIDER_EMAIL/PASSWORD` | no | Override the sample owner/rider logins. |

## Updating the live site (Vercel)

Vercel builds whatever is on the production branch (normally `main`). Pushing new code to that
branch starts a deployment by itself. The **Redeploy** button rebuilds a deployment that already
exists, with its original code, so it only picks up new code if you redeploy the newest deployment.

You never need to change the database by hand. On the first request after a deployment the server
(`server/sync.js`):

- fills in any new fields on older records with their default values;
- replaces the sample stores with the current list in `server/catalog.json`, if the database
  already has sample stores. Stores that real owners created, and all orders, are never changed;
- runs only once per version, even when several servers start at the same time.

The existing `MONGODB_URI` (or Vercel's `*_MONGODB_URI`) and `JWT_SECRET` settings are used as they
are. New settings are optional and listed above.

## Production checklist
- Set the variables above (Vercel: Project → Settings → Environment Variables). Never reuse the local passwords.
- Log in as admin → set each store's commission %, approve real stores, add riders (they sign up first, then
  Admin → Riders → add by email).
- Payments are cash on delivery/pickup. Store payouts and rider cash hand-ins are tracked in Admin → Finance.
- Password resets: customers use "Forgot password?"; an admin checks it's really them and sends the one-time
  link (valid 24 hours) from Admin → Password help. Automatic SMS/email needs a provider account (not set up).
- Uploaded photos are stored in MongoDB (max 400 KB each, resized in the browser first).

## What's built in
- **Security:** HttpOnly session cookie (secure in production), logout everywhere on password change/reset or when
  an admin disables an account, rate limits (login per IP and per email, sign-up, checkout, uploads, assistant),
  security headers, server-side price/option/promo checks, role checks on every route, audit log of admin actions.
- **Caching:** catalog and reviews cached on the server (30–60 s) and sent with ETags; uploaded photos and built
  files cached for a year; service worker for offline start-up (API data is never cached).
- **Customers:** map pin + landmark delivery addresses (12 km radius check), item options/add-ons, opening
  hours, reviews, live rider tracking, full Lahore map, help assistant and live chat, installable app (PWA).
- **Store owners:** orders board with a distinctive alert sound and pop-ups, rider assignment, menu editor with
  photos and options, bulk sold-out, opening hours, logo/cover photo, map pin, review replies, sales stats.
- **Riders:** online switch, job list, call/navigate buttons, live GPS sharing, cash-to-hand-in total.
- **Admin:** stores (approve, commission), riders, promo codes, finance, users (disable, reset links), audit log.

## Main API
| Method | Path | What |
|---|---|---|
| POST | /api/auth/register, /login, /logout, /forgot, /reset | accounts and password reset |
| GET | /api/catalog, /api/catalog/stores/:id/reviews | stores + products, reviews |
| POST | /api/orders | checkout (prices, options, promo and delivery distance checked on the server) |
| GET | /api/orders, /api/orders/:id | my orders / tracking |
| POST | /api/orders/:id/status, /assign, /rate, /reply, /cancel | order actions (by role) |
| GET/PATCH/POST | /api/rider/me … | rider dashboard, status, GPS |
| GET/PATCH/POST | /api/partner/store, /products, /stats | store dashboard |
| POST/GET | /api/images | photo upload (owners/admin) and serving |
| POST | /api/support/assistant | help assistant |
| GET/POST/PATCH | /api/admin/… | overview, stores, users, riders, promos, finance, audit |
