import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';

export interface ApiKeyRecord {
  id: string;
  name: string;
  institutionId: string;
  prefix: string;
  keyHash: string;
  status: 'ACTIVE' | 'REVOKED';
  createdBy: string;
  createdAt: string;
  lastUsedAt?: string;
  requestCount: number;
}

export interface PublicApiKeySummary {
  id: string;
  name: string;
  institutionId: string;
  prefix: string;
  status: 'ACTIVE' | 'REVOKED';
  createdBy: string;
  createdAt: string;
  lastUsedAt?: string;
  requestCount: number;
}

let cachedKeys: ApiKeyRecord[] | null = null;

function resolveKeysFilePath(): string {
  if (process.env.VERCEL) {
    return path.join(os.tmpdir(), '.lakverse-data', 'api-keys.json');
  }
  return path.resolve(process.cwd(), '.lakverse-data', 'api-keys.json');
}

function getRtdbApiKeysUrl(): string {
  const projectId = process.env.FIREBASE_PROJECT_ID?.trim() || 'lakverse-17ae0';
  const secret = process.env.FIREBASE_DATABASE_SECRET?.trim();
  const base = `https://${projectId}-default-rtdb.firebaseio.com/lakverse/apiKeys.json`;
  return secret ? `${base}?auth=${encodeURIComponent(secret)}` : base;
}

function hashApiKey(rawKey: string): string {
  return crypto.createHash('sha256').update(rawKey).digest('hex');
}

async function loadKeys(): Promise<ApiKeyRecord[]> {
  // 1. Always read from Firebase Realtime Database first so all devices/instances stay in sync
  try {
    const res = await fetch(getRtdbApiKeysUrl(), { method: 'GET' });
    if (res.ok) {
      const data = await res.json();
      if (Array.isArray(data)) {
        cachedKeys = data as ApiKeyRecord[];
        return cachedKeys;
      }
      if (data && typeof data === 'object') {
        cachedKeys = Object.values(data) as ApiKeyRecord[];
        return cachedKeys;
      }
      if (data === null) {
        cachedKeys = [];
        return cachedKeys;
      }
    }
  } catch {
    // Fall back to in-memory cache or local disk / tmp
  }

  if (cachedKeys) return cachedKeys;

  // 2. Fallback to local disk / tmp
  const filePath = resolveKeysFilePath();
  if (fs.existsSync(filePath)) {
    try {
      const parsed = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      if (Array.isArray(parsed)) {
        cachedKeys = parsed as ApiKeyRecord[];
        return cachedKeys;
      }
    } catch {
      // Ignore malformed file
    }
  }
  cachedKeys = [];
  return cachedKeys;
}

async function saveKeys(keys: ApiKeyRecord[]): Promise<void> {
  cachedKeys = keys;
  const filePath = resolveKeysFilePath();
  try {
    fs.mkdirSync(path.dirname(filePath), { recursive: true });
    fs.writeFileSync(filePath, JSON.stringify(keys, null, 2), 'utf8');
  } catch (err) {
    console.error('Failed to persist API keys locally:', err);
  }

  try {
    await fetch(getRtdbApiKeysUrl(), {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(keys),
    });
  } catch (err) {
    console.error('Failed to persist API keys to Realtime DB:', err);
  }
}

export async function createApiKey(params: {
  name: string;
  institutionId: string;
  createdBy: string;
}): Promise<{ rawKey: string; record: PublicApiKeySummary }> {
  const keys = await loadKeys();
  const rawSecret = crypto.randomBytes(24).toString('hex');
  const rawKey = `lkv_live_${rawSecret}`;
  const prefix = rawKey.slice(0, 16);
  const record: ApiKeyRecord = {
    id: `key_${crypto.randomBytes(6).toString('hex')}`,
    name: params.name.trim() || 'ERP Integration Key',
    institutionId: params.institutionId.trim() || 'inst_sankalp',
    prefix,
    keyHash: hashApiKey(rawKey),
    status: 'ACTIVE',
    createdBy: params.createdBy,
    createdAt: new Date().toISOString(),
    requestCount: 0,
  };
  keys.unshift(record);
  await saveKeys(keys);
  const { keyHash: _omit, ...summary } = record;
  return { rawKey, record: summary };
}

export async function listApiKeys(institutionId?: string): Promise<PublicApiKeySummary[]> {
  const keys = await loadKeys();
  return keys
    .filter((k) => !institutionId || k.institutionId === institutionId)
    .map(({ keyHash: _omit, ...summary }) => summary);
}

export async function revokeApiKey(keyId: string, institutionId?: string): Promise<boolean> {
  const keys = await loadKeys();
  const idx = keys.findIndex(
    (k) => k.id === keyId && (!institutionId || k.institutionId === institutionId)
  );
  if (idx === -1) return false;
  keys[idx].status = 'REVOKED';
  await saveKeys(keys);
  return true;
}

export async function verifyApiKey(rawKey: string): Promise<{
  ok: boolean;
  institutionId?: string;
  keyId?: string;
  error?: string;
}> {
  const trimmed = rawKey.trim();
  if (!trimmed) return { ok: false, error: 'Missing API key.' };

  const envMaster = process.env.LAKVERSE_MASTER_API_KEY?.trim();
  if (envMaster && trimmed === envMaster) {
    return { ok: true, institutionId: 'inst_sankalp', keyId: 'env_master' };
  }

  const candidateHash = hashApiKey(trimmed);
  const keys = await loadKeys();
  const found = keys.find((k) => k.keyHash === candidateHash);
  if (!found) {
    return { ok: false, error: 'Invalid API key.' };
  }
  if (found.status !== 'ACTIVE') {
    return { ok: false, error: 'API key has been revoked.' };
  }

  found.lastUsedAt = new Date().toISOString();
  found.requestCount += 1;
  await saveKeys(keys);
  return { ok: true, institutionId: found.institutionId, keyId: found.id };
}
