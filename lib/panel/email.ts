import type { Reservation } from './types';
import { fleet } from '@/lib/fleet';
import { formatCRC } from '@/lib/utils';

// Emails are sent with Resend (https://resend.com) through its REST API.
// Env: RESEND_API_KEY (required), EMAIL_FROM e.g. "Sloth Rent a Car <reservas@slothrentacar.com>"
// (the domain must be verified in Resend), EMAIL_REPLY_TO (optional).
export const emailConfigured = () => Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);

export interface Attachment {
  filename: string;
  content: string; // base64
}

export async function sendEmail(opts: { to: string; subject: string; html: string; attachments?: Attachment[] }) {
  if (!emailConfigured()) throw new Error('El correo no está configurado (faltan RESEND_API_KEY y EMAIL_FROM).');
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM,
      to: [opts.to],
      reply_to: process.env.EMAIL_REPLY_TO || undefined,
      subject: opts.subject,
      html: opts.html,
      attachments: opts.attachments,
    }),
  });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`No se pudo enviar el correo (${res.status}) ${body.slice(0, 200)}`);
  }
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function fmtDate(iso: string, locale: 'es-CR' | 'en-US') {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString(locale, {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  });
}

function layout(inner: string) {
  return `<!doctype html><html><body style="margin:0;background:#FAFAF7;font-family:Arial,Helvetica,sans-serif;color:#1a1a1a">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#FAFAF7;padding:24px 0"><tr><td align="center">
<table width="600" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden">
<tr><td style="background:#0f2a1f;padding:24px 28px;color:#ffffff">
<div style="font-size:22px;font-weight:bold">🦥 Sloth Rent a Car</div>
<div style="font-size:13px;color:#F5E6C8;margin-top:4px">Turrialba · Costa Rica</div></td></tr>
<tr><td style="padding:28px">${inner}</td></tr>
<tr><td style="background:#F5E6C8;padding:18px 28px;font-size:12px;color:#1B4332">
Turrialba, Ruta 10, frente al colegio IET, Plaza Nuri · WhatsApp +506 7189 6080 · slothrentacar.com
</td></tr></table></td></tr></table></body></html>`;
}

function row(label: string, value: string) {
  return `<tr><td style="padding:6px 0;color:#52796f;font-size:13px;width:45%">${label}</td><td style="padding:6px 0;font-size:14px;font-weight:bold">${value}</td></tr>`;
}

export function reservationEmail(r: Reservation) {
  const v = fleet.find((f) => f.slug === r.vehicle);
  const name = esc(r.customer || '');
  const vehicle = esc(v ? `${v.name} ${v.year}` : r.vehicle);
  const place = esc(r.place || 'Turrialba');
  const balance = Math.max(0, (r.total || 0) - (r.advance || 0));
  const money = (es: boolean) =>
    r.total
      ? row(es ? 'Total' : 'Total', formatCRC(r.total)) +
        row(es ? 'Adelanto recibido' : 'Advance received', formatCRC(r.advance || 0)) +
        row(es ? 'Saldo al retirar' : 'Balance at pickup', formatCRC(balance))
      : '';

  const block = (es: boolean) => `
<h2 style="color:#1B4332;margin:0 0 8px">${es ? `¡Hola ${name}! Su reserva está ${r.status === 'confirmada' ? 'confirmada' : 'registrada'} 🦥🍃` : `Hi ${name}! Your booking is ${r.status === 'confirmada' ? 'confirmed' : 'registered'} 🦥🍃`}</h2>
<p style="font-size:14px;line-height:1.5;margin:0 0 16px">${es ? 'Estos son los detalles de su alquiler:' : 'Here are your rental details:'}</p>
<table width="100%" cellpadding="0" cellspacing="0">
${row(es ? 'Vehículo' : 'Vehicle', vehicle)}
${row(es ? 'Retiro' : 'Pickup', fmtDate(r.start, es ? 'es-CR' : 'en-US'))}
${row(es ? 'Devolución' : 'Return', fmtDate(r.end, es ? 'es-CR' : 'en-US'))}
${row(es ? 'Lugar de entrega' : 'Delivery place', place)}
${money(es)}
</table>
<p style="font-size:13px;line-height:1.5;color:#444;margin:16px 0 0">${
    es
      ? 'Recuerde traer su licencia de conducir vigente y el documento de identidad o pasaporte. El vehículo se entrega con tanque lleno y se devuelve lleno. Si necesita cambiar algo, respóndanos a este correo o escríbanos por WhatsApp.'
      : 'Please bring your valid driver’s license and ID or passport. The vehicle is delivered with a full tank and should be returned full. If you need to change anything, reply to this email or message us on WhatsApp.'
  }</p>`;

  return {
    subject: `Reserva ${r.status === 'confirmada' ? 'confirmada' : 'registrada'} / Booking ${r.status === 'confirmada' ? 'confirmed' : 'received'} – ${v?.name ?? 'Sloth Rent a Car'}`,
    html: layout(`${block(true)}<hr style="border:none;border-top:1px solid #eee;margin:28px 0">${block(false)}`),
  };
}

export function quoteEmail(name: string, summaryEs: string, summaryEn: string) {
  const n = esc(name || '');
  return {
    subject: 'Cotización / Quote – Sloth Rent a Car',
    html: layout(`
<h2 style="color:#1B4332;margin:0 0 8px">¡Hola ${n}! 🦥🍃</h2>
<p style="font-size:14px;line-height:1.5">Adjuntamos su cotización en PDF. ${esc(summaryEs)}</p>
<p style="font-size:14px;line-height:1.5">Para reservar, respóndanos a este correo o escríbanos por WhatsApp.</p>
<hr style="border:none;border-top:1px solid #eee;margin:24px 0">
<p style="font-size:14px;line-height:1.5">Hi ${n}! Your quote is attached as a PDF. ${esc(summaryEn)}</p>
<p style="font-size:14px;line-height:1.5">To book, reply to this email or message us on WhatsApp.</p>`),
  };
}
