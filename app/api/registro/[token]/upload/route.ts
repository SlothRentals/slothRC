import { DEMO_TOKEN } from '@/lib/panel/registro';
import { ALLOWED_TYPES, DOC_KINDS, MAX_BYTES, deleteDocs, saveDoc, uploadsAvailable, type DocKind } from '@/lib/panel/files';
import { findByFormToken, getReservation, saveReservation } from '@/lib/panel/store';

export const dynamic = 'force-dynamic';
const noStore = { 'Cache-Control': 'no-store' };

// Guest uploads one document at a time (the page shrinks photos first).
export async function POST(req: Request, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  if (token === DEMO_TOKEN) return Response.json({ ok: true }, { headers: noStore });
  const found = await findByFormToken(token);
  if (!found || found.status === 'cancelada') return Response.json({ error: 'not_found' }, { status: 404, headers: noStore });
  if (!uploadsAvailable()) return Response.json({ error: 'uploads_unavailable' }, { status: 503, headers: noStore });

  const kind = new URL(req.url).searchParams.get('kind') as DocKind;
  if (!DOC_KINDS.includes(kind)) return Response.json({ error: 'bad_kind' }, { status: 400, headers: noStore });

  const form = await req.formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File)) return Response.json({ error: 'no_file' }, { status: 400, headers: noStore });
  if (!ALLOWED_TYPES[file.type]) return Response.json({ error: 'bad_type' }, { status: 400, headers: noStore });
  if (file.size > MAX_BYTES) return Response.json({ error: 'too_big' }, { status: 413, headers: noStore });

  const pathname = await saveDoc(found.id, kind, await file.arrayBuffer(), file.type);
  // Re-read right before writing so parallel uploads don't overwrite each other.
  const r = (await getReservation(found.id)) ?? found;
  const old = r.guestFiles?.[kind];
  r.guestFiles = { ...(r.guestFiles ?? {}), [kind]: pathname };
  r.updatedAt = new Date().toISOString();
  await saveReservation(r);
  if (old && old !== pathname) await deleteDocs([old]).catch(() => {});
  return Response.json({ ok: true }, { headers: noStore });
}
