import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import { MongoClient, type Collection, type Filter } from 'mongodb';
import dotenv from 'dotenv';
import { validateBackupJson } from '../src/utils/mobileStorage';
import { ProductSchema } from '../src/lib/storage.ts';
import { OrderSchema } from '../src/lib/storage.ts';
import type { Order, Product } from '../src/types';

dotenv.config();

const mongoUri = process.env.MONGODB_URI?.trim();
const mongoDatabase = process.env.MONGODB_DB?.trim();
const host = process.env.API_HOST?.trim() || '127.0.0.1';
const port = Number(process.env.API_PORT || 3100);
const allowedOrigins = (process.env.API_CORS_ORIGINS || 'http://localhost:3000,http://127.0.0.1:3000,https://localhost,capacitor://localhost')
  .split(',')
  .map((origin) => origin.trim())
  .filter(Boolean);

if (!mongoUri) {
  throw new Error('MONGODB_URI wajib diatur di environment server.');
}
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error('API_PORT harus berupa port TCP yang valid.');
}

interface StoredBackup {
  storeId: string;
  revision: number;
  updatedAt: string;
  backup: unknown;
}

interface StoredProductCatalog {
  storeId: string;
  revision: number;
  updatedAt: string;
  products: Product[];
}

interface StoredOrder {
  storeId: string;
  idempotencyKey: string;
  requestHash: string;
  createdAt: string;
  order: Order;
}

type UserRole = 'owner' | 'manager' | 'cashier' | 'viewer';

interface StoredUser {
  id: string;
  email: string;
  emailLower: string;
  passwordHash: string;
  status: 'active' | 'disabled';
  createdAt: string;
  bootstrapPending?: boolean;
}

interface StoreMembership {
  userId: string;
  storeId: string;
  role: UserRole;
  status: 'active' | 'disabled';
}

interface StoredSession {
  id: string;
  userId: string;
  tokenHash: string;
  createdAt: string;
  expiresAt: Date;
  revokedAt: string | null;
}

interface AuthContext {
  userId: string;
  email: string;
  sessionId: string;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthContext;
    }
  }
}

const client = new MongoClient(mongoUri, {
  maxPoolSize: 10,
  serverSelectionTimeoutMS: 10000,
});
let backups: Collection<StoredBackup>;
let productCatalogs: Collection<StoredProductCatalog>;
let storeOrders: Collection<StoredOrder>;
let users: Collection<StoredUser>;
let memberships: Collection<StoreMembership>;
let sessions: Collection<StoredSession>;
let dummyPasswordHash = '';

const SESSION_LIFETIME_MS = 12 * 60 * 60 * 1000;
const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_MAX_IP_ATTEMPTS = 120;
const LOGIN_MAX_ACCOUNT_ATTEMPTS = 10;
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

function derivePassword(password: string, salt: Buffer): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    crypto.scrypt(password, salt, 64, {
      N: 32768,
      r: 8,
      p: 1,
      maxmem: 64 * 1024 * 1024,
    }, (error, derivedKey) => {
      if (error) reject(error);
      else resolve(derivedKey);
    });
  });
}

async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const derived = await derivePassword(password, salt);
  return `scrypt$32768$8$1$${salt.toString('hex')}$${derived.toString('hex')}`;
}

async function verifyPassword(password: string, encoded: string): Promise<boolean> {
  const parts = encoded.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt' || parts[1] !== '32768' || parts[2] !== '8' || parts[3] !== '1') {
    return false;
  }
  if (!/^[a-f0-9]{32}$/.test(parts[4]) || !/^[a-f0-9]{128}$/.test(parts[5])) return false;
  const expected = Buffer.from(parts[5], 'hex');
  const actual = await derivePassword(password, Buffer.from(parts[4], 'hex'));
  return crypto.timingSafeEqual(actual, expected);
}

function tokenDigest(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, entry]) => `${JSON.stringify(key)}:${stableStringify(entry)}`);
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

function parseOrderCursor(value: string): { createdAt: string; orderId: string } | null {
  try {
    const decoded = JSON.parse(Buffer.from(value, 'base64url').toString('utf8')) as Record<string, unknown>;
    if (typeof decoded.createdAt !== 'string' || !Number.isFinite(Date.parse(decoded.createdAt))) return null;
    if (typeof decoded.orderId !== 'string' || decoded.orderId.length < 1 || decoded.orderId.length > 128) return null;
    return { createdAt: decoded.createdAt, orderId: decoded.orderId };
  } catch {
    return null;
  }
}

