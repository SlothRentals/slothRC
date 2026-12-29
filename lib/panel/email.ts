import type { Reservation } from './types';
import { fleet, guestName } from '@/lib/panel/fleet';
import { formatCRC } from '@/lib/utils';
import { rentalDays } from './dates';
import { sheetsConfigured } from './sheets';

// Two ways to send, picked by what is configured:
// 1. Resend (https://resend.com), when RESEND_API_KEY and EMAIL_FROM are set.
// 2. Otherwise the owners' Google account, through the same Apps Script web app
//    that writes the finance spreadsheet (docs/google-sheets.md). It uses
//    GOOGLE_SHEETS_WEBHOOK_URL and GOOGLE_SHEETS_SECRET; nothing else to set up.
// Env for Resend: EMAIL_FROM e.g. "Sloth Rent a Car <reservas@slothrentacar.com>"
// (the domain must be verified in Resend), EMAIL_REPLY_TO (optional),
// EMAIL_BCC (optional, owners get a copy of every guest email). The last two
// also apply when sending with Google.
const resendConfigured = () => Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
export const emailConfigured = () => resendConfigured() || sheetsConfigured();

export interface Attachment {
  filename: string;
  content: string; // base64
}

interface Email {
  to: string;
  subject: string;
  html: string;
  attachments?: Attachment[];
}

async function sendWithGoogle(opts: Email, bcc: string[]) {
  const res = await fetch(process.env.GOOGLE_SHEETS_WEBHOOK_URL!, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      secret: process.env.GOOGLE_SHEETS_SECRET,
      email: { ...opts, bcc: bcc.join(','), replyTo: process.env.EMAIL_REPLY_TO || undefined },
    }),
    redirect: 'follow',
    cache: 'no-store',
  });
  let data: { ok?: boolean; sent?: boolean; error?: string } = {};
  try {
    data = JSON.parse(await res.text());
  } catch {
    throw new Error(`Google respondió algo inesperado al enviar el correo (HTTP ${res.status}).`);
  }
  if (!data.ok) throw new Error(`Google no envió el correo: ${data.error || 'error desconocido'}`);
  // Scripts from before email support answer ok without sending anything.
  if (!data.sent) throw new Error('El correo NO se envió: falta actualizar el script de Google (ver docs/google-sheets.md).');
}

