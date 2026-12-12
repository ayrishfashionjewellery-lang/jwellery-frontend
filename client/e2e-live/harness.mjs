/**
 * Phase 19A/19B LIVE backend harness (test infrastructure only; never part of a build).
 *
 * Starts, on dedicated loopback ports:
 * - a disposable `mongod` (own temporary dbpath; a separate instance, so no other agent's test
 *   database, and never a production database, can be reached),
 * - the real Phase 15 Express app from `backend/src` (imported read-only, unmodified), with a
 *   test-only in-memory delivery adapter instead of an email provider,
 * - a loopback-only control server for the tests: read the last link token for an email (in place
 *   of opening an inbox), advance the auth service clock (session expiry), and (Phase 19B) change
 *   a synthetic variant's stock or a synthetic product's status.
 * - Phase 19B: the explicitly synthetic catalogue from `catalogueSeed.mjs`, written through the
 *   backend's own models into this disposable database only.
 *
 * - Phase 19C: the disposable `mongod` runs as a single-member replica set so the real Phase 17
 *   customer commerce routes (bag, wishlist, merges, addresses, quote, orders) are enabled with
 *   their declared indexes. **No sandbox policy is passed**, so order placement and payment stay
 *   unavailable exactly as in production. Synthetic customers and one synthetic order record (read
 *   verification only) are created through the control server.
 *
 * Nothing here is reachable from the storefront bundle; the control port is never proxied.
 */