function consumeLoginAttempt(key: string, maxAttempts: number): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();
  if (loginAttempts.size > 5000) {
    for (const [attemptKey, attempt] of loginAttempts) {
      if (attempt.resetAt <= now) loginAttempts.delete(attemptKey);
      if (loginAttempts.size <= 4000) break;
    }
  }
  const current = loginAttempts.get(key);
  if (!current || current.resetAt <= now) {
    loginAttempts.set(key, { count: 1, resetAt: now + LOGIN_WINDOW_MS });
    return { allowed: true, retryAfterSeconds: 0 };
  }
  current.count += 1;
  return {
    allowed: current.count <= maxAttempts,
    retryAfterSeconds: Math.max(1, Math.ceil((current.resetAt - now) / 1000)),
  };
}

async function bootstrapOwner() {
  const email = process.env.BOOTSTRAP_OWNER_EMAIL?.trim().toLowerCase();
  const password = process.env.BOOTSTRAP_OWNER_PASSWORD;
  const storeId = process.env.BOOTSTRAP_OWNER_STORE_ID?.trim();
  const providedCount = [email, password, storeId].filter(Boolean).length;

  if (providedCount === 0) {
    if (await users.countDocuments() === 0) {
      console.warn('No owner account exists yet. Configure BOOTSTRAP_OWNER_* to create the first account.');
    }
    return;
  }
  if (providedCount !== 3) {
    throw new Error('BOOTSTRAP_OWNER_EMAIL, BOOTSTRAP_OWNER_PASSWORD, dan BOOTSTRAP_OWNER_STORE_ID harus diatur bersama.');
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error('BOOTSTRAP_OWNER_EMAIL harus berupa alamat email yang valid.');
  }
  if (!password || password.length < 12 || Buffer.byteLength(password, 'utf8') > 128) {
    throw new Error('BOOTSTRAP_OWNER_PASSWORD harus 12–128 byte.');
  }
  if (!storeId || !/^[a-zA-Z0-9_-]{1,64}$/.test(storeId)) {
    throw new Error('BOOTSTRAP_OWNER_STORE_ID hanya boleh berisi huruf, angka, - dan _.');
  }

  const existingUser = await users.findOne({ emailLower: email });
  if (existingUser) {
    if (existingUser.bootstrapPending) {
      await memberships.updateOne(
        { userId: existingUser.id, storeId },
        { $setOnInsert: { userId: existingUser.id, storeId, role: 'owner', status: 'active' } },
        { upsert: true },
      );
      await users.updateOne({ id: existingUser.id }, { $unset: { bootstrapPending: '' } });
    }
    return;
  }

  if (await users.countDocuments() > 0) return;

  const user: StoredUser = {
    id: crypto.randomUUID(),
    email,
    emailLower: email,
    passwordHash: await hashPassword(password),
    status: 'active',
    createdAt: new Date().toISOString(),
    bootstrapPending: true,
  };
  await users.insertOne(user);
  await memberships.updateOne(
    { userId: user.id, storeId },
    { $setOnInsert: { userId: user.id, storeId, role: 'owner', status: 'active' } },
    { upsert: true },
  );
  await users.updateOne({ id: user.id }, { $unset: { bootstrapPending: '' } });
  console.log(`Bootstrap owner created for outlet ${storeId}. Remove bootstrap credentials from the server environment.`);
}

async function authenticate(req: Request, res: Response, next: NextFunction) {
  const authorization = req.header('authorization') || '';
  const supplied = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (!supplied || supplied.length > 256) {
    res.status(401).json({ error: 'Autentikasi API gagal.' });
    return;
  }

  try {
    const session = await sessions.findOne({ tokenHash: tokenDigest(supplied), revokedAt: null });
    if (!session || session.expiresAt.getTime() <= Date.now()) {
      res.status(401).json({ error: 'Sesi tidak valid atau sudah berakhir. Silakan login kembali.' });
      return;
    }
    const user = await users.findOne({ id: session.userId, status: 'active' });
    if (!user) {
      res.status(401).json({ error: 'Akun tidak aktif atau tidak ditemukan.' });
      return;
    }
    req.auth = { userId: user.id, email: user.email, sessionId: session.id };
    next();
  } catch {
    res.status(503).json({ error: 'Tidak dapat memeriksa sesi autentikasi.' });
  }
}

