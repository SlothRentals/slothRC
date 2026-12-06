import { promises as fs } from 'fs';
import path from 'path';
import { del, get, put } from '@vercel/blob';

// Guest documents (ID, license, payment receipt) live in a PRIVATE Vercel Blob
// store: nothing has a public URL, and the panel streams them only to signed-in
// owners. Connect a private Blob store to the project (adds BLOB_STORE_ID / OIDC
// or BLOB_READ_WRITE_TOKEN). Local dev falls back to .data/uploads.
const LOCAL_DIR = path.join(process.cwd(), '.data', 'uploads');

export const blobConfigured = () => Boolean(process.env.BLOB_STORE_ID || process.env.BLOB_READ_WRITE_TOKEN);
export const uploadsAvailable = () => blobConfigured() || !process.env.VERCEL;

export type DocKind = 'doc' | 'license' | 'receipt';
export const DOC_KINDS: DocKind[] = ['doc', 'license', 'receipt'];
export const ALLOWED_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'application/pdf': 'pdf',
};
export const MAX_BYTES = 4 * 1024 * 1024;

export async function saveDoc(reservationId: string, kind: DocKind, data: ArrayBuffer, contentType: string): Promise<string> {
  const ext = ALLOWED_TYPES[contentType];
  if (!ext) throw new Error('Tipo de archivo no permitido');
  const pathname = `registros/${reservationId}/${kind}-${Date.now()}.${ext}`;
  if (blobConfigured()) {
    const blob = await put(pathname, Buffer.from(data), { access: 'private', contentType, addRandomSuffix: true });
    return blob.pathname;
  }
  if (process.env.VERCEL) throw new Error('Falta conectar el almacenamiento privado (Vercel Blob).');
  const file = path.join(LOCAL_DIR, pathname);
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, Buffer.from(data));
  return pathname;
}

export async function readDoc(pathname: string): Promise<{ body: ReadableStream | Buffer; contentType: string } | null> {
  if (!pathname.startsWith('registros/') || pathname.includes('..')) return null;
  if (blobConfigured()) {
    const result = await get(pathname, { access: 'private' });
    if (!result || result.statusCode !== 200 || !result.stream) return null;
    return { body: result.stream, contentType: result.blob.contentType };
  }
  try {
    const body = await fs.readFile(path.join(LOCAL_DIR, pathname));
    const ext = pathname.split('.').pop() || '';
    const contentType = Object.entries(ALLOWED_TYPES).find(([, e]) => e === ext)?.[0] || 'application/octet-stream';
    return { body, contentType };
  } catch {
    return null;
  }
}

export async function deleteDocs(pathnames: string[]) {
  const list = pathnames.filter((p) => p && p.startsWith('registros/'));
  if (!list.length) return;
  if (blobConfigured()) {
    await del(list);
    return;
  }
  await Promise.all(list.map((p) => fs.rm(path.join(LOCAL_DIR, p), { force: true })));
}
