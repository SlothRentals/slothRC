import { isRequestAuthorized } from '@/lib/panel/auth';
import { reservationEmail } from '@/lib/panel/email';
import type { Reservation } from '@/lib/panel/types';

export const dynamic = 'force-dynamic';

// Renders the guest confirmation email for a draft reservation (nothing is sent).
export async function POST(req: Request) {
  if (!(await isRequestAuthorized(req))) return Response.json({ error: 'No autorizado' }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as Partial<Reservation> & { sendForm?: boolean };
  const r: Reservation = {
    id: body.id || 'NUEVA',
    vehicle: String(body.vehicle || ''),
    kind: 'reserva',
    status: body.status === 'confirmada' ? 'confirmada' : 'pendiente',
    start: String(body.start || ''),
    end: String(body.end || ''),
    pickupTime: body.pickupTime,
    returnTime: body.returnTime,
    lang: body.lang === 'en' ? 'en' : 'es',
    customer: String(body.customer || ''),
    phone: '',
    email: String(body.email || ''),
    place: String(body.place || ''),
    total: Math.max(0, Number(body.total) || 0),
    advance: Math.max(0, Number(body.advance) || 0),
    guarantee: body.guarantee === 'tarjeta' || body.guarantee === 'efectivo' ? body.guarantee : '',
    notes: '',
    createdAt: '',
    updatedAt: '',
  };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(r.start) || !/^\d{4}-\d{2}-\d{2}$/.test(r.end)) {
    return Response.json({ error: 'Fechas inválidas' }, { status: 400 });
  }
  const withForm = Boolean(body.sendForm) && r.status === 'confirmada' && !body.checkin;
  const { subject, html } = reservationEmail(r, withForm ? '#registro' : undefined);
  return Response.json({ subject, html }, { headers: { 'Cache-Control': 'no-store' } });
}