function authorizeStore(allowedRoles: UserRole[]) {
  return async (req: Request, res: Response, next: NextFunction) => {
    const storeId = getStoreId(req);
    if (!storeId || !/^[a-zA-Z0-9_-]{1,64}$/.test(storeId)) {
      res.status(400).json({ error: 'storeId hanya boleh berisi huruf, angka, - dan _.' });
      return;
    }
    if (!req.auth) {
      res.status(401).json({ error: 'Autentikasi diperlukan.' });
      return;
    }
    try {
      const membership = await memberships.findOne({
        userId: req.auth.userId,
        storeId,
        status: 'active',
      });
      if (!membership || !allowedRoles.includes(membership.role)) {
        res.status(404).json({ error: 'Outlet tidak ditemukan atau akun tidak memiliki izin.' });
        return;
      }
      next();
    } catch {
      res.status(503).json({ error: 'Tidak dapat memeriksa izin outlet.' });
    }
  };
}

function getStoreId(req: Request): string {
  const value = req.params.storeId;
  return Array.isArray(value) ? value[0] ?? '' : value ?? '';
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '15mb', strict: true }));
app.use((req, res, next) => {
  const origin = req.header('origin');
  if (origin && !allowedOrigins.includes(origin)) {
    res.status(403).json({ error: 'Origin tidak diizinkan.' });
    return;
  }
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
  }
  if (req.path.startsWith('/api/')) res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type');
  if (req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }
  next();
});

app.get('/healthz', async (_req, res) => {
  try {
    await client.db(mongoDatabase).command({ ping: 1 });
    res.json({ status: 'ok', database: 'connected' });
  } catch {
    res.status(503).json({ status: 'unavailable', database: 'disconnected' });
  }
});

app.post('/api/v1/auth/login', async (req, res) => {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!email || email.length > 254 || !password || Buffer.byteLength(password, 'utf8') > 128) {
    res.status(400).json({ error: 'Email dan kata sandi wajib diisi.' });
    return;
  }

  const clientIp = req.ip || 'unknown';
  const ipAttempt = consumeLoginAttempt(`ip:${clientIp}`, LOGIN_MAX_IP_ATTEMPTS);
  const accountAttempt = consumeLoginAttempt(`account:${tokenDigest(email).slice(0, 24)}`, LOGIN_MAX_ACCOUNT_ATTEMPTS);
  if (!ipAttempt.allowed || !accountAttempt.allowed) {
    res.setHeader('Retry-After', String(Math.max(ipAttempt.retryAfterSeconds, accountAttempt.retryAfterSeconds)));
    res.status(429).json({ error: 'Terlalu banyak percobaan login. Coba lagi beberapa menit.' });
    return;
  }

  try {
    const user = await users.findOne({ emailLower: email, status: 'active' });
    const passwordValid = user
      ? await verifyPassword(password, user.passwordHash)
      : await verifyPassword(password, dummyPasswordHash);
    if (!user || !passwordValid) {
      res.status(401).json({ error: 'Email atau kata sandi tidak cocok.' });
      return;
    }

    const storeMemberships = await memberships.find({ userId: user.id, status: 'active' }).toArray();
    const rawToken = crypto.randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + SESSION_LIFETIME_MS);
    await sessions.insertOne({
      id: crypto.randomUUID(),
      userId: user.id,
      tokenHash: tokenDigest(rawToken),
      createdAt: new Date().toISOString(),
      expiresAt,
      revokedAt: null,
    });

    res.json({
      token: rawToken,
      expiresAt: expiresAt.toISOString(),
      user: { id: user.id, email: user.email },
      stores: storeMemberships.map(({ storeId, role }) => ({ storeId, role })),
    });
  } catch {
    res.status(503).json({ error: 'Login belum dapat diproses. Coba lagi nanti.' });
  }
});

