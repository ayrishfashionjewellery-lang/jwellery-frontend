import { spawn, execFileSync } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { access, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout } from 'node:timers/promises';
import { fileURLToPath, pathToFileURL } from 'node:url';

const [backendPath, mongodPath, mode] = process.argv.slice(2);
if (!backendPath || !mongodPath) {
  console.error('Usage: node scripts/preview-adm03.mjs <ADM-03 backend checkout> <mongod binary>');
  process.exit(2);
}
const fixtureMode = mode === '--fixtures';
const backend = resolve(backendPath);
const mongod = resolve(mongodPath);
const frontend = fileURLToPath(new URL('../', import.meta.url));
const backendImport = (path) => import(pathToFileURL(join(backend, path)).href);
const vite = join(frontend, 'node_modules/vite/bin/vite.js');
const requireBackend = createRequire(join(backend, 'package.json'));
const { mongo } = requireBackend('mongoose');
const loopback = '127.0.0.1';
const databaseName = 'ayra_adm03_preview_test';
const username = 'adm03.preview';
const forbiddenDatabaseNames = new Set([
  'ayra_production',
  'production',
  'prod',
  'jewellery_production',
  'jwellery_production',
]);
const forbiddenHostFragments = [
  'vercel.app',
  'mongodb.net',
  'atlas',
  'amazonaws.com',
  'ayra_production',
];

function assertDisposableTarget(label, value) {
  const normalized = String(value || '').toLowerCase();
  if (!normalized) throw new Error(label + ' is required for disposable preview');
  if (forbiddenDatabaseNames.has(normalized)) {
    throw new Error(label + ' rejects production database name: ' + value);
  }
  for (const fragment of forbiddenHostFragments) {
    if (normalized.includes(fragment)) {
      throw new Error(label + ' rejects production/remote target containing "' + fragment + '"');
    }
  }
}

assertDisposableTarget('preview database', databaseName);
for (const [label, value] of [
  ['MONGODB_URI override', process.env.MONGODB_URI],
  ['MONGODB_DB_NAME override', process.env.MONGODB_DB_NAME],
  ['API_PROXY_TARGET override', process.env.API_PROXY_TARGET],
  ['VITE_API_BASE_URL override', process.env.VITE_API_BASE_URL],
]) {
  if (value) assertDisposableTarget(label, value);
}

function localPort() {
  return new Promise((resolvePort, reject) => {
    const server = createServer();
    server.once('error', reject);
    server.listen(0, loopback, () => {
      const { port } = server.address();
      server.close((error) => (error ? reject(error) : resolvePort(port)));
    });
  });
}

async function until(label, probe) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (await probe().catch(() => false)) return;
    await setTimeout(150);
  }
  throw new Error('Timed out preparing ' + label);
}

function stopped(child) {
  return new Promise((resolveStop) => {
    child.once('exit', resolveStop);
    child.once('error', resolveStop);
  });
}

await Promise.all([
  access(vite),
  access(mongod),
  access(join(backend, 'docs/ADM03_API_CONTRACT.md')),
]);
const scratch = await mkdtemp(join(tmpdir(), 'ayra-adm03-preview-'));
const password = 'ADM03-preview-' + randomBytes(12).toString('hex');
const mongoPort = await localPort();
const frontPort = await localPort();
const origin = 'http://' + loopback + ':' + frontPort;
const endpoint = loopback + ':' + mongoPort;
const uri = 'mongodb://' + endpoint + '/' + databaseName;
assertDisposableTarget('preview MongoDB URI', uri);
assertDisposableTarget('preview origin', origin);
const cleanEnv = { PATH: process.env.PATH, TMPDIR: scratch };
const backendEnv = {
  ...cleanEnv,
  NODE_ENV: 'development',
  MONGODB_URI: uri,
  MONGODB_DB_NAME: databaseName,
  MONGODB_TEST_URI: uri,
  CLIENT_ORIGIN: origin,
  ADMIN_ORIGIN: origin,
  AYRA_CLOUDINARY_UPLOADS_ENABLED: 'false',
  // Disposable preview only: allow URL attach against a known HTTPS origin (uploads stay off).
  CATALOGUE_MEDIA_ORIGINS: 'https://res.cloudinary.com',
  // Disposable preview only: exercise gated ADM-03 write paths that stay off in production.
  ADM03_CUSTOMER_LIFECYCLE_ENABLED: 'true',
  ADM03_CUSTOMER_NOTES_ENABLED: 'true',
  RATE_LIMIT_MAX: process.env.PREVIEW_RATE_LIMIT_MAX || '20000',
  // Disposable preview only: raise auth throttle for dense browser matrices (production stays default).
  AUTH_RATE_LIMIT_MAX: process.env.PREVIEW_AUTH_RATE_LIMIT_MAX || '100',
  AUTH_RATE_LIMIT_WINDOW_MS: process.env.PREVIEW_AUTH_RATE_LIMIT_WINDOW_MS || '60000',
  LOG_LEVEL: 'warn',
};
const customerLogin = {
  email: 'acceptance-customer@example.test',
  password: 'ADM03-customer-' + randomBytes(12).toString('hex'),
};
let database;
let apiServer;
const processes = [];
const start = (binary, args, options) => {
  const child = spawn(binary, args, options);
  const done = stopped(child);
  processes.unshift({ child, done });
  return done;
};

