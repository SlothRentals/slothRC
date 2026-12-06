import { fleet } from '@/lib/fleet';
import { emailConfigured, sendEmail, siteUrl } from '@/lib/panel/email';
import { DEMO_TOKEN, demoSummary, publicSummary } from '@/lib/panel/registro';
import { uploadsAvailable } from '@/lib/panel/files';
import { findByFormToken, saveReservation } from '@/lib/panel/store';
import type { GuestCheckin } from '@/lib/panel/types';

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
  if ((await ctx.params).token === DEMO_TOKEN) {
    return Response.json(demoSummary(new URL(req.url).searchParams.get('v')), { headers: noStore });
  }
  const r = await load(ctx);
  if (!r) return Response.json({ error: 'not_found' }, { status: 404, headers: noStore });
  return Response.json(publicSummary(r), { headers: noStore });
}

const str = (v: unknown, max = 200) => String(v ?? '').trim().slice(0, max);

export async function POST(req: Request, ctx: Ctx) {
  // The sample form never saves anything.
  if ((await ctx.params).token === DEMO_TOKEN) return Response.json({ ok: true }, { headers: noStore });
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
  await saveReservation(r);

  // Let the owners know (only on the first submission).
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