app.get('/api/v1/auth/me', authenticate, async (req, res) => {
  try {
    const storeMemberships = await memberships.find({ userId: req.auth!.userId, status: 'active' }).toArray();
    res.json({
      user: { id: req.auth!.userId, email: req.auth!.email },
      stores: storeMemberships.map(({ storeId, role }) => ({ storeId, role })),
    });
  } catch {
    res.status(503).json({ error: 'Tidak dapat memuat profil akun.' });
  }
});

app.post('/api/v1/auth/logout', authenticate, async (req, res) => {
  try {
    await sessions.updateOne(
      { id: req.auth!.sessionId, userId: req.auth!.userId, revokedAt: null },
      { $set: { revokedAt: new Date().toISOString() } },
    );
    res.sendStatus(204);
  } catch {
    res.status(503).json({ error: 'Tidak dapat mengakhiri sesi.' });
  }
});

app.get('/api/v1/stores/:storeId/backup', authenticate, authorizeStore(['owner', 'manager']), async (req, res) => {
  const storeId = getStoreId(req);

  try {
    const document = await backups.findOne({ storeId });
    res.json({
      storeId,
      revision: document?.revision ?? 0,
      updatedAt: document?.updatedAt ?? null,
      backup: document?.backup ?? null,
    });
  } catch {
    res.status(503).json({ error: 'Tidak dapat membaca backup dari database.' });
  }
});

app.get('/api/v1/stores/:storeId/products', authenticate, authorizeStore(['owner', 'manager', 'cashier', 'viewer']), async (req, res) => {
  const storeId = getStoreId(req);
  try {
    const catalog = await productCatalogs.findOne({ storeId });
    res.json({
      storeId,
      revision: catalog?.revision ?? 0,
      updatedAt: catalog?.updatedAt ?? null,
      products: catalog?.products ?? [],
    });
  } catch {
    res.status(503).json({ error: 'Tidak dapat membaca katalog produk dari database.' });
  }
});

app.put('/api/v1/stores/:storeId/products', authenticate, authorizeStore(['owner', 'manager']), async (req, res) => {
  const storeId = getStoreId(req);
  const expectedRevision = req.body?.expectedRevision;
  const products = req.body?.products;
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
    res.status(400).json({ error: 'expectedRevision wajib berupa integer nol atau lebih.' });
    return;
  }
  if (!Array.isArray(products) || products.length > 10000) {
    res.status(400).json({ error: 'products harus berupa array dengan maksimal 10.000 produk.' });
    return;
  }

  const parsedProducts: Product[] = [];
  const productIds = new Set<string>();
  for (const candidate of products) {
    const parsed = ProductSchema.safeParse(candidate);
    if (!parsed.success) {
      res.status(422).json({ error: 'Satu atau lebih produk tidak sesuai schema katalog.' });
      return;
    }
    if (productIds.has(parsed.data.id)) {
      res.status(422).json({ error: 'Setiap produk harus memiliki id unik dalam outlet.' });
      return;
    }
    productIds.add(parsed.data.id);
    parsedProducts.push(parsed.data);
  }

  const updatedAt = new Date().toISOString();
  const nextCatalog: StoredProductCatalog = {
    storeId,
    revision: expectedRevision + 1,
    updatedAt,
    products: parsedProducts,
  };
  try {
    const result = await productCatalogs.replaceOne(
      { storeId, revision: expectedRevision },
      nextCatalog,
      { upsert: expectedRevision === 0 },
    );
    if (result.matchedCount === 0 && result.upsertedCount === 0) {
      res.status(409).json({ error: 'Revision katalog sudah berubah. Muat ulang sebelum menyimpan.' });
      return;
    }
    res.json({ storeId, revision: nextCatalog.revision, updatedAt });
  } catch (error) {
    if ((error as { code?: number })?.code === 11000) {
      res.status(409).json({ error: 'Katalog outlet diubah oleh permintaan lain. Muat ulang lalu coba lagi.' });
      return;
    }
    res.status(503).json({ error: 'Tidak dapat menyimpan katalog produk ke database.' });
  }
});