try {
  await mkdir(join(scratch, 'mongo'));
  start(
    mongod,
    [
      '--bind_ip',
      loopback,
      '--port',
      String(mongoPort),
      '--dbpath',
      join(scratch, 'mongo'),
      '--replSet',
      'adm03preview',
      '--logpath',
      join(scratch, 'mongod.log'),
    ],
    { env: cleanEnv, stdio: 'ignore' },
  );

  const admin = new mongo.MongoClient('mongodb://' + endpoint + '/admin', {
    directConnection: true,
    serverSelectionTimeoutMS: 300,
  });
  try {
    await until('MongoDB listener', async () => Boolean(await admin.connect()));
    await admin.db().command({
      replSetInitiate: { _id: 'adm03preview', members: [{ _id: 0, host: endpoint }] },
    });
    await until(
      'MongoDB primary',
      async () => (await admin.db().command({ hello: 1 })).isWritablePrimary,
    );
  } finally {
    await admin.close();
  }

  for (const args of [
    ['scripts/prepare-storage.mjs', '--apply', databaseName],
    ['scripts/prepare-adm03-test-storage.mjs'],
  ]) {
    execFileSync(process.execPath, args, { cwd: backend, env: backendEnv, stdio: 'inherit' });
  }
  const [
    { provisionAdministrator },
    { loadEnv },
    { createApp },
    { createDatabase },
    { createAuthService },
    { createLogger },
    { checkCatalogueWriteStorage },
    { checkCommerceStorage },
  ] = await Promise.all([
    backendImport('scripts/provision-admin.mjs'),
    backendImport('src/config/env.js'),
    backendImport('src/app.js'),
    backendImport('src/config/database.js'),
    backendImport('src/services/auth/authService.js'),
    backendImport('src/utils/logger.js'),
    backendImport('src/services/catalogue/writeStorage.js'),
    backendImport('src/services/commerce/storage.js'),
  ]);
  await provisionAdministrator({
    uri,
    dbName: databaseName,
    username,
    password,
    fullName: 'ADM-03 Local Operator',
    nodeEnv: 'development',
  });
  const config = loadEnv(backendEnv);
  const logger = createLogger(config);
  database = createDatabase({ ...config.database, logger });
  await database.connect();
  if (!fixtureMode) {
    const [
      { User },
      { Category },
      { Collection },
      { Product },
      { CommerceOrder },
      { hashPassword },
    ] = await Promise.all([
      backendImport('src/models/User.js'),
      backendImport('src/models/Category.js'),
      backendImport('src/models/Collection.js'),
      backendImport('src/models/Product.js'),
      backendImport('src/models/CommerceOrder.js'),
      backendImport('src/services/auth/password.js'),
    ]);
    const now = new Date();
    const passwordHash = await hashPassword(customerLogin.password);
    const [customer] = await User.insertMany([
      {
        publicId: 'adm03-acceptance-customer',
        fullName: 'Acceptance Customer',
        email: customerLogin.email,
        mobile: '+919876543210',
        emailVerifiedAt: now,
        passwordHash,
      },
      ...Array.from({ length: 26 }, (_, i) => ({
        publicId: 'adm03-directory-' + i,
        fullName: 'Directory Customer ' + String(i + 1).padStart(2, '0'),
        email: 'directory-' + i + '@example.test',
        passwordHash,
        status: i === 0 ? 'disabled' : 'active',
        emailVerifiedAt: now,
      })),
    ]);
    const category = await Category.create({
      slug: 'acceptance-rings',
      name: 'Acceptance Rings',
      status: 'active',
    });
    const collection = await Collection.create({
      slug: 'acceptance-edit',
      name: 'Acceptance Edit',
      status: 'active',
    });
    await Product.create({
      publicId: 'adm03-acceptance-ring',
      slug: 'adm03-acceptance-ring',
      name: 'Acceptance Ring',
      description: 'Synthetic catalogue record',
      categoryId: category._id,
      collectionIds: [collection._id],
      status: 'active',
    });
    await CommerceOrder.create({
      publicId: randomUUID(),
      quoteId: randomUUID(),
      customerId: customer._id,
      ownerKey: 'acceptance',
      requestKey: randomUUID(),
      contact: { fullName: customer.fullName, email: customer.email, mobile: customer.mobile },
      deliveryAddress: {
        line1: 'Synthetic Lane',
        city: 'Mumbai',
        state: 'Maharashtra',
        pinCode: '400001',
        country: 'IN',
      },
      totals: {
        merchandiseSubtotalPaise: 25000,
        discountPaise: 0,
        shippingPaise: 0,
        taxPaise: 0,
        payablePaise: 25000,
        currency: 'INR',
      },
      lines: [],
      sandbox: true,
      placedAt: now,
      orderState: 'confirmed',
      paymentState: 'paid',
      reservation: { id: randomUUID(), state: 'released', expiresAt: now, changedAt: now },
    });
  }
  const [catalogueWrites, commerceWrites] = await Promise.all([
    checkCatalogueWriteStorage(),
    checkCommerceStorage(),
  ]);
  const app = createApp({
    config,
    logger,
    authService: createAuthService({ logger }),
    catalogueWrites,
    commerceWrites,
    authenticationReady: () => true,
    readinessCheck: async () => ({ database: await database.checkHealth() }),
    writeReadinessCheck: async () => ({
      authentication: true,
      catalogue: catalogueWrites,
      commerceStorage: commerceWrites,
    }),
  });
  await new Promise((ready, reject) => {
    apiServer = app.listen(0, loopback, ready);
    apiServer.once('error', reject);
  });
  const api = 'http://' + loopback + ':' + apiServer.address().port;
  const viteDone = start(
    process.execPath,
    [vite, '--host', loopback, '--port', String(frontPort), '--strictPort'],
    {
      cwd: join(frontend, 'client'),
      env: {
        ...cleanEnv,
        API_PROXY_TARGET: api,
        VITE_API_BASE_URL: '/api/v1',
        VITE_ADMIN_DATA_MODE: 'api',
        VITE_ADM03_DATA_MODE: fixtureMode ? 'preview' : 'integration',
      },
      stdio: 'inherit',
    },
  );
  await until('unified preview and isolated API', async () => {
    const response = await fetch(origin + '/api/v1/ready/writes', {
      signal: AbortSignal.timeout(500),
    });
    return response.ok;
  });
  const signInUrl = origin + '/admin/login';
  const credentials = join(scratch, 'preview-login.json');
  await writeFile(
    credentials,
    JSON.stringify(
      { signInUrl, username, password, ...(!fixtureMode ? { customerLogin } : {}) },
      null,
      2,
    ),
    {
      mode: 0o600,
    },
  );
  process.stdout.write(
    'ADM-03 preview: ' + signInUrl + '\nLocal credentials: ' + credentials + '\n',
  );
  await Promise.race([
    viteDone,
    new Promise((done) => {
      process.once('SIGINT', done);
      process.once('SIGTERM', done);
    }),
  ]);
} finally {
  if (apiServer?.listening) await new Promise((done) => apiServer.close(done));
  await database?.disconnect();
  for (const { child, done } of processes) {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGTERM');
    await done;
  }
  await rm(scratch, { recursive: true, force: true });
}