export async function sendEmail(opts: Email) {
  if (!emailConfigured()) throw new Error('El correo no está configurado (falta conectar Google o Resend).');
  const bcc = (process.env.EMAIL_BCC || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (!resendConfigured()) return sendWithGoogle(opts, bcc);
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      from: process.env.EMAIL_FROM,
      to: [opts.to],
      bcc: bcc.length ? bcc : undefined,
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

/* ------------------------------------------------------------------ */
/* Shared look                                                         */
/* ------------------------------------------------------------------ */

const C = {
  forest: '#0f2a1f',
  green: '#1B4332',
  muted: '#52796f',
  sand: '#F5E6C8',
  cream: '#FAFAF7',
  amber: '#D4A017',
  line: '#ECE7DC',
};
const WHATSAPP = '50671896080';
const MAPS = 'https://www.google.com/maps/search/?api=1&query=Plaza+Nuri+Turrialba+Costa+Rica';

export function siteUrl() {
  const raw = process.env.SITE_URL || process.env.VERCEL_PROJECT_PRODUCTION_URL || 'sloth-rc.vercel.app';
  return (raw.startsWith('http') ? raw : `https://${raw}`).replace(/\/$/, '');
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

type Lang = 'es' | 'en';

function fmtDate(iso: string, lang: Lang) {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString(lang === 'es' ? 'es-CR' : 'en-US', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC',
  });
}
function fmtShort(iso: string, lang: Lang) {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString(lang === 'es' ? 'es-CR' : 'en-US', { day: 'numeric', month: 'short', timeZone: 'UTC' });
}
function fmtTime(t: string | undefined, lang: Lang) {
  if (!t || !/^\d{2}:\d{2}$/.test(t)) return '';
  const [h, m] = t.split(':').map(Number);
  const suffix = lang === 'es' ? (h < 12 ? 'a. m.' : 'p. m.') : h < 12 ? 'AM' : 'PM';
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${suffix}`;
}
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const firstName = (full: string) => full.trim().split(/\s+/)[0] || '';

function button(href: string, label: string, bg: string, color = '#ffffff') {
  return `<a href="${href}" style="display:inline-block;background:${bg};color:${color};text-decoration:none;font-weight:bold;font-size:14px;padding:12px 20px;border-radius:999px;margin:4px 6px 4px 0">${label}</a>`;
}

function layout(inner: string, preheader: string, lang: Lang) {
  const logo = `${siteUrl()}/images/LOGOSLOTH.png`;
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><title>Sloth Rent a Car</title></head>
<body style="margin:0;padding:0;background:${C.cream};font-family:'Segoe UI',Helvetica,Arial,sans-serif;color:#1f2a24;-webkit-font-smoothing:antialiased">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${esc(preheader)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.cream};padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:20px;overflow:hidden;box-shadow:0 2px 12px rgba(15,42,31,.08)">
<tr><td align="center" style="background:${C.forest};padding:28px 24px 22px">
<img src="${logo}" alt="Sloth Rent a Car" width="180" style="display:block;width:180px;max-width:60%;height:auto;border:0">
<div style="font-size:12px;letter-spacing:2px;text-transform:uppercase;color:${C.sand};margin-top:10px">Turrialba · Costa Rica</div>
</td></tr>
${inner}
<tr><td style="background:${C.sand};padding:20px 28px;font-size:12px;line-height:1.6;color:${C.green}" align="center">
<strong>Sloth Rent a Car</strong> 🦥🍃<br>
Turrialba, Ruta 10, ${lang === 'es' ? 'frente al colegio IET' : 'in front of IET school'}, Plaza Nuri<br>
WhatsApp <a href="https://wa.me/${WHATSAPP}" style="color:${C.green}">+506 7189 6080</a> · <a href="https://slothrentacar.com" style="color:${C.green}">slothrentacar.com</a>
</td></tr></table>
</td></tr></table></body></html>`;
}

/* ------------------------------------------------------------------ */
/* Booking confirmation                                                */
/* ------------------------------------------------------------------ */

const T = {
  es: {
    hi: (n: string) => (n ? `¡Hola, ${n}!` : '¡Hola!'),
    confirmedTitle: 'Su reserva está confirmada ✅',
    pendingTitle: 'Recibimos su solicitud de reserva',
    confirmedIntro: 'Gracias por elegir Sloth Rent a Car. Ya tenemos todo listo para su viaje; aquí tiene el resumen de su reserva.',
    pendingIntro: 'Gracias por elegir Sloth Rent a Car. Su vehículo está apartado y la reserva queda confirmada al recibir el adelanto del 50%.',
    code: 'Código de reserva',
    pickup: 'Retiro',
    ret: 'Devolución',
    place: 'Lugar de entrega',
    days: (d: number) => `${d} día${d === 1 ? '' : 's'} de alquiler`,
    passengers: (n: number) => `${n} pasajeros`,
    auto: 'Automático',
    payment: 'Resumen de pago',
    rental: 'Alquiler',
    total: 'Total',
    advance: 'Adelanto recibido',
    balance: 'Saldo a pagar al retirar',
    guaranteeCard: 'Depósito de garantía con tarjeta de crédito física a nombre del conductor.',
    guaranteeCash: 'Garantía en efectivo, que se devuelve al entregar el vehículo.',
    bring: 'Qué traer el día del retiro',
    bringList: (card: boolean) => [
      'Licencia de conducir vigente (mínimo 3 años de antigüedad)',
      'Cédula o pasaporte',
      ...(card ? ['Tarjeta de crédito física a nombre del conductor'] : []),
    ],
    included: 'Incluido en su alquiler',
    includedList: ['Seguro contra robo y pérdida total', 'Daños a terceros', 'Tanque lleno (se devuelve lleno)', 'Atención por WhatsApp durante su viaje'],
    help: '¿Necesita cambiar algo o tiene alguna pregunta? Responda a este correo o escríbanos por WhatsApp; con gusto le ayudamos.',
    whatsapp: 'Escribir por WhatsApp',
    map: 'Ver ubicación',
    bye: '¡Pura vida y buen viaje!',
    team: 'El equipo de Sloth Rent a Car',
    subjectConfirmed: 'Reserva confirmada',
    subjectPending: 'Solicitud de reserva recibida',
    formTitle: 'Complete su registro antes del retiro 📝',
    formText: 'Para que la entrega sea rápida, llene sus datos y suba una foto de su cédula o pasaporte y de su licencia. Toma unos 3 minutos desde el celular.',
    formButton: 'Completar mi registro',
  },
  en: {
    hi: (n: string) => (n ? `Hi ${n}!` : 'Hi there!'),
    confirmedTitle: 'Your booking is confirmed ✅',
    pendingTitle: 'We received your booking request',
    confirmedIntro: 'Thank you for choosing Sloth Rent a Car. Everything is ready for your trip; here is your booking summary.',
    pendingIntro: 'Thank you for choosing Sloth Rent a Car. Your vehicle is on hold, and the booking is confirmed once we receive the 50% advance.',
    code: 'Booking code',
    pickup: 'Pickup',
    ret: 'Return',
    place: 'Delivery place',
    days: (d: number) => `${d} rental day${d === 1 ? '' : 's'}`,
    passengers: (n: number) => `${n} passengers`,
    auto: 'Automatic',
    payment: 'Payment summary',
    rental: 'Rental',
    total: 'Total',
    advance: 'Advance received',
    balance: 'Balance due at pickup',
    guaranteeCard: 'Security deposit on a physical credit card in the driver’s name.',
    guaranteeCash: 'Cash security deposit, returned when you drop off the vehicle.',
    bring: 'What to bring on pickup day',
    bringList: (card: boolean) => [
      'Valid driver’s license (held for at least 3 years)',
      'Passport or ID',
      ...(card ? ['Physical credit card in the driver’s name'] : []),
    ],
    included: 'Included in your rental',
    includedList: ['Theft and total loss coverage', 'Third-party damage', 'Full tank (return it full)', 'WhatsApp support during your trip'],
    help: 'Need to change something or have a question? Just reply to this email or message us on WhatsApp; we’re happy to help.',
    whatsapp: 'Message us on WhatsApp',
    map: 'See location',
    bye: 'Pura vida and have a great trip!',
    team: 'The Sloth Rent a Car team',
    subjectConfirmed: 'Booking confirmed',
    subjectPending: 'Booking request received',
    formTitle: 'Complete your registration before pickup 📝',
    formText: 'To make pickup quick, fill in your details and upload a photo of your passport or ID and your driver’s license. It takes about 3 minutes from your phone.',
    formButton: 'Complete my registration',
  },
};

export function bookingCode(id: string) {
  return `SL-${id.replace(/[^a-zA-Z0-9]/g, '').slice(0, 6).toUpperCase()}`;
}

function section(title: string, body: string) {
  return `<tr><td style="padding:0 28px 22px">
<div style="font-size:12px;letter-spacing:1.5px;text-transform:uppercase;color:${C.muted};font-weight:bold;margin:0 0 10px">${title}</div>${body}</td></tr>`;
}

function list(items: string[], mark: string) {
  return items.map((i) => `<div style="font-size:14px;line-height:1.5;padding:3px 0">${mark}&nbsp; ${esc(i)}</div>`).join('');
}

export function reservationEmail(r: Reservation, formLink?: string) {
  const lang: Lang = r.lang === 'en' ? 'en' : 'es';
  const t = T[lang];
  const v = fleet.find((f) => f.slug === r.vehicle);
  const confirmed = r.status === 'confirmada';
  const name = esc(firstName(r.customer || ''));
  const vehicleName = esc(v ? guestName(v) : r.vehicle);
  const days = rentalDays(r.start, r.end);
  const place = esc(r.place || 'Turrialba, Plaza Nuri');
  const balance = Math.max(0, (r.total || 0) - (r.advance || 0));
  const code = bookingCode(r.id);
  const pickupTime = fmtTime(r.pickupTime, lang);
  const returnTime = fmtTime(r.returnTime, lang);

  const dateCell = (label: string, iso: string, time: string, pad: string) => `
<td width="50%" valign="top" style="padding:${pad}">
<div style="background:${C.cream};border:1px solid ${C.line};border-radius:14px;padding:14px 16px">
<div style="font-size:11px;letter-spacing:1.5px;text-transform:uppercase;color:${C.muted};font-weight:bold">${label}</div>
<div style="font-size:15px;font-weight:bold;color:${C.green};margin-top:4px">${cap(fmtDate(iso, lang))}</div>
${time ? `<div style="font-size:14px;color:#1f2a24;margin-top:2px">🕒 ${time}</div>` : ''}
</div></td>`;

  const vehicleCard = `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:1px solid ${C.line};border-radius:16px;overflow:hidden">
${v?.image ? `<tr><td style="background:#f3f1ea" align="center"><img src="${v.image}" alt="${vehicleName}" width="544" style="display:block;width:100%;max-width:544px;height:auto;border:0"></td></tr>` : ''}
<tr><td style="padding:14px 16px">
<div style="font-size:18px;font-weight:bold;color:${C.green}">${vehicleName}${v ? ` <span style="font-weight:normal;color:${C.muted}">${v.year}</span>` : ''}</div>
${v ? `<div style="font-size:13px;color:${C.muted};margin-top:4px">👥 ${t.passengers(v.passengers)} · ⚙️ ${t.auto} · 🚙 ${esc(cap(v.type))} ${esc(v.drive)}</div>` : ''}
</td></tr></table>`;

  const moneyRow = (label: string, value: string, strong = false) =>
    `<tr><td style="padding:7px 0;font-size:14px;color:${strong ? C.green : '#3c4a43'};${strong ? 'font-weight:bold;' : ''}border-top:1px solid ${C.line}">${label}</td>
<td align="right" style="padding:7px 0;font-size:${strong ? 17 : 14}px;font-weight:bold;color:${C.green};border-top:1px solid ${C.line}">${value}</td></tr>`;

  const payment = r.total
    ? section(
        t.payment,
        `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">
${moneyRow(`${t.rental} · ${t.days(days)}`, formatCRC(r.total))}
${r.advance ? moneyRow(t.advance, `− ${formatCRC(r.advance)}`) : ''}
${moneyRow(r.advance ? t.balance : t.total, formatCRC(r.advance ? balance : r.total), true)}
</table>
${r.guarantee ? `<div style="font-size:13px;color:${C.muted};margin-top:10px">🔒 ${r.guarantee === 'efectivo' ? t.guaranteeCash : t.guaranteeCard}</div>` : ''}`,
      )
    : '';

  const inner = `
<tr><td style="padding:30px 28px 8px">
<div style="font-size:26px;font-weight:bold;color:${C.green};line-height:1.25">${t.hi(name)} 🦥</div>
<div style="font-size:18px;font-weight:bold;color:#1f2a24;margin-top:6px">${confirmed ? t.confirmedTitle : t.pendingTitle}</div>
<p style="font-size:15px;line-height:1.6;color:#3c4a43;margin:12px 0 0">${confirmed ? t.confirmedIntro : t.pendingIntro}</p>
</td></tr>
<tr><td style="padding:16px 28px 22px">
<table role="presentation" cellpadding="0" cellspacing="0"><tr>
<td style="background:${confirmed ? C.green : C.amber};color:${confirmed ? '#ffffff' : C.forest};border-radius:999px;padding:7px 14px;font-size:13px;font-weight:bold;white-space:nowrap">${t.code}: ${code}</td>
<td style="padding-left:10px;font-size:13px;color:${C.muted};white-space:nowrap">${t.days(days)}</td>
</tr></table></td></tr>
<tr><td style="padding:0 28px 22px">${vehicleCard}</td></tr>
<tr><td style="padding:0 22px 22px"><table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr>
${dateCell(t.pickup, r.start, pickupTime, '0 6px 0 6px')}
${dateCell(t.ret, r.end, returnTime, '0 6px 0 6px')}
</tr></table>
<div style="font-size:14px;color:#1f2a24;margin:12px 6px 0">📍 <strong>${t.place}:</strong> ${place}</div>
</td></tr>
${formLink ? `<tr><td style="padding:0 28px 24px">
<div style="background:${C.forest};border-radius:16px;padding:20px 20px 18px;color:#ffffff">
<div style="font-size:17px;font-weight:bold">${t.formTitle}</div>
<p style="font-size:14px;line-height:1.55;color:#dfe9e3;margin:8px 0 14px">${t.formText}</p>
${button(formLink, `${t.formButton} →`, C.amber, C.forest)}
</div></td></tr>` : ''}
${payment}
${section(t.bring, list(t.bringList(r.guarantee !== 'efectivo'), '✔️'))}
${section(t.included, list(t.includedList, '🍃'))}
<tr><td style="padding:4px 28px 8px">
<p style="font-size:14px;line-height:1.6;color:#3c4a43;margin:0 0 12px">${t.help}</p>
${button(`https://wa.me/${WHATSAPP}?text=${encodeURIComponent(`${lang === 'es' ? 'Hola, mi reserva es' : 'Hi, my booking is'} ${code}`)}`, `💬 ${t.whatsapp}`, '#25D366')}
${button(MAPS, `📍 ${t.map}`, C.sand, C.green)}
</td></tr>
<tr><td style="padding:16px 28px 30px">
<div style="font-size:15px;color:#1f2a24">${t.bye}</div>
<div style="font-size:15px;font-weight:bold;color:${C.green};margin-top:2px">${t.team} 🦥🍃</div>
</td></tr>`;

  const subject = `${confirmed ? '✅' : '🦥'} ${confirmed ? t.subjectConfirmed : t.subjectPending} · ${v ? guestName(v) : 'Sloth Rent a Car'} · ${fmtShort(r.start, lang)} – ${fmtShort(r.end, lang)} | Sloth Rent a Car`;
  const preheader = `${confirmed ? t.confirmedTitle : t.pendingTitle} · ${code} · ${v ? guestName(v) : ''}`;
  return { subject, html: layout(inner, preheader, lang) };
}

/* ------------------------------------------------------------------ */
/* Quote email (PDF attached)                                          */
/* ------------------------------------------------------------------ */

export function quoteEmail(name: string, summaryEs: string, summaryEn: string) {
  const n = esc(firstName(name || ''));
  const inner = `
<tr><td style="padding:30px 28px 10px">
<div style="font-size:26px;font-weight:bold;color:${C.green}">${n ? `¡Hola, ${n}!` : '¡Hola!'} 🦥</div>
<p style="font-size:15px;line-height:1.6;color:#3c4a43;margin:12px 0 0">Gracias por su interés en Sloth Rent a Car. Adjuntamos su cotización en PDF. ${esc(summaryEs)}</p>
<p style="font-size:15px;line-height:1.6;color:#3c4a43;margin:10px 0 0">Para reservar, responda a este correo o escríbanos por WhatsApp.</p>
</td></tr>
<tr><td style="padding:10px 28px"><div style="border-top:1px solid ${C.line}"></div></td></tr>
<tr><td style="padding:10px 28px 10px">
<div style="font-size:20px;font-weight:bold;color:${C.green}">${n ? `Hi ${n}!` : 'Hi there!'}</div>
<p style="font-size:15px;line-height:1.6;color:#3c4a43;margin:10px 0 0">Thank you for your interest in Sloth Rent a Car. Your quote is attached as a PDF. ${esc(summaryEn)}</p>
<p style="font-size:15px;line-height:1.6;color:#3c4a43;margin:10px 0 0">To book, reply to this email or message us on WhatsApp.</p>
</td></tr>
<tr><td style="padding:8px 28px 30px">
${button(`https://wa.me/${WHATSAPP}`, '💬 WhatsApp', '#25D366')}
<div style="font-size:15px;font-weight:bold;color:${C.green};margin-top:16px">El equipo de Sloth Rent a Car 🦥🍃</div>
</td></tr>`;
  return { subject: 'Su cotización / Your quote · Sloth Rent a Car 🦥', html: layout(inner, 'Cotización de alquiler / Rental quote', 'es') };
}