app.get('/api/v1/stores/:storeId/orders', authenticate, authorizeStore(['owner', 'manager', 'cashier', 'viewer']), async (req, res) => {
  const storeId = getStoreId(req);
  const requestedLimit = req.query.limit === undefined ? 50 : Number(req.query.limit);
  if (!Number.isInteger(requestedLimit) || requestedLimit < 1 || requestedLimit > 100) {
    res.status(400).json({ error: 'limit harus berupa integer antara 1 dan 100.' });
    return;
  }

  const filter: Filter<StoredOrder> = { storeId };
  if (typeof req.query.before === 'string') {
    const cursor = parseOrderCursor(req.query.before);
    if (!cursor) {
      res.status(400).json({ error: 'Cursor order tidak valid.' });
      return;
    }
    filter.$or = [
      { 'order.createdAt': { $lt: cursor.createdAt } },
      { 'order.createdAt': cursor.createdAt, 'order.id': { $lt: cursor.orderId } },
    ];
  } else if (req.query.before !== undefined) {
    res.status(400).json({ error: 'Cursor order tidak valid.' });
    return;
  }

  try {
    const rows = await storeOrders.find(filter)
      .sort({ 'order.createdAt': -1, 'order.id': -1 })
      .limit(requestedLimit + 1)
      .toArray();
    const hasMore = rows.length > requestedLimit;
    const page = rows.slice(0, requestedLimit);
    const lastOrder = page[page.length - 1]?.order;
    const nextCursor = hasMore && lastOrder
      ? Buffer.from(JSON.stringify({ createdAt: lastOrder.createdAt, orderId: lastOrder.id })).toString('base64url')
      : null;
    res.json({ storeId, orders: page.map((row) => row.order), nextCursor });
  } catch {
    res.status(503).json({ error: 'Tidak dapat membaca order dari database.' });
  }
});

app.post('/api/v1/stores/:storeId/orders', authenticate, authorizeStore(['owner', 'manager', 'cashier']), async (req, res) => {
  const storeId = getStoreId(req);
  const idempotencyKey = req.header('idempotency-key')?.trim() || '';
  if (!/^[a-zA-Z0-9._:-]{8,128}$/.test(idempotencyKey)) {
    res.status(400).json({ error: 'Header Idempotency-Key wajib berisi 8–128 karakter aman.' });
    return;
  }

  const parsed = OrderSchema.safeParse(req.body?.order);
  if (!parsed.success) {
    res.status(422).json({ error: 'Order tidak sesuai schema aplikasi.' });
    return;
  }
  if (!parsed.data.id || parsed.data.id.length > 128 || !parsed.data.orderNumber || parsed.data.orderNumber.length > 128 || parsed.data.items.length > 1000) {
    res.status(422).json({ error: 'Order memerlukan ID, nomor order, dan maksimal 1.000 item.' });
    return;
  }
  const createdAtTime = Date.parse(parsed.data.createdAt);
  if (!Number.isFinite(createdAtTime)) {
    res.status(422).json({ error: 'createdAt order harus berupa tanggal yang valid.' });
    return;
  }

  const order: Order = { ...parsed.data, createdAt: new Date(createdAtTime).toISOString() };
  const requestHash = tokenDigest(stableStringify(order));
  try {
    const existing = await storeOrders.findOne({ storeId, idempotencyKey });
    if (existing) {
      if (existing.requestHash !== requestHash) {
        res.status(409).json({ error: 'Idempotency-Key ini sudah dipakai untuk payload order yang berbeda.' });
        return;
      }
      res.status(200).json({ order: existing.order, replayed: true });
      return;
    }

    const record: StoredOrder = {
      storeId,
      idempotencyKey,
      requestHash,
      createdAt: new Date().toISOString(),
      order,
    };
    await storeOrders.insertOne(record);
    res.status(201).json({ order, replayed: false });
  } catch (error) {
    if ((error as { code?: number })?.code === 11000) {
      try {
        const existing = await storeOrders.findOne({ storeId, idempotencyKey });
        if (existing) {
          if (existing.requestHash !== requestHash) {
            res.status(409).json({ error: 'Idempotency-Key ini sudah dipakai untuk payload order yang berbeda.' });
            return;
          }
          res.status(200).json({ order: existing.order, replayed: true });
          return;
        }
        res.status(409).json({ error: 'ID order sudah tercatat di outlet ini.' });
      } catch {
        res.status(503).json({ error: 'Tidak dapat memeriksa hasil penyimpanan order.' });
      }
      return;
    }
    res.status(503).json({ error: 'Tidak dapat menyimpan order ke database.' });
  }
});

