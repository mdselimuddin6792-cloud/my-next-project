import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { initDb } from './db.js';
import { seedIfEmpty } from './seed.js';
import publicRoutes from './routes/public.js';
import adminRoutes from './routes/admin.js';
import paymentsWebhookRoutes from './routes/payments-webhook.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(here, '..');
const distDir = path.join(rootDir, 'dist');

const CSP = [
  "default-src 'self'",
  "img-src 'self' data: blob: https:",
  "style-src 'self' 'unsafe-inline'",
  "script-src 'self'",
  "connect-src 'self'",
  "font-src 'self' data:",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
].join('; ');

export async function createApp({ seed = true } = {}) {
  await initDb();
  if (seed) seedIfEmpty();

  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    res.set('X-Frame-Options', 'SAMEORIGIN');
    res.set('Referrer-Policy', 'same-origin');
    res.set('Content-Security-Policy', CSP);
    // Geolocation is allowed for this origin only: checkout needs the customer's
    // GPS position when they tap "Use My Current Location".
    res.set('Permissions-Policy', 'geolocation=(self), microphone=(), camera=()');
    next();
  });

  // Stripe webhooks must receive the exact raw body to verify the signature, so
  // this mount sits before the JSON parser.
  app.use('/api/payments/webhook', paymentsWebhookRoutes);

  app.use(express.json({ limit: '3mb' }));

  app.use('/api/admin', adminRoutes);

  // Menu, settings and search answers are revalidated instead of re-downloaded:
  // Express already sends an ETag, so a repeat visit costs a cheap 304.
  app.use('/api', (req, res, next) => {
    if (
      req.method === 'GET' &&
      /^\/(settings|home|categories|restaurants|featured|offers|search|payment-config)(\/|$)/.test(req.path)
    ) {
      res.set('Cache-Control', 'private, no-cache');
    }
    next();
  });
  app.use('/api', publicRoutes);
  app.use('/api', (req, res) => res.status(404).json({ error: 'Endpoint not found.' }));

  if (fs.existsSync(distDir)) {
    app.use(
      express.static(distDir, {
        index: false,
        setHeaders: (res, filePath) => {
          if (filePath.endsWith('index.html')) res.set('Cache-Control', 'no-cache');
          else res.set('Cache-Control', 'public, max-age=604800');
        },
      }),
    );
  }

  app.use((req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    const indexFile = path.join(distDir, 'index.html');
    if (!fs.existsSync(indexFile)) {
      return res.status(503).type('text/plain').send('Client build not found. Run "npm run build" first.');
    }
    res.set('Cache-Control', 'no-cache');
    return res.sendFile(indexFile);
  });

  // eslint-disable-next-line no-unused-vars
  app.use((error, req, res, next) => {
    if (error?.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Invalid JSON body.' });
    }
    console.error('[api error]', error);
    return res.status(500).json({ error: 'Something went wrong. Please try again.' });
  });

  return app;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMain) {
  const port = Number(process.env.PORT || 3000);
  const app = await createApp();
  app.listen(port, '0.0.0.0', () => {
    console.log(`MY FOOD server listening on http://0.0.0.0:${port}`);
  });
}
