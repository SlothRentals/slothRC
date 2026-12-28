import { after } from 'next/server';
import { isRequestAuthorized } from '@/lib/panel/auth';
import { deleteReservation, getReservation, listReservations, saveReservation } from '@/lib/panel/store';
import { syncSheets } from '@/lib/panel/ledger';
import { notify, reservationNotice } from '@/lib/panel/notify';
import { cleanupOldDocs, formUrl, newFormToken } from '@/lib/panel/registro';
import { deleteDocs } from '@/lib/panel/files';
import type { Reservation } from '@/lib/panel/types';
import { fleet } from '@/lib/panel/fleet';
import { emailConfigured, reservationEmail, sendEmail } from '@/lib/panel/email';

export const dynamic = 'force-dynamic';
// Google Sheets is updated after answering and can take a while.
export const maxDuration = 60;

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const noStore = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };

function unauthorized() {
  return Response.json({ error: 'No autorizado' }, { status: 401, headers: noStore });
}

function fail(e: unknown) {
  return Response.json(
    { error: e instanceof Error ? e.message : 'Error' },
    { status: 500, headers: noStore },
  );
}

export async function GET(req: Request) {
  if (!(await isRequestAuthorized(req))) return unauthorized();
  try {
    const all = await cleanupOldDocs(await listReservations());
    return Response.json({ reservations: all }, { headers: noStore });
  } catch (e) {
    return fail(e);
  }
}

export async function POST(req: Request) {
  if (!(await isRequestAuthorized(req))) return unauthorized();
  let body: Partial<Reservation> & { sendEmail?: boolean; sendForm?: boolean };
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: 'JSON inválido' }, { status: 400, headers: noStore });
  }
  if (!body.vehicle || !fleet.some((v) => v.slug === body.vehicle)) {
    return Response.json({ error: 'Vehículo inválido' }, { status: 400, headers: noStore });
  }
  if (!body.start || !body.end || !DATE.test(body.start) || !DATE.test(body.end) || body.end < body.start) {
    return Response.json({ error: 'Fechas inválidas' }, { status: 400, headers: noStore });
  }
  const now = new Date().toISOString();
  const prev = body.id ? await getReservation(body.id).catch(() => null) : null;
  const r: Reservation = {
    id: body.id || crypto.randomUUID(),
    vehicle: body.vehicle,
    kind: body.kind === 'bloqueo' ? 'bloqueo' : 'reserva',
    status: body.status === 'confirmada' || body.status === 'cancelada' ? body.status : 'pendiente',
    start: body.start,
    end: body.end,
    pickupTime: TIME.test(String(body.pickupTime ?? '')) ? body.pickupTime : '',
    returnTime: TIME.test(String(body.returnTime ?? '')) ? body.returnTime : '',
    lang: body.lang === 'en' ? 'en' : 'es',
    customer: String(body.customer ?? '').slice(0, 200),
    phone: String(body.phone ?? '').slice(0, 50),
    email: String(body.email ?? '').trim().slice(0, 200),
    place: String(body.place ?? '').slice(0, 200),
    total: Math.max(0, Number(body.total) || 0),
    advance: Math.max(0, Number(body.advance) || 0),
    guarantee: body.guarantee === 'tarjeta' || body.guarantee === 'efectivo' ? body.guarantee : '',
    notes: String(body.notes ?? '').slice(0, 2000),
    createdAt: body.createdAt || now,
    updatedAt: now,
    // server-owned: never taken from the client
    formToken: prev?.formToken,
    formSentAt: prev?.formSentAt,
    checkin: prev?.checkin,
    guestFiles: prev?.guestFiles,
  };
  const wantsForm = Boolean(body.sendForm) && r.kind === 'reserva' && r.status !== 'cancelada';
  if (wantsForm && !r.formToken) r.formToken = newFormToken();
  try {
    await saveReservation(r);
  } catch (e) {
    return fail(e);
  }
  notify(reservationNotice(prev, r));
  // The rental income lives in the finances: refresh their Google Sheet too.
  if (r.kind === 'reserva' || prev) after(() => syncSheets());
  // Optional confirmation email to the guest (never blocks saving)
  let emailStatus: 'sent' | 'skipped' | string = 'skipped';
  if (body.sendEmail && r.kind === 'reserva' && r.status !== 'cancelada' && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(r.email)) {
    try {
      const link = wantsForm && r.formToken && !r.checkin ? formUrl(r.formToken) : undefined;
      const { subject, html } = reservationEmail(r, link);
      await sendEmail({ to: r.email, subject, html });
      emailStatus = 'sent';
      if (link) {
        r.formSentAt = new Date().toISOString();
        await saveReservation(r).catch(() => {});
      }
    } catch (e) {
      emailStatus = e instanceof Error ? e.message : 'Error al enviar el correo';
    }
  }
  return Response.json({ reservation: r, emailStatus, emailConfigured: emailConfigured(), formUrl: r.formToken ? formUrl(r.formToken) : null }, { headers: noStore });
}

export async function DELETE(req: Request) {
  if (!(await isRequestAuthorized(req))) return unauthorized();
  const id = new URL(req.url).searchParams.get('id');
  if (!id) return Response.json({ error: 'Falta id' }, { status: 400, headers: noStore });
  try {
    const prev = await getReservation(id);
    if (prev?.guestFiles) await deleteDocs(Object.values(prev.guestFiles).filter(Boolean) as string[]).catch(() => {});
    await deleteReservation(id);
    notify(reservationNotice(prev, null));
    after(() => syncSheets());
    return Response.json({ ok: true }, { headers: noStore });
  } catch (e) {
    return fail(e);
  }
}
