import crypto from 'node:crypto';
import express, { type NextFunction, type Request, type Response } from 'express';
import { MongoClient, type Collection } from 'mongodb';
import dotenv from 'dotenv';
import { validateBackupJson } from '../src/utils/mobileStorage';

dotenv.config();

const mongoUri = process.env.MONGODB_URI?.trim();
const mongoDatabase = process.env.MONGODB_DB?.trim();
const host = process.env.API_HOST?.trim() || '127.0.0.1';
const port = Number(process.env.API_PORT || 3100);
const apiToken = process.env.API_TOKEN || '';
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

const isLoopbackHost = ['127.0.0.1', '::1', 'localhost'].includes(host);
if (!isLoopbackHost && apiToken.length < 32) {
  throw new Error('API_TOKEN minimal 32 karakter wajib diatur jika API_HOST bukan localhost.');
}

interface StoredBackup {
  storeId: string;
  revision: number;
  updatedAt: string;
  backup: unknown;
}

const client = new MongoClient(mongoUri, {
  maxPoolSize: 10,
  serverSelectionTimeoutMS: 10000,
});
let backups: Collection<StoredBackup>;

function authenticate(req: Request, res: Response, next: NextFunction) {
  if (!apiToken && isLoopbackHost) {
    next();
    return;
  }

  const authorization = req.header('authorization') || '';
  const supplied = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  const expectedBytes = Buffer.from(apiToken);
  const suppliedBytes = Buffer.from(supplied);

  if (
    suppliedBytes.length !== expectedBytes.length ||
    !crypto.timingSafeEqual(suppliedBytes, expectedBytes)
  ) {
    res.status(401).json({ error: 'Autentikasi API gagal.' });
    return;
  }
  next();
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
  res.setHeader('Access-Control-Allow-Methods', 'GET, PUT, OPTIONS');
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

app.use('/api/v1', authenticate);

app.get('/api/v1/stores/:storeId/backup', async (req, res) => {
  const { storeId } = req.params;
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(storeId)) {
    res.status(400).json({ error: 'storeId hanya boleh berisi huruf, angka, - dan _.' });
    return;
  }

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

app.put('/api/v1/stores/:storeId/backup', async (req, res) => {
  const { storeId } = req.params;
  if (!/^[a-zA-Z0-9_-]{1,64}$/.test(storeId)) {
    res.status(400).json({ error: 'storeId hanya boleh berisi huruf, angka, - dan _.' });
    return;
  }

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
  if (error instanceof SyntaxError) {
    res.status(400).json({ error: 'Body harus berupa JSON yang valid.' });
    return;
  }
  res.status(500).json({ error: 'Terjadi kesalahan pada server.' });
});

async function start() {
  await client.connect();
  await client.db(mongoDatabase).command({ ping: 1 });
  backups = client.db(mongoDatabase).collection<StoredBackup>('omc_store_backups');
  await backups.createIndex({ storeId: 1 }, { unique: true });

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

