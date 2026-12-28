import { promises as fs } from 'fs';
import path from 'path';
import { redis, storageMode } from './store';
import type { Notice } from './types';

// Same storage as the reservations: Upstash Redis in production, a local JSON
// file in development. The push keys are created once and kept here, so there
// is nothing to configure in Vercel.
const NOTICES = 'sloth:panel:notices';
const DEVICES = 'sloth:panel:push:devices';
const KEYS = 'sloth:panel:push:keys';
const KEEP = 100;
const LOCAL_FILE = path.join(process.cwd(), '.data', 'notices.json');

export interface PushKeys { publicKey: string; privateKey: string }
export interface Device {
  endpoint: string;
  keys: { p256dh: string; auth: string };
  access: string; // fingerprint of the panel password it signed in with
  addedAt: string;
}

interface LocalData { notices: Notice[]; devices: Record<string, Device>; keys?: PushKeys }

async function readLocal(): Promise<LocalData> {
  if (process.env.VERCEL) throw new Error('Falta configurar la base de datos (Upstash Redis) para el panel.');
  try {
    return JSON.parse(await fs.readFile(LOCAL_FILE, 'utf8'));
  } catch {
    return { notices: [], devices: {} };
  }
}
// One change at a time: several notices can be saved at once and the file is rewritten whole.
const queue = globalThis as { slothNotices?: Promise<unknown> };
function changeLocal<T>(change: (d: LocalData) => T): Promise<T> {
  const run = (queue.slothNotices ?? Promise.resolve()).catch(() => {}).then(async () => {
    const d = await readLocal();
    const result = change(d);
    await fs.mkdir(path.dirname(LOCAL_FILE), { recursive: true });
    await fs.writeFile(`${LOCAL_FILE}.tmp`, JSON.stringify(d, null, 2));
    await fs.rename(`${LOCAL_FILE}.tmp`, LOCAL_FILE);
    return result;
  });
  queue.slothNotices = run;
  return run;
}

/** Newest first. */
export async function listNotices(): Promise<Notice[]> {
  if (storageMode === 'redis') return ((await redis(['LRANGE', NOTICES, 0, KEEP - 1])) as string[]).map((s) => JSON.parse(s));
  return (await readLocal()).notices;
}

export async function addNotice(n: Notice): Promise<void> {
  if (storageMode === 'redis') {
    await redis(['LPUSH', NOTICES, JSON.stringify(n)]);
    await redis(['LTRIM', NOTICES, 0, KEEP - 1]);
    return;
  }
  await changeLocal((d) => {
    d.notices = [n, ...d.notices].slice(0, KEEP);
  });
}

export async function listDevices(): Promise<Device[]> {
  if (storageMode === 'redis') return ((await redis(['HVALS', DEVICES])) as string[]).map((s) => JSON.parse(s));
  return Object.values((await readLocal()).devices);
}

export async function saveDevice(device: Device): Promise<void> {
  if (storageMode === 'redis') {
    await redis(['HSET', DEVICES, device.endpoint, JSON.stringify(device)]);
    return;
  }
  await changeLocal((d) => {
    d.devices[device.endpoint] = device;
  });
}

export async function deleteDevice(endpoint: string): Promise<void> {
  if (storageMode === 'redis') {
    await redis(['HDEL', DEVICES, endpoint]);
    return;
  }
  await changeLocal((d) => {
    delete d.devices[endpoint];
  });
}

/** The site's push keys; `create` runs only the first time. */
export async function pushKeys(create: () => PushKeys): Promise<PushKeys> {
  if (storageMode === 'redis') {
    const saved = (await redis(['GET', KEYS])) as string | null;
    if (saved) return JSON.parse(saved);
    // NX: if two requests arrive at once, both end up using the first pair.
    await redis(['SET', KEYS, JSON.stringify(create()), 'NX']);
    return JSON.parse((await redis(['GET', KEYS])) as string);
  }
  return changeLocal((d) => (d.keys ??= create()));
}
