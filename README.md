# MY FOOD — Food Delivery Platform

A mobile-first food ordering platform with a customer app and a separate admin panel, built for a
small delivery business. Original branding and design; prices are in **OMR** (Omani Rial).

- **Customer app** — `/` : browse restaurants, search, categories, featured items and offers,
  restaurant menus, cart, checkout, order confirmation and live order status tracking.
- **Admin panel** — `/admin` : secure login, dashboard, order pipeline, restaurant / food /
  category management, customers and business settings.

## Stack

| Layer | Choice |
| --- | --- |
| Server | Node.js + Express, serving the built client and the JSON API |
| Database | SQLite (via `sql.js`) with a real file on disk — no hard-coded data |
| Client | React + Vite, mobile-first CSS (single dependency-free stylesheet) |
| Images | Uploaded through the admin API and served from the app's data directory |

## Quick start

```bash
npm install
npm run seed     # creates the schema and sample data (idempotent)
npm run dev      # http://localhost:3000  (customer)  and  /admin
```

`npm start` runs the production server on `PORT` (default `3000`) after `npm run build`.

## Admin access

| Field | Default |
| --- | --- |
| URL | `/admin` |
| Username | `admin` |
| Password | `MyFood@2026` |

Change the password immediately from **Settings → Security** in the admin panel.
The seeded credentials can also be overridden before the first seed with `ADMIN_USERNAME` and
`ADMIN_PASSWORD`.

## Sample data

Seeding creates 3 restaurants, 5 categories and 15 food items with realistic OMR prices, plus the
business settings row. The seed only fills empty tables, so it is safe to run repeatedly and never
overwrites your live menu or orders.

## Environment variables

| Name | Purpose | Default |
| --- | --- | --- |
| `PORT` | HTTP port | `3000` |
| `DATA_DIR` | Directory holding the SQLite file and uploads | `./data` |
| `DB_FILE` | Explicit database file path | `$DATA_DIR/myfood.sqlite` |
| `ADMIN_USERNAME` | Seeded admin username | `admin` |
| `ADMIN_PASSWORD` | Seeded admin password | `MyFood@2026` |

## Persistence

All customer data, menus, orders and settings live in the database — the UI reads everything from
the API, so admin changes (prices, availability, new restaurants, delivery fee) appear in the
customer app immediately.

The database is a single file inside `DATA_DIR`. On hosting plans without a persistent disk the
container filesystem is replaced on each deploy, which resets the data to a freshly seeded state.
Attach a persistent disk (Starter/Pro) and point `DATA_DIR` at it to keep live orders across
deploys.

## Security

- Admin sessions use an HTTP-only signed cookie; every admin API route is guarded server-side.
- Passwords are hashed with scrypt and a per-user salt.
- State-changing requests require a same-origin `Origin` header; login attempts are rate limited.
- Customers can only read the public menu and create/track their own orders — they cannot reach
  any admin endpoint.

## Tests

```bash
npm test     # node --test tests/  (API, ordering flow, security)
npm run build
```

Coverage includes seed integrity, admin route protection, price propagation to the customer app,
availability rules, the full order status flow, customer records, settings propagation and
dashboard stats.

## Project structure

```
client/src/pages/      customer screens (Home, Restaurant, Cart, Order, Orders)
client/src/admin/      admin screens (Login, Dashboard, Orders, Restaurants, Food, Categories,
                       Customers, Settings) behind an auth gate
client/src/            api.js, cart.jsx, settings.jsx, styles.css, components/
server/                index.js, db.js, seed.js, serialize.js, routes/{public,admin}.js
tests/                 node:test suites
```

## Roadmap

Delivery riders, Google Maps, customer accounts, online payment, push notifications, restaurant
accounts, coupons, reviews, multiple delivery zones, Android APK.