app.put('/api/v1/stores/:storeId/backup', authenticate, authorizeStore(['owner', 'manager']), async (req, res) => {
  const storeId = getStoreId(req);

  const expectedRevision = req.body?.expectedRevision;
  if (!Number.isSafeInteger(expectedRevision) || expectedRevision < 0) {
    res.status(400).json({ error: 'expectedRevision wajib berupa integer nol atau lebih.' });
    return;
  }

  const validation = validateBackupJson(JSON.stringify(req.body?.backup));
  if (!validation.valid || !validation.data) {
    res.status(400).json({ error: validation.error || 'Payload backup tidak valid.' });
    return;
  }

  const now = new Date().toISOString();
  const nextDocument: StoredBackup = {
    storeId,
    revision: expectedRevision + 1,
    updatedAt: now,
    backup: validation.data,
  };

  try {
    const result = await backups.replaceOne(
      { storeId, revision: expectedRevision },
      nextDocument,
      { upsert: expectedRevision === 0 },
    );

    if (result.matchedCount === 0 && result.upsertedCount === 0) {
      res.status(409).json({ error: 'Revision sudah berubah. Muat ulang backup sebelum menyimpan.' });
      return;
    }

    res.json({ storeId, revision: nextDocument.revision, updatedAt: now });
  } catch (error) {
    if ((error as { code?: number })?.code === 11000) {
      res.status(409).json({ error: 'Backup outlet sudah dibuat oleh permintaan lain. Muat ulang lalu coba lagi.' });
      return;
    }
    res.status(503).json({ error: 'Tidak dapat menyimpan backup ke database.' });
  }
});

app.use((error: unknown, _req: Request, res: Response, _next: NextFunction) => {
  const requestError = error as { type?: string; status?: number };
  if (requestError?.type === 'entity.too.large') {
    res.status(413).json({ error: 'Ukuran body melebihi batas API 15 MB.' });
    return;
  }
  if (error instanceof SyntaxError || requestError?.type === 'entity.parse.failed') {
    res.status(400).json({ error: 'Body harus berupa JSON yang valid.' });
    return;
  }
  res.status(500).json({ error: 'Terjadi kesalahan pada server.' });
});

async function start() {
  await client.connect();
  await client.db(mongoDatabase).command({ ping: 1 });
  backups = client.db(mongoDatabase).collection<StoredBackup>('omc_store_backups');
  productCatalogs = client.db(mongoDatabase).collection<StoredProductCatalog>('omc_store_products');
  storeOrders = client.db(mongoDatabase).collection<StoredOrder>('omc_store_orders');
  users = client.db(mongoDatabase).collection<StoredUser>('omc_users');
  memberships = client.db(mongoDatabase).collection<StoreMembership>('omc_store_memberships');
  sessions = client.db(mongoDatabase).collection<StoredSession>('omc_auth_sessions');
  await backups.createIndex({ storeId: 1 }, { unique: true });
  await productCatalogs.createIndex({ storeId: 1 }, { unique: true });
  await storeOrders.createIndex({ storeId: 1, idempotencyKey: 1 }, { unique: true });
  await storeOrders.createIndex({ storeId: 1, 'order.id': 1 }, { unique: true });
  await storeOrders.createIndex({ storeId: 1, 'order.createdAt': -1, 'order.id': -1 });
  await users.createIndex({ emailLower: 1 }, { unique: true });
  await memberships.createIndex({ userId: 1, storeId: 1 }, { unique: true });
  await sessions.createIndex({ tokenHash: 1 }, { unique: true });
  await sessions.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 });
  dummyPasswordHash = await hashPassword(crypto.randomBytes(24).toString('hex'));
  await bootstrapOwner();

  const server = app.listen(port, host, () => {
    console.log(`OMC API listening on http://${host}:${port}`);
  });

  const shutdown = async () => {
    server.close(async () => {
      await client.close();
      process.exit(0);
    });
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

start().catch(async (error: unknown) => {
  const name = error instanceof Error ? error.name : 'UnknownError';
  console.error(`Gagal memulai OMC API ( ${name} ). Periksa koneksi MongoDB dan konfigurasi server.`);
  await client.close().catch(() => undefined);
  process.exit(1);
});

