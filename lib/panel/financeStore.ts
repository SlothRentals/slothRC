import { promises as fs } from 'fs';
import path from 'path';
import { redis, storageMode } from './store';
import type { FinanceEntry, FinanceSettings, MonthClose } from './finance';

// Same storage as the reservations: Upstash Redis in production (one hash
// field per movement, so two partners saving at once don't collide), and a
// local JSON file in development.
const ENTRIES = 'sloth:panel:finance:entries';
const CLOSES = 'sloth:panel:finance:closes';
const SETTINGS = 'sloth:panel:finance:settings';
const LOCAL_FILE = path.join(process.cwd(), '.data', 'finance.json');

type LocalData = { entries: Record<string, FinanceEntry>; closes: Record<string, MonthClose>; settings?: FinanceSettings };

async function readLocal(): Promise<LocalData> {
  if (process.env.VERCEL) throw new Error('Falta configurar la base de datos (Upstash Redis) para el panel.');
  try {
    const d = JSON.parse(await fs.readFile(LOCAL_FILE, 'utf8'));
    return { entries: d.entries ?? {}, closes: d.closes ?? {}, settings: d.settings };
  } catch {
    return { entries: {}, closes: {} };
  }
}
async function writeLocal(d: LocalData) {
  await fs.mkdir(path.dirname(LOCAL_FILE), { recursive: true });
  await fs.writeFile(LOCAL_FILE, JSON.stringify(d, null, 2));
}

async function hvals<T>(key: string): Promise<T[]> {
  const flat = (await redis(['HGETALL', key])) as string[] | null;
  const out: T[] = [];
  for (let i = 1; flat && i < flat.length; i += 2) out.push(JSON.parse(flat[i]));
  return out;
}

export async function listEntries(): Promise<FinanceEntry[]> {
  if (storageMode === 'redis') return hvals<FinanceEntry>(ENTRIES);
  return Object.values((await readLocal()).entries);
}

export async function getEntry(id: string): Promise<FinanceEntry | null> {
  if (storageMode === 'redis') {
    const raw = (await redis(['HGET', ENTRIES, id])) as string | null;
    return raw ? JSON.parse(raw) : null;
  }
  return (await readLocal()).entries[id] ?? null;
}

export async function saveEntries(list: FinanceEntry[]): Promise<void> {
  if (!list.length) return;
  if (storageMode === 'redis') {
    await redis(['HSET', ENTRIES, ...list.flatMap((e) => [e.id, JSON.stringify(e)])]);
    return;
  }
  const d = await readLocal();
  for (const e of list) d.entries[e.id] = e;
  await writeLocal(d);
}

export async function deleteEntry(id: string): Promise<void> {
  if (storageMode === 'redis') {
    await redis(['HDEL', ENTRIES, id]);
    return;
  }
  const d = await readLocal();
  delete d.entries[id];
  await writeLocal(d);
}

export async function listCloses(): Promise<MonthClose[]> {
  if (storageMode === 'redis') return hvals<MonthClose>(CLOSES);
  return Object.values((await readLocal()).closes);
}

export async function saveClose(c: MonthClose): Promise<void> {
  if (storageMode === 'redis') {
    await redis(['HSET', CLOSES, c.month, JSON.stringify(c)]);
    return;
  }
  const d = await readLocal();
  d.closes[c.month] = c;
  await writeLocal(d);
}

export async function deleteClose(month: string): Promise<void> {
  if (storageMode === 'redis') {
    await redis(['HDEL', CLOSES, month]);
    return;
  }
  const d = await readLocal();
  delete d.closes[month];
  await writeLocal(d);
}

export async function getSettings(): Promise<FinanceSettings> {
  if (storageMode === 'redis') {
    const raw = (await redis(['GET', SETTINGS])) as string | null;
    return raw ? JSON.parse(raw) : { initialBalance: 0 };
  }
  return (await readLocal()).settings ?? { initialBalance: 0 };
}

export async function saveSettings(s: FinanceSettings): Promise<void> {
  if (storageMode === 'redis') {
    await redis(['SET', SETTINGS, JSON.stringify(s)]);
    return;
  }
  const d = await readLocal();
  d.settings = s;
  await writeLocal(d);
}

/** Deletes several movements at once. */
export async function deleteEntries(ids: string[]): Promise<void> {
  if (!ids.length) return;
  if (storageMode === 'redis') {
    await redis(['HDEL', ENTRIES, ...ids]);
    return;
  }
  const d = await readLocal();
  for (const id of ids) delete d.entries[id];
  await writeLocal(d);
}

/** Deletes several month closes at once. */
export async function deleteCloses(months: string[]): Promise<void> {
  if (!months.length) return;
  if (storageMode === 'redis') {
    await redis(['HDEL', CLOSES, ...months]);
    return;
  }
  const d = await readLocal();
  for (const m of months) delete d.closes[m];
  await writeLocal(d);
}
