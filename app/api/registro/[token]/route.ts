import { fleet, unitsOf } from '@/lib/panel/fleet';
import { emailConfigured, sendEmail, siteUrl } from '@/lib/panel/email';
import { randomUUID } from 'crypto';
import { DEMO_TOKEN, GENERAL_TOKEN, clashes, demoSummary, formUrl, generalSummary, newFormToken, publicSummary } from '@/lib/panel/registro';
import { addDays, rentalDays, todayCR } from '@/lib/panel/dates';
import { uploadsAvailable } from '@/lib/panel/files';
import { formNotice, formStartedNotice, notify } from '@/lib/panel/notify';
import { findByFormToken, listReservations, saveReservation } from '@/lib/panel/store';
import type { GuestCheckin, Reservation } from '@/lib/panel/types';

export const dynamic = 'force-dynamic';
const noStore = { 'Cache-Control': 'no-store' };
const DATE = /^\d{4}-\d{2}-\d{2}$/;

type Ctx = { params: Promise<{ token: string }> };

async function load(ctx: Ctx) {
  const { token } = await ctx.params;
  const r = await findByFormToken(token);
  if (!r || r.status === 'cancelada') return null;
  return r;
}

export async function GET(req: Request, ctx: Ctx) {
  const { token } = await ctx.params;
  const q = new URL(req.url).searchParams;
  if (token === DEMO_TOKEN) return Response.json(demoSummary(q.get('v')), { headers: noStore });
  if (token === GENERAL_TOKEN) {
    const all = await listReservations().catch(() => null);
    return Response.json(generalSummary(all, q.get('from'), q.get('to')), { headers: noStore });
  }
  const r = await load(ctx);
  if (!r) return Response.json({ error: 'not_found' }, { status: 404, headers: noStore });
  return Response.json(publicSummary(r), { headers: noStore });
}

const str = (v: unknown, max = 200) => String(v ?? '').trim().slice(0, max);

export async function POST(req: Request, ctx: Ctx) {
  const { token } = await ctx.params;
  // The sample form never saves anything.
  if (token === DEMO_TOKEN) return Response.json({ ok: true }, { headers: noStore });
  if (token === GENERAL_TOKEN) return startWebRequest(req);
  const r = await load(ctx);
  if (!r) return Response.json({ error: 'not_found' }, { status: 404, headers: noStore });
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const lang = b.lang === 'en' ? 'en' : 'es';
  const c: GuestCheckin = {
    fullName: str(b.fullName),
    docType: b.docType === 'pasaporte' || b.docType === 'dimex' ? b.docType : 'cedula',
    docNumber: str(b.docNumber, 60),
    nationality: str(b.nationality, 80),
    birthDate: str(b.birthDate, 10),
    phone: str(b.phone, 50),
    email: str(b.email),
    address: str(b.address, 300),
    licenseNumber: str(b.licenseNumber, 60),
    licenseCountry: str(b.licenseCountry, 80),
    licenseExpiry: str(b.licenseExpiry, 10),
    flight: str(b.flight, 60),
    comments: str(b.comments, 1000),
    signature: str(b.signature),
    acceptedAt: new Date().toISOString(),
    submittedAt: new Date().toISOString(),
    lang,
  };
  const missing =
    !c.fullName || !c.docNumber || !c.nationality || !DATE.test(c.birthDate) || !c.phone ||
    !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(c.email) || !c.licenseNumber || !DATE.test(c.licenseExpiry) ||
    !c.signature || b.accept !== true;
  if (missing) return Response.json({ error: 'missing_fields' }, { status: 400, headers: noStore });
  if (uploadsAvailable() && (!r.guestFiles?.doc || !r.guestFiles?.license)) {
    return Response.json({ error: 'missing_files' }, { status: 400, headers: noStore });
  }

  const first = !r.checkin;
  r.checkin = c;
  r.updatedAt = new Date().toISOString();
  if (!r.email) r.email = c.email;
  if (!r.phone) r.phone = c.phone;
  if (!r.customer) r.customer = c.fullName;
  await saveReservation(r);

  notify(formNotice(r, first));
  // Email the owners too (only on the first submission).
  const owners = (process.env.EMAIL_BCC || process.env.EMAIL_REPLY_TO || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (first && emailConfigured() && owners.length) {
    const v = fleet.find((f) => f.slug === r.vehicle);
    await Promise.all(
      owners.map((to) =>
        sendEmail({
          to,
          subject: `📝 Registro recibido: ${c.fullName} · ${v?.name ?? r.vehicle} · ${r.start}`,
          html: `<p style="font-family:Arial,sans-serif;font-size:15px">${c.fullName.replace(/</g, '&lt;')} completó su registro para el <b>${v?.name ?? r.vehicle}</b> (${r.start} → ${r.end}).</p><p style="font-family:Arial,sans-serif"><a href="${siteUrl()}/panel">Abrir el panel</a> para ver sus datos y documentos.</p>`,
        }).catch(() => {}),
      ),
    );
  }
  return Response.json({ ok: true }, { headers: noStore });
}

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

/** General link: the guest picked a vehicle and dates. Creates a pending booking and returns its private form token. */
async function startWebRequest(req: Request) {
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  if (str(b.website)) return Response.json({ error: 'bad_request' }, { status: 400, headers: noStore }); // honeypot
  const vehicle = str(b.vehicle, 80);
  const start = str(b.start, 10);
  const end = str(b.end, 10);
  const today = todayCR();
  if (!fleet.some((v) => v.slug === vehicle && !v.twinOf) || !DATE.test(start) || !DATE.test(end) || start < today || end <= start || start > addDays(today, 400) || end > addDays(start, 90)) {
    return Response.json({ error: 'bad_dates' }, { status: 400, headers: noStore });
  }
  const all = await listReservations();
  // Same model with more than one unit (e.g. two Vitaras): take the first free one.
  const unit = unitsOf(vehicle).find((u) => !clashes(all, u, start, end));
  if (!unit) return Response.json({ error: 'not_available' }, { status: 409, headers: noStore });
  const pickupTime = TIME.test(str(b.pickupTime, 5)) ? str(b.pickupTime, 5) : '';
  const returnTime = TIME.test(str(b.returnTime, 5)) ? str(b.returnTime, 5) : '';
  const now = new Date().toISOString();
  const token = newFormToken();
  const r: Reservation = {
    id: randomUUID(),
    vehicle: unit,
    kind: 'reserva',
    status: 'pendiente',
    start,
    end,
    pickupTime,
    returnTime,
    lang: b.lang === 'en' ? 'en' : 'es',
    customer: '',
    phone: '',
    email: '',
    place: str(b.place, 200) || 'Turrialba, Plaza Nuri',
    total: (fleet.find((v) => v.slug === vehicle)?.pricePerDayCRC ?? 0) * rentalDays(start, end),
    advance: 0,
    guarantee: '',
    notes: 'Solicitud del formulario web: el cliente eligió el carro y las fechas. Confirmar disponibilidad y adelanto.',
    createdAt: now,
    updatedAt: now,
    formToken: token,
    formSentAt: now,
    source: 'web',
  };
  await saveReservation(r);
  notify(formStartedNotice(r));
  return Response.json({ ok: true, token, url: formUrl(token) }, { headers: noStore });
}
