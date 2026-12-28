import { promises as fs } from 'fs';
import path from 'path';
import type { Reservation } from './types';

// Storage: Upstash Redis (REST) when configured, otherwise a local JSON file
// (.data/panel.json) for development. Each reservation is one hash field, so
// two owners saving at the same time do not overwrite each other.
const KEY = 'sloth:panel:reservations';
const URL_ = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
const TOKEN = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
const LOCAL_FILE = path.join(process.cwd(), '.data', 'panel.json');

export const storageMode = URL_ && TOKEN ? 'redis' : 'local';

export async function redis(command: (string | number)[]): Promise<unknown> {
  const res = await fetch(URL_!, {
    method: 'POST',
    headers: { Authorization: `Bearer ${TOKEN}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(command),
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(`Redis HTTP ${res.status}`);
  const data = (await res.json()) as { result?: unknown; error?: string };
  if (data.error) throw new Error(data.error);
  return data.result;
}

async function readLocal(): Promise<Record<string, Reservation>> {
  if (process.env.VERCEL) {
    throw new Error('Falta configurar la base de datos (Upstash Redis) para el panel.');
  }
  try {
    return JSON.parse(await fs.readFile(LOCAL_FILE, 'utf8'));
  } catch {
    return {};
  }
}

async function writeLocal(data: Record<string, Reservation>) {
  await fs.mkdir(path.dirname(LOCAL_FILE), { recursive: true });
  await fs.writeFile(LOCAL_FILE, JSON.stringify(data, null, 2));
}

export async function listReservations(): Promise<Reservation[]> {
  if (storageMode === 'redis') {
    const flat = (await redis(['HGETALL', KEY])) as string[] | null;
    const out: Reservation[] = [];
    for (let i = 1; flat && i < flat.length; i += 2) out.push(JSON.parse(flat[i]));
    return out;
  }
  return Object.values(await readLocal());
}

export async function getReservation(id: string): Promise<Reservation | null> {
  if (storageMode === 'redis') {
    const raw = (await redis(['HGET', KEY, id])) as string | null;
    return raw ? JSON.parse(raw) : null;
  }
  return (await readLocal())[id] ?? null;
}

export async function findByFormToken(token: string): Promise<Reservation | null> {
  if (!token || token.length < 20) return null;
  return (await listReservations()).find((r) => r.formToken === token) ?? null;
}

export async function saveReservation(r: Reservation): Promise<void> {
  if (storageMode === 'redis') {
    await redis(['HSET', KEY, r.id, JSON.stringify(r)]);
    return;
  }
  const all = await readLocal();
  all[r.id] = r;
  await writeLocal(all);
}

export async function deleteReservation(id: string): Promise<void> {
  if (storageMode === 'redis') {
    await redis(['HDEL', KEY, id]);
    return;
  }
  const all = await readLocal();
  delete all[id];
  await writeLocal(all);
}