import { spawn } from 'node:child_process';
import { rmSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { homedir, tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

import { MEDIA_ORIGIN, seedCatalogue } from './catalogueSeed.mjs';
import { PHOTOGRAPHY_ORIGIN, seedPhotography } from './phase22bSeed.mjs';

const photography = process.env.AYRA_PHASE22B_PHOTOGRAPHY === '1';

const here = fileURLToPath(new URL('.', import.meta.url));
const backend = resolve(here, '../../../backend/src');
const load = (path) => import(pathToFileURL(join(backend, path)).href);

/**
 * Ports come from the Playwright config (which allocates free ones per run, so concurrent agents
 * never collide); the fixed values are only the fallback for running the harness by hand.
 */
const port = (name, fallback) => Number(process.env[`AYRA_LIVE_${name}_PORT`] || fallback);
export const PORTS = Object.freeze({
  client: port('CLIENT', 29673),
  api: port('API', 29675),
  control: port('CONTROL', 29676),
  mongo: port('MONGO', 29677),
});
// A unique database per run (the backend only accepts loopback `*_test` names).
const DATABASE = `ayra_live_${randomBytes(4).toString('hex')}_test`;
const MONGOD =
  process.env.PHASE19A_MONGOD ??
  join(homedir(), '.cache/mongodb-binaries/mongod-arm64-darwin-8.2.6');

const dbpath = await mkdtemp(join(tmpdir(), 'ayra-live-mongo-'));
const mongod = spawn(
  MONGOD,
  [
    '--port',
    String(PORTS.mongo),
    '--bind_ip',
    '127.0.0.1',
    '--dbpath',
    dbpath,
    '--replSet',
    'ayra-live',
    '--quiet',
  ],
  { stdio: 'ignore' },
);

// Last-resort cleanup for any exit path (crash during setup, uncaught error, lost parent):
// stop our own mongod and remove our own temporary dbpath. Nothing else is touched.
process.on('exit', () => {
  if (mongod.exitCode === null) mongod.kill('SIGKILL');
  rmSync(dbpath, { recursive: true, force: true });
});
for (const event of ['uncaughtException', 'unhandledRejection']) {
  process.on(event, (error) => {
    console.error(error);
    process.exit(1);
  });
}
// If the test runner that started us dies without signalling, shut down instead of orphaning.
// AYRA_LIVE_DETACHED=1 (manual runs started in the background) skips this; stop it with SIGTERM.
const parent = process.ppid;
if (process.env.AYRA_LIVE_DETACHED !== '1')
  setInterval(() => {
    try {
      process.kill(parent, 0);
    } catch {
      process.emit('SIGTERM');
    }
  }, 2_000).unref();

const [
  { createApp },
  { createDatabase },
  { requireTestDatabaseUri },
  { createAuthService },
  { User },
  { AuthSession },
  { silentLogger, testConfig },
  { Category },
  { Collection },
  { Product },
  { ProductVariant },
  { Inventory },
  { catalogueModels, catalogueControlCollection },
  { commerceModels, checkCommerceStorage },
  { CommerceOrder },
  { hashPassword },
] = await Promise.all([
  load('app.js'),
  load('config/database.js'),
  load('config/testDatabase.js'),
  load('services/auth/authService.js'),
  load('models/User.js'),
  load('models/AuthSession.js'),
  load('tests/helpers.js'),
  load('models/Category.js'),
  load('models/Collection.js'),
  load('models/Product.js'),
  load('models/ProductVariant.js'),
  load('models/Inventory.js'),
  load('services/catalogue/writeStorage.js'),
  load('services/commerce/storage.js'),
  load('models/CommerceOrder.js'),
  load('services/auth/password.js'),
]);

const uri = requireTestDatabaseUri(`mongodb://127.0.0.1:${PORTS.mongo}/${DATABASE}`);
const config = testConfig({
  MONGODB_URI: uri,
  PORT: String(PORTS.api),
  CLIENT_ORIGIN: `http://localhost:${PORTS.client}`,
  ADMIN_ORIGIN: `http://localhost:${PORTS.client + 1}`,
  RATE_LIMIT_MAX: '100000',
  AUTH_RATE_LIMIT_WINDOW_MS: '1000',
  AUTH_RATE_LIMIT_MAX: '100',
  CATALOGUE_MEDIA_ORIGINS: photography ? PHOTOGRAPHY_ORIGIN : MEDIA_ORIGIN,
});

const database = createDatabase({
  uri,
  directConnection: true,
  serverSelectionTimeoutMS: photography ? 5000 : 1000,
  maxPoolSize: 5,
  logger: silentLogger,
});
for (let attempt = 0; ; attempt += 1) {
  try {
    await database.connect();
    break;
  } catch (error) {
    if (attempt > 30) throw error;
    await new Promise((r) => setTimeout(r, 500));
  }
}
// Single-member replica set (transactions for Phase 17 commerce writes), then wait for primary.
const admin = User.db.db.admin();
await admin
  .command({
    replSetInitiate: {
      _id: 'ayra-live',
      members: [{ _id: 0, host: `127.0.0.1:${PORTS.mongo}` }],
    },
  })
  .catch((error) => {
    if (error?.codeName !== 'AlreadyInitialized') throw error;
  });
for (let attempt = 0; ; attempt += 1) {
  const hello = await admin.command({ hello: 1 });
  if (hello.isWritablePrimary) break;
  if (attempt > 60) throw new Error('Replica set did not elect a primary');
  await new Promise((r) => setTimeout(r, 250));
}
await User.createIndexes();
await AuthSession.createIndexes();
try {
  for (const Model of [...catalogueModels, ...commerceModels]) await Model.createIndexes();
  await User.db.db
    .collection(catalogueControlCollection)
    .updateOne({ _id: 'catalogue' }, { $setOnInsert: { revision: 0 } }, { upsert: true });
  if (photography) {
    await seedPhotography({
      cwd: resolve(backend, '..'),
      database: DATABASE,
      uri,
      directory: dbpath,
    });
  } else {
    await seedCatalogue({
      Category,
      Collection,
      Product,
      ProductVariant,
      Inventory,
    });
  }
  if (!(await checkCommerceStorage())) throw new Error('Commerce storage is not ready');
} catch (error) {
  // Never leave the disposable database behind when setup fails.
  console.error(error);
  await database.disconnect().catch(() => {});
  mongod.kill('SIGTERM');
  if (mongod.exitCode === null) await new Promise((r) => mongod.once('exit', r));
  await rm(dbpath, { recursive: true, force: true });
  process.exit(1);
}

const inbox = [];
let clockOffsetMs = 0;
const authService = createAuthService({
  logger: silentLogger,
  sessionTtlSeconds: config.auth.sessionTtlSeconds,
  now: () => Date.now() + clockOffsetMs,
  // Test-only delivery adapter: keeps the message in memory for the control server.
  deliver: async (message) => {
    inbox.push(message);
  },
});
// Commerce storage gate. `commerceOutage` simulates an unavailable commerce backend (503) for the
// outage scenarios; no sandbox policy is ever passed (placement stays blocked).
let commerceOutage = false;
const removedProducts = new Map();
const app = createApp({
  config,
  logger: silentLogger,
  authService,
  commerceWrites: async () => !commerceOutage && checkCommerceStorage(),
  readinessCheck: async () => ({ database: await database.checkHealth() }),
});
const api = app.listen(PORTS.api, '127.0.0.1');

const control = createServer((req, res) => {
  const url = new URL(req.url, 'http://127.0.0.1');
  const send = (status, body) => {
    res.writeHead(status, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(body));
  };
  if (url.pathname === '/health') return send(200, { ok: true });
  if (url.pathname === '/token') {
    const email = url.searchParams.get('email');
    const kind = url.searchParams.get('kind');
    const message = inbox.findLast((m) => m.email === email && m.kind === kind);
    return message ? send(200, { token: message.token }) : send(404, { token: null });
  }
  if (url.pathname === '/messages') {
    const email = url.searchParams.get('email');
    return send(200, { count: inbox.filter((m) => m.email === email).length });
  }
  if (url.pathname === '/clock' && req.method === 'POST') {
    clockOffsetMs = Number(url.searchParams.get('offsetMs') ?? 0) || 0;
    return send(200, { offsetMs: clockOffsetMs });
  }
  if (url.pathname === '/catalogue/stock' && req.method === 'POST') {
    const publicId = url.searchParams.get('variant');
    const stock = Number(url.searchParams.get('stock'));
    ProductVariant.findOne({ publicId })
      .then((variant) =>
        variant
          ? Inventory.updateOne({ variantId: variant._id }, { availableStock: stock }).then(() =>
              send(200, { ok: true }),
            )
          : send(404, { ok: false }),
      )
      .catch(() => send(500, { ok: false }));
    return undefined;
  }
  if (url.pathname === '/catalogue/status' && req.method === 'POST') {
    const slug = url.searchParams.get('slug');
    const status = url.searchParams.get('status');
    // Native driver write (test-only): bypasses the admin write-control middleware, which
    // needs a replica set; only synthetic records can match.
    Product.collection
      .updateOne({ slug, publicId: { $regex: /^synthetic-/ } }, { $set: { status } })
      .then((result) => send(result.matchedCount ? 200 : 404, { ok: result.matchedCount > 0 }))
      .catch((error) => {
        console.error(error);
        send(500, { ok: false });
      });
    return undefined;
  }
  const run = (promise) => {
    promise
      .then(([status, body]) => send(status, body))
      .catch((error) => {
        console.error(error);
        send(500, { ok: false });
      });
    return undefined;
  };
  const syntheticVariant = (publicId) =>
    ProductVariant.collection.findOne({ publicId, sku: { $regex: /^SYN-/ } });
  if (url.pathname === '/customer' && req.method === 'POST') {
    // A verified synthetic customer. Email must be on the reserved `.test` domain.
    const email = url.searchParams.get('email') ?? '';
    const password = url.searchParams.get('password') ?? '';
    if (!/^[a-z0-9.+-]+@[a-z0-9.-]+\.test$/.test(email) || password.length < 12) {
      return send(400, { ok: false });
    }
    return run(
      hashPassword(password).then((passwordHash) =>
        User.create({
          email,
          fullName: url.searchParams.get('name') || 'Synthetic Customer',
          role: 'customer',
          emailVerifiedAt: new Date(),
          passwordHash,
        }).then(() => [200, { ok: true }]),
      ),
    );
  }
  if (url.pathname === '/catalogue/price' && req.method === 'POST') {
    const paise = Number(url.searchParams.get('paise'));
    if (!Number.isSafeInteger(paise) || paise < 0) return send(400, { ok: false });
    return run(
      ProductVariant.collection
        .updateOne(
          {
            publicId: url.searchParams.get('variant'),
            sku: { $regex: /^SYN-/ },
          },
          { $set: { pricePaise: paise } },
        )
        .then((result) => [result.matchedCount ? 200 : 404, { ok: result.matchedCount > 0 }]),
    );
  }
  if (url.pathname === '/catalogue/variant' && req.method === 'POST') {
    const set = {};
    if (url.searchParams.has('saleEnabled')) {
      set.saleEnabled = url.searchParams.get('saleEnabled') === 'true';
    }
    if (url.searchParams.has('status')) set.status = url.searchParams.get('status');
    return run(
      ProductVariant.collection
        .updateOne(
          {
            publicId: url.searchParams.get('variant'),
            sku: { $regex: /^SYN-/ },
          },
          { $set: set },
        )
        .then((result) => [result.matchedCount ? 200 : 404, { ok: result.matchedCount > 0 }]),
    );
  }
  // Final commerce integration: a synthetic product's publication timestamp (an archived piece
  // that was published before may keep a name-only label), and removing / restoring a synthetic
  // product record (a saved piece whose product no longer exists). Synthetic records only.
  const syntheticProduct = { publicId: { $regex: /^synthetic-/ } };
  if (url.pathname === '/catalogue/published' && req.method === 'POST') {
    const slug = url.searchParams.get('slug');
    const update =
      url.searchParams.get('at') === 'now'
        ? { $set: { publishedAt: new Date(Date.now() - 86_400_000) } }
        : { $unset: { publishedAt: '' } };
    return run(
      Product.collection
        .updateOne({ ...syntheticProduct, slug }, update)
        .then((result) => [result.matchedCount ? 200 : 404, { ok: result.matchedCount > 0 }]),
    );
  }
  if (url.pathname === '/catalogue/remove' && req.method === 'POST') {
    const slug = url.searchParams.get('slug');
    return run(
      Product.collection.findOne({ ...syntheticProduct, slug }).then(async (record) => {
        if (!record) return [404, { ok: false }];
        removedProducts.set(slug, record);
        await Product.collection.deleteOne({ _id: record._id });
        return [200, { ok: true }];
      }),
    );
  }
  if (url.pathname === '/catalogue/restore' && req.method === 'POST') {
    const record = removedProducts.get(url.searchParams.get('slug'));
    if (!record) return send(200, { ok: true, restored: false });
    removedProducts.delete(record.slug);
    return run(
      Product.collection.insertOne(record).then(() => [200, { ok: true, restored: true }]),
    );
  }
  if (url.pathname === '/commerce/outage' && req.method === 'POST') {
    commerceOutage = url.searchParams.get('on') === '1';
    return send(200, { outage: commerceOutage });
  }
  if (url.pathname === '/orders/seed' && req.method === 'POST') {
    // One synthetic, sandbox-flagged order record for READ verification only. It is written
    // directly (no placement, payment or reservation flow runs) and never reaches a customer
    // outside this disposable database.
    const email = url.searchParams.get('email');
    const variantId = url.searchParams.get('variant');
    return run(
      Promise.all([User.findOne({ email }), syntheticVariant(variantId)]).then(
        async ([user, variant]) => {
          if (!user || !variant) return [404, { ok: false }];
          const product = await Product.collection.findOne({
            _id: variant.productId,
          });
          const unitPricePaise = Number(url.searchParams.get('paise')) || variant.pricePaise;
          const quantity = 2;
          const subtotal = unitPricePaise * quantity;
          const publicId = randomUUID(); // Phase 17 order ids are UUIDs
          const at = new Date(Date.now() - 86_400_000);
          await CommerceOrder.create({
            publicId,
            quoteId: `synthetic-quote-${randomBytes(6).toString('hex')}`,
            customerId: user._id,
            ownerKey: `customer:${user._id}`,
            requestKey: randomBytes(12).toString('hex'),
            lines: [
              {
                productId: product.publicId,
                variantId: variant.publicId,
                quantity,
                variantRef: variant._id,
                productName: product.name,
                slug: product.slug,
                sku: variant.sku,
                options: variant.options,
                unitPricePaise,
                lineSubtotalPaise: subtotal,
              },
            ],
            contact: {
              fullName: 'Synthetic Customer',
              email,
              mobile: '+919876543210',
            },
            deliveryAddress: {
              line1: '1 Synthetic Street',
              city: 'Testpur',
              state: 'Karnataka',
              pinCode: '560001',
              country: 'IN',
            },
            totals: {
              merchandiseSubtotalPaise: subtotal,
              discountPaise: 0,
              shippingPaise: 0,
              taxPaise: 0,
              payablePaise: subtotal,
              currency: 'INR',
            },
            placedAt: at,
            sandbox: true,
            reservation: {
              id: `synthetic-reservation-${randomBytes(6).toString('hex')}`,
              state: 'released',
              expiresAt: at,
              changedAt: at,
            },
          });
          return [200, { ok: true, id: publicId }];
        },
      ),
    );
  }
  return send(404, {});
});
control.listen(PORTS.control, '127.0.0.1');

let stopping = false;
async function stop() {
  if (stopping) return;
  stopping = true;
  api.close();
  control.close();
  await database.disconnect().catch(() => {});
  mongod.kill('SIGTERM');
  if (mongod.exitCode === null) await new Promise((r) => mongod.once('exit', r));
  await rm(dbpath, { recursive: true, force: true });
  process.exit(0);
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
process.on('SIGHUP', stop);
