'use client';

import { useEffect, useMemo, useState } from 'react';

type Lang = 'es' | 'en';
type Kind = 'doc' | 'license' | 'receipt';

interface Summary {
  customer: string;
  email: string;
  phone: string;
  lang: Lang;
  vehicle: { name: string; year: number; image: string; passengers: number };
  start: string;
  end: string;
  pickupTime: string;
  returnTime: string;
  place: string;
  status: string;
  submitted: boolean;
  checkin: Record<string, string> | null;
  files: Record<Kind, boolean>;
  uploads: boolean;
  general?: boolean;
  today?: string;
  fleet?: { slug: string; name: string; year: number; image: string; passengers: number; available: boolean }[];
}

const T = {
  es: {
    hello: (n: string) => (n ? `¡Hola, ${n}!` : '¡Hola!'),
    welcome: 'Su aventura en Costa Rica está por empezar. Complete su registro en línea y el día del retiro solo firma y se va.',
    tagline: '¡El camino te espera!',
    welcomeGeneral: 'Elija su vehículo y sus fechas, complete su registro y le confirmamos la reserva por WhatsApp.',
    pickTitle: 'Elija su vehículo',
    pickDates: 'Sus fechas',
    pickPlace: 'Lugar de entrega (opcional)',
    pickPlacePh: 'Ej.: Turrialba, aeropuerto SJO, su hotel…',
    pickCar: 'Su vehículo',
    pickNeedDates: 'Elija primero las fechas para ver qué vehículos están libres.',
    pickMissing: 'Elija las fechas (la devolución después del retiro) y un vehículo.',
    notAvailable: 'Ese vehículo ya no está libre en esas fechas. Elija otro u otras fechas.',
    unavailable: 'No disponible',
    pickPerDay: 'por día',
    pendingTitle: '¡Solicitud recibida!',
    pendingText: (n: string) => `Gracias${n ? `, ${n}` : ''}. Revisamos la disponibilidad y le escribimos por WhatsApp para confirmar su reserva. ¡Pura vida!`,
    youNeed: 'Tenga a mano',
    needDoc: 'Su cédula o pasaporte',
    needLicense: 'Su licencia de conducir',
    needTime: 'Unos 3 minutos',
    start: 'Comenzar registro',
    continue: 'Continuar',
    back: 'Atrás',
    stepOf: (a: number, b: number) => `Paso ${a} de ${b}`,
    yourBooking: 'Su reserva',
    pickup: 'Retiro',
    time: 'Hora',
    ret: 'Devolución',
    place: 'Entrega',
    days: (d: number) => `${d} ${d === 1 ? 'día' : 'días'}`,
    pax: (n: number) => `${n} pasajeros`,
    auto: 'Automático',
    s1: 'Sus datos',
    s1sub: 'Tal como aparecen en su documento de identidad.',
    s2: 'Licencia de conducir',
    s2sub: 'Debe estar vigente durante todo el alquiler.',
    s3: 'Documentos',
    s3sub: 'Tome una foto clara desde su celular. Se ven solo dentro de nuestro sistema.',
    s4: 'Revise y firme',
    s4sub: 'Confirme que todo esté correcto.',
    fullName: 'Nombre completo',
    docType: 'Documento',
    cedula: 'Cédula',
    pasaporte: 'Pasaporte',
    dimex: 'DIMEX',
    docNumber: 'Número de documento',
    nationality: 'Nacionalidad',
    birthDate: 'Fecha de nacimiento',
    phone: 'Teléfono / WhatsApp',
    email: 'Correo electrónico',
    address: 'Hotel o dirección en Costa Rica',
    addressPh: 'Ej. Hotel Casa Turire, Turrialba',
    licenseNumber: 'Número de licencia',
    licenseCountry: 'País de emisión',
    licenseExpiry: 'Fecha de vencimiento',
    flight: 'Número de vuelo',
    flightPh: 'Ej. AA 1234 (opcional)',
    comments: 'Comentarios o solicitudes',
    commentsPh: 'Silla para niños, hora de llegada… (opcional)',
    docPhoto: 'Cédula o pasaporte',
    docHint: 'Frente, que se lean los datos',
    licensePhoto: 'Licencia de conducir',
    licenseHint: 'Frente de la licencia',
    receiptPhoto: 'Comprobante de pago',
    receiptHint: 'Transferencia o SINPE del adelanto',
    required: 'Obligatorio',
    optional: 'Opcional',
    take: 'Tomar foto o subir archivo',
    change: 'Cambiar',
    uploading: 'Subiendo…',
    uploaded: 'Recibido',
    privacy: 'Sus documentos se guardan en privado, solo los ve el equipo de Sloth Rent a Car y se eliminan 30 días después de la devolución.',
    reviewPersonal: 'Datos personales',
    reviewLicense: 'Licencia',
    reviewDocs: 'Documentos',
    edit: 'Editar',
    accept:
      'Confirmo que mis datos son correctos y acepto los requisitos de alquiler: edad mínima de 25 años, licencia con al menos 3 años de antigüedad, depósito de garantía y devolución con el tanque lleno.',
    signature: 'Firma',
    signaturePh: 'Escriba su nombre completo',
    submit: 'Enviar registro',
    sending: 'Enviando…',
    under25: 'La edad mínima para alquilar es de 25 años.',
    licenseExpired: 'La licencia debe estar vigente hasta la devolución.',
    missing: 'Complete los campos marcados para continuar.',
    missingFiles: 'Suba la foto de su documento y de su licencia para continuar.',
    error: 'Algo salió mal. Intente de nuevo o escríbanos por WhatsApp.',
    doneTitle: '¡Todo listo!',
    doneText: (n: string) => `Gracias${n ? `, ${n}` : ''}. Recibimos su registro y su vehículo lo estará esperando. ¡Pura vida!`,
    doneNext: 'El día del retiro',
    doneNext1: 'Traiga su licencia y su documento originales',
    doneNext2: 'Revisamos el vehículo juntos y firma el contrato',
    doneNext3: '¡Y a disfrutar Costa Rica!',
    editData: 'Editar mis datos',
    whatsapp: 'Escribir por WhatsApp',
    notFound: 'Este enlace no es válido o la reserva ya no está activa. Escríbanos por WhatsApp y con gusto le ayudamos.',
    loading: 'Cargando su reserva…',
    tooBig: 'El archivo es muy grande (máx. 4 MB).',
    badType: 'Use una foto (JPG, PNG) o un PDF.',
  },
  en: {
    hello: (n: string) => (n ? `Hi ${n}!` : 'Hi there!'),
    welcome: 'Your Costa Rica adventure is about to begin. Complete your registration online and on pickup day you just sign and go.',
    tagline: 'The road awaits you!',
    welcomeGeneral: 'Choose your vehicle and dates, complete your registration and we will confirm your booking on WhatsApp.',
    pickTitle: 'Choose your vehicle',
    pickDates: 'Your dates',
    pickPlace: 'Delivery place (optional)',
    pickPlacePh: 'E.g. Turrialba, SJO airport, your hotel…',
    pickCar: 'Your vehicle',
    pickNeedDates: 'Choose your dates first to see which vehicles are free.',
    pickMissing: 'Choose your dates (return after pickup) and a vehicle.',
    notAvailable: 'That vehicle is no longer free on those dates. Please choose another one or other dates.',
    unavailable: 'Not available',
    pickPerDay: 'per day',
    pendingTitle: 'Request received!',
    pendingText: (n: string) => `Thank you${n ? `, ${n}` : ''}. We will check availability and message you on WhatsApp to confirm your booking. Pura vida!`,
    youNeed: 'Have ready',
    needDoc: 'Your passport or ID',
    needLicense: 'Your driver’s license',
    needTime: 'About 3 minutes',
    start: 'Start registration',
    continue: 'Continue',
    back: 'Back',
    stepOf: (a: number, b: number) => `Step ${a} of ${b}`,
    yourBooking: 'Your booking',
    pickup: 'Pickup',
    time: 'Time',
    ret: 'Return',
    place: 'Delivery',
    days: (d: number) => `${d} ${d === 1 ? 'day' : 'days'}`,
    pax: (n: number) => `${n} passengers`,
    auto: 'Automatic',
    s1: 'Your details',
    s1sub: 'Exactly as they appear on your ID.',
    s2: 'Driver’s license',
    s2sub: 'It must be valid for the whole rental.',
    s3: 'Documents',
    s3sub: 'Take a clear photo with your phone. Only our team can see them.',
    s4: 'Review and sign',
    s4sub: 'Make sure everything is correct.',
    fullName: 'Full name',
    docType: 'Document',
    cedula: 'National ID',
    pasaporte: 'Passport',
    dimex: 'DIMEX',
    docNumber: 'Document number',
    nationality: 'Nationality',
    birthDate: 'Date of birth',
    phone: 'Phone / WhatsApp',
    email: 'Email',
    address: 'Hotel or address in Costa Rica',
    addressPh: 'e.g. Hotel Casa Turire, Turrialba',
    licenseNumber: 'License number',
    licenseCountry: 'Issuing country',
    licenseExpiry: 'Expiry date',
    flight: 'Flight number',
    flightPh: 'e.g. AA 1234 (optional)',
    comments: 'Comments or requests',
    commentsPh: 'Child seat, arrival time… (optional)',
    docPhoto: 'Passport or ID',
    docHint: 'Front side, details readable',
    licensePhoto: 'Driver’s license',
    licenseHint: 'Front of your license',
    receiptPhoto: 'Payment receipt',
    receiptHint: 'Bank transfer or SINPE for the advance',
    required: 'Required',
    optional: 'Optional',
    take: 'Take a photo or upload',
    change: 'Change',
    uploading: 'Uploading…',
    uploaded: 'Received',
    privacy: 'Your documents are stored privately, only the Sloth Rent a Car team can see them, and they are deleted 30 days after return.',
    reviewPersonal: 'Personal details',
    reviewLicense: 'License',
    reviewDocs: 'Documents',
    edit: 'Edit',
    accept:
      'I confirm my details are correct and accept the rental requirements: minimum age 25, license held for at least 3 years, security deposit, and returning the vehicle with a full tank.',
    signature: 'Signature',
    signaturePh: 'Type your full name',
    submit: 'Submit registration',
    sending: 'Sending…',
    under25: 'The minimum age to rent is 25.',
    licenseExpired: 'Your license must be valid until the return date.',
    missing: 'Please complete the highlighted fields to continue.',
    missingFiles: 'Please upload a photo of your ID and your license to continue.',
    error: 'Something went wrong. Please try again or message us on WhatsApp.',
    doneTitle: 'You’re all set!',
    doneText: (n: string) => `Thank you${n ? `, ${n}` : ''}. We received your registration and your vehicle will be waiting for you. Pura vida!`,
    doneNext: 'On pickup day',
    doneNext1: 'Bring your original license and ID',
    doneNext2: 'We check the vehicle together and you sign the contract',
    doneNext3: 'Enjoy Costa Rica!',
    editData: 'Edit my details',
    whatsapp: 'Message us on WhatsApp',
    notFound: 'This link is not valid or the booking is no longer active. Message us on WhatsApp and we’ll be happy to help.',
    loading: 'Loading your booking…',
    tooBig: 'The file is too large (max 4 MB).',
    badType: 'Please use a photo (JPG, PNG) or a PDF.',
  },
};
type Strings = (typeof T)['es'];

const WHATSAPP = 'https://wa.me/50671896080';
const GENERAL = 'nuevo';

function fmtDate(iso: string, lang: Lang) {
  if (!iso) return '';
  const s = new Date(`${iso}T12:00:00Z`).toLocaleDateString(lang === 'es' ? 'es-CR' : 'en-US', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  return s.charAt(0).toUpperCase() + s.slice(1);
}
function fmtTime(t: string, lang: Lang) {
  if (!/^\d{2}:\d{2}$/.test(t)) return '';
  const [h, m] = t.split(':').map(Number);
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? (lang === 'es' ? 'a. m.' : 'AM') : lang === 'es' ? 'p. m.' : 'PM'}`;
}
function ageAt(birth: string, on: string) {
  const [by, bm, bd] = birth.split('-').map(Number);
  const [y, m, d] = on.split('-').map(Number);
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}
function nights(a: string, b: string) {
  return Math.max(1, Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86_400_000));
}
const isDate = (s?: string) => /^\d{4}-\d{2}-\d{2}$/.test(s || '');
const isEmail = (s?: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s || '');

/** Shrinks photos so they upload fast from a phone (PDFs pass through). */
async function prepareFile(file: File): Promise<File> {
  if (!file.type.startsWith('image/') || file.size < 600_000) return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, 1800 / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/jpeg', 0.82));
    return blob ? new File([blob], 'foto.jpg', { type: 'image/jpeg' }) : file;
  } catch {
    return file;
  }
}

/* ------------------------------------------------------------------ */
/* Small UI pieces                                                     */
/* ------------------------------------------------------------------ */


/* Line icons drawn for the form (no emojis). */
const ICONS: Record<string, React.ReactNode> = {
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7" /></>,
  users: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c0-3.8 2.9-6 6.5-6s6.5 2.2 6.5 6" /><path d="M16 4.6a3.5 3.5 0 0 1 0 6.8M18 14.3c2.2.6 3.5 2.6 3.5 5.7" /></>,
  car: <><path d="M3 13l2-5.2A2 2 0 0 1 6.9 6.5h10.2a2 2 0 0 1 1.9 1.3L21 13" /><rect x="2" y="13" width="20" height="5" rx="1.5" /><circle cx="6.5" cy="18" r="1.8" /><circle cx="17.5" cy="18" r="1.8" /></>,
  camera: <><path d="M3 8.5A1.5 1.5 0 0 1 4.5 7h2.3l1.5-2.2h7.4L17.2 7h2.3A1.5 1.5 0 0 1 21 8.5v9A1.5 1.5 0 0 1 19.5 19h-15A1.5 1.5 0 0 1 3 17.5z" /><circle cx="12" cy="12.8" r="3.6" /></>,
  pen: <><path d="M4 20l4.2-1 10.6-10.6a2.1 2.1 0 0 0-3-3L5.2 16 4 20z" /><path d="M14 7l3 3" /><path d="M13 20h7" /></>,
  id: <><rect x="2.5" y="5" width="19" height="14" rx="2" /><circle cx="8.5" cy="11" r="2.3" /><path d="M5 16c.6-1.6 2-2.4 3.5-2.4S11.4 14.4 12 16M14.5 10h4.5M14.5 13.5h3" /></>,
  license: <><rect x="2.5" y="5" width="19" height="14" rx="2" /><path d="M6 15.5l1.4-3.4a1 1 0 0 1 .9-.6h3.4a1 1 0 0 1 .9.6l1.4 3.4" /><path d="M5.5 15.5h9" /><path d="M16.5 9.5h2.5M16.5 12.5h2.5" /></>,
  clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3.2 2" /></>,
  calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></>,
  pin: <><path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z" /><circle cx="12" cy="9.5" r="2.5" /></>,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1" /></>,
  lock: <><rect x="4.5" y="10.5" width="15" height="10" rx="2" /><path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" /></>,
  alert: <><path d="M12 3.5L2.5 20h19z" /><path d="M12 10v4.5M12 17.3v.2" /></>,
  chat: <><path d="M4 19.5l1.3-3.8A8 8 0 1 1 8.6 19z" /><path d="M9 10.5c.3 1.6 1.9 3.3 3.6 3.8l1.2-1.1 1.7.8" /></>,
  doc: <><path d="M6 3h8l4 4v14H6z" /><path d="M14 3v4h4M9 12h6M9 16h6" /></>,
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  right: <path d="M5 12h14M13 6l6 6-6 6" />,
  left: <path d="M19 12H5M11 6l-6 6 6 6" />,
  plus: <path d="M12 5v14M5 12h14" />,
  ban: <><circle cx="12" cy="12" r="9" /><path d="M5.6 5.6l12.8 12.8" /></>,
  leaf: <><path d="M5 19C5 10 10 5 20 4c-.5 10-5.5 15-14 15z" /><path d="M5 19c3-4 6-7 10-9.5" /></>,
};
function Icon({ name, className = 'h-5 w-5' }: { name: keyof typeof ICONS | string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {ICONS[name]}
    </svg>
  );
}

function LeafPattern() {
  // Faint monstera-style line pattern, like the Instagram backgrounds.
  return (
    <svg className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.09]" aria-hidden="true">
      <defs>
        <pattern id="slothleaves" width="160" height="160" patternUnits="userSpaceOnUse" patternTransform="rotate(-18)">
          <g fill="none" stroke="#d9ffb0" strokeWidth="5" strokeLinecap="round">
            <path d="M20 140C30 80 70 40 140 20" />
            <path d="M48 104c-6-18-4-34 6-48M70 82c-2-20 4-36 16-48M94 62c2-16 10-28 22-36M44 110c18 2 34-2 48-12M66 88c20 0 36-6 48-18" />
          </g>
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#slothleaves)" />
    </svg>
  );
}

function Leaf({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 120 120" className={className} aria-hidden="true">
      <path d="M100 10C55 12 18 38 14 88c-1 8 0 16 2 22 6-30 24-58 58-76C48 54 30 78 24 104c40 4 76-26 80-70 1-8 0-16-4-24z" fill="currentColor" />
    </svg>
  );
}

function Field({
  label, value, onChange, type = 'text', required, invalid, placeholder, autoComplete, inputMode,
}: {
  label: string; value: string; onChange: (v: string) => void; type?: string; required?: boolean; invalid?: boolean;
  placeholder?: string; autoComplete?: string; inputMode?: React.HTMLAttributes<HTMLInputElement>['inputMode'];
}) {
  return (
    <label className={`block rounded-2xl border bg-white px-4 pb-2.5 pt-2 transition focus-within:border-[#8CC63F] focus-within:ring-4 focus-within:ring-[#8CC63F]/15 ${invalid ? 'border-rose-400' : 'border-[#e6e0d3]'}`}>
      <span className="block text-[11px] font-semibold uppercase tracking-wider text-[#52796f]">
        {label}
        {required && <span className="text-[#8CC63F]"> *</span>}
      </span>
      <input
        type={type}
        value={value}
        required={required}
        autoComplete={autoComplete}
        inputMode={inputMode}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className="mt-0.5 w-full bg-transparent text-base text-[#1f2a24] outline-none placeholder:text-[#a3ada7]"
      />
    </label>
  );
}

function StepHeader({ icon, title, sub }: { icon: string; title: string; sub: string }) {
  return (
    <div className="mb-6">
      <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-[#9be22f] to-[#5fa52a] text-white shadow-[0_8px_18px_-8px_rgba(95,165,42,.8)]"><Icon name={icon} className="h-6 w-6" /></div>
      <h2 className="font-heading text-[26px] font-bold leading-tight text-[#0f2a1f]">{title}</h2>
      <p className="mt-1 text-[15px] text-[#52796f]">{sub}</p>
    </div>
  );
}

function UploadCard({
  title, hint, badge, required, done, state, preview, onPick, t,
}: {
  title: string; hint: string; badge: string; required: boolean; done: boolean; state: 'idle' | 'uploading' | 'error';
  preview?: string; onPick: (f: File) => void; t: Strings;
}) {
  return (
    <label
      className={`relative flex cursor-pointer items-center gap-4 overflow-hidden rounded-3xl border p-3 pr-4 transition active:scale-[0.99] ${
        done ? 'border-emerald-300 bg-emerald-50/70' : state === 'error' ? 'border-rose-300 bg-rose-50/60' : 'border-[#e6e0d3] bg-white hover:border-[#8CC63F]'
      }`}
    >
      <input type="file" accept="image/*,application/pdf" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) onPick(f); e.target.value = ''; }} />
      <div className={`relative flex h-20 w-24 shrink-0 items-center justify-center overflow-hidden rounded-2xl ${done ? 'bg-white' : 'bg-gradient-to-br from-[#F5E6C8] to-[#fbf4e4]'}`}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {preview ? <img src={preview} alt="" className="h-full w-full object-cover" /> : <span className="text-[#5fa52a]"><Icon name={done ? 'doc' : 'camera'} className="h-8 w-8" /></span>}
        {state === 'uploading' && (
          <div className="absolute inset-0 flex items-center justify-center bg-white/70">
            <span className="h-7 w-7 animate-spin rounded-full border-[3px] border-[#8CC63F] border-t-transparent" />
          </div>
        )}
        {done && state !== 'uploading' && (
          <span className="absolute bottom-1 right-1 flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500 text-xs font-bold text-white shadow"><Icon name="check" className="h-3.5 w-3.5" /></span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className="font-semibold text-[#0f2a1f]">{title}</span>
          <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${required ? 'bg-[#0f2a1f] text-[#F5E6C8]' : 'bg-[#F5E6C8] text-[#1B4332]'}`}>{badge}</span>
        </div>
        <p className="mt-0.5 text-xs text-[#52796f]">{hint}</p>
        <p className={`mt-2 text-sm font-semibold ${done ? 'text-emerald-700' : 'text-[#b8860b]'}`}>
          {state === 'uploading' ? t.uploading : done ? <span className="inline-flex items-center gap-1"><Icon name="check" className="h-4 w-4" />{t.uploaded} · {t.change}</span> : <span className="inline-flex items-center gap-1"><Icon name="plus" className="h-4 w-4" />{t.take}</span>}
        </p>
      </div>
    </label>
  );
}

function ReviewBlock({ title, rows, onEdit, t }: { title: string; rows: [string, string | undefined][]; onEdit: () => void; t: Strings }) {
  return (
    <div className="rounded-3xl border border-[#ece6d9] bg-white p-4">
      <div className="mb-2 flex items-center justify-between">
        <p className="text-xs font-bold uppercase tracking-widest text-[#52796f]">{title}</p>
        <button type="button" onClick={onEdit} className="rounded-full px-3 py-1 text-xs font-semibold text-[#b8860b] hover:bg-[#F5E6C8]">{t.edit}</button>
      </div>
      <dl className="space-y-1.5 text-sm">
        {rows.filter(([, v]) => v).map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4">
            <dt className="text-[#52796f]">{k}</dt>
            <dd className="text-right font-medium text-[#1f2a24]">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Page                                                                */
/* ------------------------------------------------------------------ */

export default function GuestForm({ token }: { token: string }) {
  const [data, setData] = useState<Summary | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [lang, setLang] = useState<Lang>('es');
  const [f, setF] = useState<Record<string, string>>({ docType: 'cedula' });
  const [accept, setAccept] = useState(false);
  const [files, setFiles] = useState<Record<Kind, boolean>>({ doc: false, license: false, receipt: false });
  const [up, setUp] = useState<Record<Kind, 'idle' | 'uploading' | 'error'>>({ doc: 'idle', license: 'idle', receipt: 'idle' });
  const [previews, setPreviews] = useState<Partial<Record<Kind, string>>>({});
  const [step, setStep] = useState(0); // 0 welcome · 1 personal · 2 license · 3 documents · 4 review
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const t = T[lang];
  const [tok, setTok] = useState(token);
  const [pick, setPick] = useState({ vehicle: '', start: '', end: '', pickupTime: '09:00', returnTime: '09:00', place: '' });
  const [avail, setAvail] = useState<Record<string, boolean>>({});
  const general = Boolean(data?.general);
  const pickOk = isDate(pick.start) && isDate(pick.end) && pick.start < pick.end;

  // General link: refresh which vehicles are free when the dates change.
  useEffect(() => {
    if (!general || !pickOk) return;
    const ctl = new AbortController();
    fetch(`/api/registro/${GENERAL}?from=${pick.start}&to=${pick.end}`, { cache: 'no-store', signal: ctl.signal })
      .then((r) => r.json())
      .then((d: Summary) => setAvail(Object.fromEntries((d.fleet ?? []).map((v) => [v.slug, v.available]))))
      .catch(() => {});
    return () => ctl.abort();
  }, [general, pickOk, pick.start, pick.end]);

  const loadSummary = (k: string) =>
    fetch(`/api/registro/${encodeURIComponent(k)}${typeof window !== 'undefined' ? window.location.search : ''}`, { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) throw new Error('nf');
        const d = (await res.json()) as Summary;
        setData(d);
        if (!d.general) {
          setLang(d.lang);
          setFiles(d.files);
          setDone(d.submitted);
        }
        if (!d.general) setF((x) => ({ docType: 'cedula', ...x, ...(d.customer ? { fullName: d.customer } : {}), ...(d.email ? { email: d.email } : {}), ...(d.phone ? { phone: d.phone } : {}), ...(d.checkin ?? {}) }));
        return d;
      });

  useEffect(() => {
    loadSummary(token).catch(() => setNotFound(true));
  }, [token]);

  // General link: create the pending booking, then continue with its own private form.
  const startGeneral = async () => {
    setError('');
    if (!pickOk || !pick.vehicle || avail[pick.vehicle] === false) {
      setTried(true);
      return setError(avail[pick.vehicle] === false ? t.notAvailable : t.pickMissing);
    }
    setBusy(true);
    const res = await fetch(`/api/registro/${GENERAL}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...pick, lang }),
    }).catch(() => null);
    const d = await res?.json().catch(() => ({}));
    if (!res?.ok || !d?.token) {
      setBusy(false);
      if (res?.status === 409) setAvail((a) => ({ ...a, [pick.vehicle]: false }));
      return setError(res?.status === 409 ? t.notAvailable : res?.status === 400 ? t.pickMissing : t.error);
    }
    window.history.replaceState(null, '', `/registro/${d.token}`);
    setTok(d.token);
    try {
      const sum = await loadSummary(d.token);
      setLang(lang);
      setBusy(false);
      if (sum) go(1);
    } catch {
      setBusy(false);
      setError(t.error);
    }
  };

  const steps = useMemo(() => (data?.uploads ? [1, 2, 3, 4] : [1, 2, 4]), [data?.uploads]);
  const stepIndex = steps.indexOf(step);
  const set = (k: string) => (v: string) => {
    setF((x) => ({ ...x, [k]: v }));
    setError('');
  };
  const first = (data?.customer || f.fullName || '').trim().split(/\s+/)[0] || '';

  const under25 = Boolean(data && isDate(f.birthDate) && ageAt(f.birthDate, data.start) < 25);
  const expired = Boolean(data && isDate(f.licenseExpiry) && f.licenseExpiry < data.end);
  const need = (k: string) => tried && !String(f[k] ?? '').trim();

  const stepValid = (s: number) => {
    if (s === 1) return ['fullName', 'docNumber', 'nationality', 'phone'].every((k) => String(f[k] ?? '').trim()) && isDate(f.birthDate) && isEmail(f.email);
    if (s === 2) return Boolean(String(f.licenseNumber ?? '').trim()) && isDate(f.licenseExpiry);
    if (s === 3) return files.doc && files.license;
    return true;
  };

  const go = (s: number) => {
    setError('');
    setTried(false);
    setStep(s);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };
  const next = () => {
    if (!stepValid(step)) {
      setTried(true);
      setError(step === 3 ? t.missingFiles : t.missing);
      return;
    }
    go(steps[stepIndex + 1]);
  };

  const upload = async (kind: Kind, raw: File) => {
    setError('');
    if (!/^image\//.test(raw.type) && raw.type !== 'application/pdf') return setError(t.badType);
    setUp((u) => ({ ...u, [kind]: 'uploading' }));
    const file = await prepareFile(raw);
    if (file.size > 4 * 1024 * 1024) {
      setUp((u) => ({ ...u, [kind]: 'error' }));
      return setError(t.tooBig);
    }
    const body = new FormData();
    body.append('file', file);
    const res = await fetch(`/api/registro/${encodeURIComponent(tok)}/upload?kind=${kind}`, { method: 'POST', body }).catch(() => null);
    if (!res?.ok) {
      setUp((u) => ({ ...u, [kind]: 'error' }));
      return setError(res?.status === 413 ? t.tooBig : res?.status === 400 ? t.badType : t.error);
    }
    setUp((u) => ({ ...u, [kind]: 'idle' }));
    setFiles((x) => ({ ...x, [kind]: true }));
    if (file.type.startsWith('image/')) {
      // data: URL (the site's CSP does not allow blob: images)
      const reader = new FileReader();
      reader.onload = () => setPreviews((p) => ({ ...p, [kind]: String(reader.result) }));
      reader.readAsDataURL(file);
    }
  };

  const submit = async () => {
    setError('');
    if (!accept || !String(f.signature ?? '').trim()) {
      setTried(true);
      return setError(t.missing);
    }
    setBusy(true);
    const res = await fetch(`/api/registro/${encodeURIComponent(tok)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...f, lang, accept }),
    }).catch(() => null);
    setBusy(false);
    if (res?.ok) {
      setDone(true);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    const d = await res?.json().catch(() => ({}));
    setError(d?.error === 'missing_files' ? t.missingFiles : d?.error === 'missing_fields' ? t.missing : t.error);
  };

  const docLabel = f.docType === 'pasaporte' ? t.pasaporte : f.docType === 'dimex' ? t.dimex : t.cedula;
  const hero = step === 0 || done || !data;
  const uploading = up.doc === 'uploading' || up.license === 'uploading' || up.receipt === 'uploading';

  const bookingCard = data && !data.general && (
    <div className="overflow-hidden rounded-[28px] bg-white shadow-[0_20px_50px_-20px_rgba(15,42,31,0.35)]">
      <div className="relative h-56 overflow-hidden bg-white">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/registro/bosque.jpg" alt="" aria-hidden="true" className="absolute inset-x-0 top-0 h-[78%] w-full object-cover [mask-image:linear-gradient(180deg,#000_35%,transparent_100%)]" />
        <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-b from-transparent via-white/80 to-white" />
        <div className="absolute bottom-5 left-1/2 h-6 w-[70%] -translate-x-1/2 rounded-[50%] bg-black/25 blur-md" />
        {data.vehicle.image && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={data.vehicle.image} alt={data.vehicle.name} className="absolute inset-x-0 bottom-3 mx-auto h-[72%] w-full object-contain object-bottom px-6 mix-blend-multiply [image-rendering:auto]" />
        )}
        <span className="absolute left-4 top-4 rounded-full bg-[#0f2a1f]/90 px-3 py-1 text-[11px] font-bold uppercase tracking-widest text-[#F5E6C8]">{t.yourBooking}</span>
      </div>
      <div className="p-5">
        <div className="flex items-end justify-between gap-3">
          <p className="font-heading text-2xl font-bold text-[#0f2a1f]">
            {data.vehicle.name}
            {data.vehicle.year ? <span className="ml-1.5 text-lg font-semibold text-[#52796f]">{data.vehicle.year}</span> : null}
          </p>
          <span className="shrink-0 rounded-full bg-[#F5E6C8] px-3 py-1 text-xs font-bold text-[#1B4332]">{t.days(nights(data.start, data.end))}</span>
        </div>
        {data.vehicle.passengers > 0 && <p className="mt-1 flex items-center gap-3 text-sm text-[#52796f]"><span className="inline-flex items-center gap-1"><Icon name="users" className="h-4 w-4" />{t.pax(data.vehicle.passengers)}</span><span className="inline-flex items-center gap-1"><Icon name="gear" className="h-4 w-4" />{t.auto}</span></p>}
        <div className="mt-4 flex items-center gap-2">
          {([
            [t.pickup, data.start, data.pickupTime],
            [t.ret, data.end, data.returnTime],
          ] as const).map(([label, d, time], i) => (
            <div key={label} className="contents">
              {i === 1 && <span className="text-[#8CC63F]"><Icon name="right" className="h-5 w-5" /></span>}
              <div className="flex-1 rounded-2xl bg-[#FAFAF7] px-3 py-2.5">
                <p className="text-[10px] font-bold uppercase tracking-widest text-[#52796f]">{label}</p>
                <p className="text-[15px] font-bold text-[#1B4332]">{fmtDate(d, lang)}</p>
                {time && <p className="text-xs text-[#3c4a43]">{fmtTime(time, lang)}</p>}
              </div>
            </div>
          ))}
        </div>
        {data.place && <p className="mt-3 flex items-center gap-1.5 text-sm text-[#1f2a24]"><Icon name="pin" className="h-4 w-4 shrink-0 text-[#5fa52a]" /><span className="text-[#52796f]">{t.place}:</span> <b>{data.place}</b></p>}
      </div>
    </div>
  );

  return (
    <div className="relative min-h-screen bg-[#0b3d1f]">
      {/* Landscape background (fixed, behind everything) */}
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0 overflow-hidden">
        <div className="absolute inset-0 bg-[linear-gradient(180deg,#0b3d1f_0%,#155f27_38%,#3f8f2f_62%,#2f7a2a_100%)]" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/images/registro/volcan.jpg" alt="" className="absolute inset-x-0 bottom-0 h-[62vh] w-full object-cover object-[72%_100%] [mask-image:linear-gradient(180deg,transparent_0%,#000_30%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(90%_60%_at_85%_0%,rgba(190,255,120,.18),transparent_60%)]" />
        <div className="absolute inset-0 bg-black/10" />
      </div>
      <style>{`@keyframes slothpop{0%{transform:scale(.4);opacity:0}70%{transform:scale(1.12)}100%{transform:scale(1);opacity:1}}@keyframes slothin{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}@keyframes slothswing{0%,100%{transform:rotate(-2deg)}50%{transform:rotate(2.5deg)}}.grunge{text-shadow:0 2px 0 rgba(0,0,0,.12);-webkit-mask-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='60'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2'/%3E%3CfeColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -2.2 1.9'/%3E%3C/filter%3E%3Crect width='120' height='60' filter='url(%23n)'/%3E%3C/svg%3E");mask-image:url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='120' height='60'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2'/%3E%3CfeColorMatrix values='0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -2.2 1.9'/%3E%3C/filter%3E%3Crect width='120' height='60' filter='url(%23n)'/%3E%3C/svg%3E")}@media (prefers-reduced-motion:reduce){*{animation:none!important}}`}</style>

      {/* Header */}
      <header className={`relative overflow-hidden z-10 bg-[radial-gradient(120%_90%_at_80%_0%,rgba(60,170,50,.55)_0%,rgba(20,100,40,.25)_50%,transparent_100%)] text-white ${hero ? 'pb-28' : 'pb-5'}`}>
        <LeafPattern />
        <Leaf className="pointer-events-none absolute -bottom-16 -left-12 h-44 w-44 rotate-180 text-[#8CC63F] opacity-[0.12]" />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img
          src="/images/registro/perezoso.png"
          alt=""
          aria-hidden="true"
          className={`pointer-events-none absolute right-[-18px] top-0 w-auto drop-shadow-[0_12px_20px_rgba(0,0,0,.35)] transition-all duration-500 ${hero ? 'h-[210px] sm:h-[240px]' : 'h-[92px] opacity-90'}`}
          style={{ animation: 'slothswing 6s ease-in-out infinite', transformOrigin: '70% 0%' }}
        />
        <div className={`relative mx-auto flex max-w-xl items-center justify-between pl-5 pt-5 ${hero ? 'pr-5' : 'pr-24'}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/LOGOSLOTH.png" alt="Sloth Rent a Car" className="h-9 w-auto" />
          <div className="flex rounded-full bg-white/10 p-1 text-xs font-bold backdrop-blur">
            {(['es', 'en'] as const).map((l) => (
              <button key={l} type="button" onClick={() => setLang(l)} className={`rounded-full px-3 py-1.5 transition ${lang === l ? 'bg-[#8CC63F] text-[#0f2a1f]' : 'text-white/80'}`}>
                {l.toUpperCase()}
              </button>
            ))}
          </div>
        </div>

        {data && !done && step > 0 && (
          <div className="relative mx-auto mt-5 max-w-xl px-5">
            <div className="mb-2 flex items-center justify-between pr-16 text-xs font-semibold text-white/80">
              <span>{t.stepOf(stepIndex + 1, steps.length)}</span>
              <span>{data.vehicle.name} · {fmtDate(data.start, lang)}</span>
            </div>
            <div className="flex gap-1.5">
              {steps.map((s, i) => (
                <div key={s} className="h-1.5 flex-1 overflow-hidden rounded-full bg-black/20">
                  <div className="h-full rounded-full bg-[#8CC63F] transition-all duration-500" style={{ width: i <= stepIndex ? '100%' : '0%' }} />
                </div>
              ))}
            </div>
          </div>
        )}

        {data && hero && (
          <div className="relative mx-auto mt-9 max-w-xl px-5">
            {done ? (
              <>
                <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-[#8CC63F] text-3xl font-bold text-[#0f2a1f] shadow-[0_0_0_8px_rgba(140,198,63,0.25)]" style={{ animation: 'slothpop .55s ease-out' }}><Icon name="check" className="h-8 w-8" /></div>
                <h1 className="font-heading text-[34px] font-bold leading-tight">{data.status === 'pendiente' ? t.pendingTitle : t.doneTitle}</h1>
                <p className="mt-1 font-[family-name:var(--font-script)] text-[26px] leading-none text-[#b6f05a]">{t.tagline}</p>
                <p className="mt-2 max-w-md text-[15px] leading-relaxed text-white/80">{data.status === 'pendiente' ? t.pendingText(first) : t.doneText(first)}</p>
              </>
            ) : (
              <>
                <div className="relative -ml-5 mr-24 sm:mr-36">
                  <div className="rounded-r-[26px] bg-gradient-to-r from-[#9be22f] via-[#8CC63F] to-[#6fb52c] py-3 pl-5 pr-4 shadow-[0_14px_30px_-12px_rgba(0,0,0,.5)]">
                    <h1 className="grunge font-heading text-[30px] font-extrabold uppercase leading-[1.05] tracking-tight text-white sm:text-[38px]">{general ? t.pickTitle : t.hello(first)}</h1>
                  </div>
                </div>
                <p className="mt-3 font-[family-name:var(--font-script)] text-[26px] leading-none text-[#b6f05a] [text-shadow:0_2px_8px_rgba(0,0,0,.35)]">{t.tagline}</p>
                <p className="mt-2 max-w-md text-[15px] leading-relaxed text-white/85">{general ? t.welcomeGeneral : t.welcome}</p>
              </>
            )}
          </div>
        )}
      </header>

      <main key={done ? 'done' : step} className={`relative z-10 mx-auto max-w-xl px-4 pb-36 ${hero ? '-mt-20' : 'pt-6'}`} style={{ animation: 'slothin .35s ease-out' }}>
        {!data && !notFound && (
          <div className="flex flex-col items-center gap-3 rounded-[28px] bg-white p-10 text-center text-[#52796f] shadow-xl">
            <span className="h-8 w-8 animate-spin rounded-full border-[3px] border-[#8CC63F] border-t-transparent" />
            {t.loading}
          </div>
        )}
        {notFound && (
          <div className="space-y-4 rounded-[28px] bg-white p-7 text-center shadow-xl">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-full bg-[#eef6e4] text-[#5fa52a]"><Icon name="leaf" className="h-8 w-8" /></div>
            <p className="text-[#1f2a24]">{t.notFound}</p>
            <a href={WHATSAPP} className="inline-flex items-center gap-2 rounded-full bg-[#25D366] px-6 py-3.5 font-semibold text-white"><Icon name="chat" className="h-5 w-5" />{t.whatsapp}</a>
          </div>
        )}

        {data && done && (
          <div className="space-y-4">
            {bookingCard}
            <div className="rounded-[28px] bg-white p-5 shadow-sm">
              <p className="mb-3 text-xs font-bold uppercase tracking-widest text-[#52796f]">{t.doneNext}</p>
              {[t.doneNext1, t.doneNext2, t.doneNext3].map((x, i) => (
                <div key={x} className="flex items-start gap-3 py-1.5">
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[#0f2a1f] text-xs font-bold text-[#F5E6C8]">{i + 1}</span>
                  <span className="text-[15px] text-[#1f2a24]">{x}</span>
                </div>
              ))}
            </div>
            <a href={WHATSAPP} className="flex items-center justify-center gap-2 rounded-full bg-[#25D366] py-4 font-semibold text-white shadow-lg shadow-[#25D366]/25"><Icon name="chat" className="h-5 w-5" />{t.whatsapp}</a>
            <button type="button" onClick={() => { setDone(false); go(steps[steps.length - 1]); }} className="w-full rounded-full py-3 text-sm font-semibold text-[#52796f] underline-offset-4 hover:underline">{t.editData}</button>
          </div>
        )}

        {data && general && !done && step === 0 && (
          <div className="space-y-4">
            <div className="rounded-[28px] bg-white/95 p-5 shadow-[0_25px_60px_-20px_rgba(0,0,0,.55)] backdrop-blur">
              <p className="mb-3 text-xs font-bold uppercase tracking-widest text-[#52796f] flex items-center gap-1.5"><Icon name="calendar" className="h-4 w-4" />{t.pickDates}</p>
              <div className="grid grid-cols-2 gap-3">
                <Field label={t.pickup} type="date" value={pick.start} onChange={(v) => { setPick((p) => ({ ...p, start: v, end: p.end && p.end <= v ? '' : p.end })); setError(''); }} required invalid={tried && !isDate(pick.start)} />
                <Field label={t.ret} type="date" value={pick.end} onChange={(v) => { setPick((p) => ({ ...p, end: v })); setError(''); }} required invalid={tried && !pickOk} />
                <Field label={`${t.pickup} · ${t.time}`} type="time" value={pick.pickupTime} onChange={(v) => setPick((p) => ({ ...p, pickupTime: v }))} />
                <Field label={`${t.ret} · ${t.time}`} type="time" value={pick.returnTime} onChange={(v) => setPick((p) => ({ ...p, returnTime: v }))} />
              </div>
              <div className="mt-3">
                <Field label={t.pickPlace} value={pick.place} onChange={(v) => setPick((p) => ({ ...p, place: v }))} placeholder={t.pickPlacePh} />
              </div>
              {pickOk && <p className="mt-3 flex flex-wrap items-center gap-1.5 text-sm font-semibold text-[#1B4332]"><Icon name="calendar" className="h-4 w-4 text-[#5fa52a]" />{fmtDate(pick.start, lang)}<Icon name="right" className="h-4 w-4 text-[#8CC63F]" />{fmtDate(pick.end, lang)} · {t.days(nights(pick.start, pick.end))}</p>}
            </div>

            <div className="rounded-[28px] bg-white/95 p-5 shadow-[0_25px_60px_-20px_rgba(0,0,0,.55)] backdrop-blur">
              <p className="mb-1 text-xs font-bold uppercase tracking-widest text-[#52796f] flex items-center gap-1.5"><Icon name="car" className="h-4 w-4" />{t.pickCar}</p>
              {!pickOk && <p className="mb-3 text-sm text-[#52796f]">{t.pickNeedDates}</p>}
              <div className="mt-3 grid grid-cols-2 gap-3">
                {(data.fleet ?? []).map((v) => {
                  const off = pickOk && avail[v.slug] === false;
                  const on = pick.vehicle === v.slug;
                  return (
                    <button
                      key={v.slug}
                      type="button"
                      disabled={off}
                      onClick={() => { setPick((p) => ({ ...p, vehicle: v.slug })); setError(''); }}
                      className={`relative overflow-hidden rounded-3xl border-2 bg-white text-left transition ${on ? 'border-[#8CC63F] shadow-[0_0_0_4px_rgba(140,198,63,.25)]' : 'border-[#ece6d9]'} ${off ? 'opacity-45 grayscale' : 'active:scale-[0.98]'}`}
                    >
                      <div className="relative h-24 overflow-hidden">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src="/images/registro/bosque.jpg" alt="" aria-hidden="true" className="absolute inset-x-0 top-0 h-[80%] w-full object-cover [mask-image:linear-gradient(180deg,#000_30%,transparent_100%)]" />
                        <div className="absolute inset-x-0 bottom-0 h-1/2 bg-gradient-to-b from-transparent to-white" />
                        {v.image && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={v.image} alt={v.name} className="absolute inset-x-0 bottom-1 mx-auto h-[78%] w-full object-contain object-bottom px-2 mix-blend-multiply" />
                        )}
                        {on && <span className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full bg-[#8CC63F] text-[#0f2a1f]"><Icon name="check" className="h-3.5 w-3.5" /></span>}
                      </div>
                      <div className="px-3 pb-3">
                        <p className="text-[15px] font-bold leading-tight text-[#0f2a1f]">{v.name}</p>
                        <p className="mt-0.5 flex items-center gap-1 text-xs text-[#52796f]"><Icon name={off ? 'ban' : 'users'} className="h-3.5 w-3.5" />{off ? t.unavailable : t.pax(v.passengers)}</p>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {data && !general && !done && step === 0 && (
          <div className="space-y-4">
            {bookingCard}
            <div className="rounded-[28px] bg-white p-5 shadow-sm">
              <p className="mb-3 text-xs font-bold uppercase tracking-widest text-[#52796f]">{t.youNeed}</p>
              <div className="grid grid-cols-3 gap-2 text-center">
                {[['id', t.needDoc], ['license', t.needLicense], ['clock', t.needTime]].map(([i, l]) => (
                  <div key={l} className="rounded-2xl bg-[#FAFAF7] px-2 py-3">
                    <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-full bg-[#eef6e4] text-[#5fa52a]"><Icon name={i} className="h-5 w-5" /></div>
                    <div className="mt-1 text-xs font-medium leading-snug text-[#1f2a24]">{l}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {data && !done && step === 1 && (
          <div className="rounded-[28px] bg-white/95 p-5 shadow-[0_25px_60px_-20px_rgba(0,0,0,.55)] backdrop-blur">
            <StepHeader icon="user" title={t.s1} sub={t.s1sub} />
            <div className="space-y-3">
              <Field label={t.fullName} value={f.fullName ?? ''} onChange={set('fullName')} required invalid={need('fullName')} autoComplete="name" />
              <div className="flex gap-1.5 rounded-2xl bg-[#efeadf] p-1.5">
                {(['cedula', 'pasaporte', 'dimex'] as const).map((d) => (
                  <button key={d} type="button" onClick={() => set('docType')(d)} className={`flex-1 rounded-xl py-2.5 text-sm font-semibold transition ${f.docType === d ? 'bg-white text-[#0f2a1f] shadow-sm' : 'text-[#52796f]'}`}>
                    {t[d]}
                  </button>
                ))}
              </div>
              <Field label={`${t.docNumber} · ${docLabel}`} value={f.docNumber ?? ''} onChange={set('docNumber')} required invalid={need('docNumber')} />
              <div className="grid grid-cols-2 gap-3">
                <Field label={t.nationality} value={f.nationality ?? ''} onChange={set('nationality')} required invalid={need('nationality')} autoComplete="country-name" />
                <Field label={t.birthDate} type="date" value={f.birthDate ?? ''} onChange={set('birthDate')} required invalid={tried && !isDate(f.birthDate)} autoComplete="bday" />
              </div>
              {under25 && <p className="flex gap-2 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900"><Icon name="alert" className="h-5 w-5 shrink-0" />{t.under25}</p>}
              <Field label={t.phone} type="tel" value={f.phone ?? ''} onChange={set('phone')} required invalid={need('phone')} autoComplete="tel" inputMode="tel" />
              <Field label={t.email} type="email" value={f.email ?? ''} onChange={set('email')} required invalid={tried && !isEmail(f.email)} autoComplete="email" inputMode="email" />
              <Field label={t.address} value={f.address ?? ''} onChange={set('address')} placeholder={t.addressPh} />
              <Field label={t.flight} value={f.flight ?? ''} onChange={set('flight')} placeholder={t.flightPh} />
            </div>
          </div>
        )}

        {data && !done && step === 2 && (
          <div className="rounded-[28px] bg-white/95 p-5 shadow-[0_25px_60px_-20px_rgba(0,0,0,.55)] backdrop-blur">
            <StepHeader icon="license" title={t.s2} sub={t.s2sub} />
            <div className="space-y-3">
              <Field label={t.licenseNumber} value={f.licenseNumber ?? ''} onChange={set('licenseNumber')} required invalid={need('licenseNumber')} />
              <div className="grid grid-cols-2 gap-3">
                <Field label={t.licenseCountry} value={f.licenseCountry ?? ''} onChange={set('licenseCountry')} />
                <Field label={t.licenseExpiry} type="date" value={f.licenseExpiry ?? ''} onChange={set('licenseExpiry')} required invalid={tried && !isDate(f.licenseExpiry)} />
              </div>
              {expired && <p className="flex gap-2 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900"><Icon name="alert" className="h-5 w-5 shrink-0" />{t.licenseExpired}</p>}
            </div>
          </div>
        )}

        {data && !done && step === 3 && (
          <div className="rounded-[28px] bg-white/95 p-5 shadow-[0_25px_60px_-20px_rgba(0,0,0,.55)] backdrop-blur">
            <StepHeader icon="camera" title={t.s3} sub={t.s3sub} />
            <div className="space-y-3">
              <UploadCard t={t} title={t.docPhoto} hint={t.docHint} badge={t.required} required done={files.doc} state={up.doc} preview={previews.doc} onPick={(x) => upload('doc', x)} />
              <UploadCard t={t} title={t.licensePhoto} hint={t.licenseHint} badge={t.required} required done={files.license} state={up.license} preview={previews.license} onPick={(x) => upload('license', x)} />
              <UploadCard t={t} title={t.receiptPhoto} hint={t.receiptHint} badge={t.optional} required={false} done={files.receipt} state={up.receipt} preview={previews.receipt} onPick={(x) => upload('receipt', x)} />
              <p className="flex gap-2 rounded-2xl bg-[#eef4f0] px-4 py-3 text-xs leading-relaxed text-[#1B4332]"><Icon name="lock" className="h-4 w-4 shrink-0" /><span>{t.privacy}</span></p>
            </div>
          </div>
        )}

        {data && !done && step === 4 && (
          <div className="rounded-[28px] bg-white/95 p-5 shadow-[0_25px_60px_-20px_rgba(0,0,0,.55)] backdrop-blur">
            <StepHeader icon="pen" title={t.s4} sub={t.s4sub} />
            <div className="space-y-3">
              <ReviewBlock
                t={t}
                title={t.reviewPersonal}
                onEdit={() => go(1)}
                rows={[
                  [t.fullName, f.fullName],
                  [docLabel, f.docNumber],
                  [t.nationality, f.nationality],
                  [t.birthDate, f.birthDate],
                  [t.phone, f.phone],
                  [t.email, f.email],
                  [t.address, f.address],
                  [t.flight, f.flight],
                ]}
              />
              <ReviewBlock t={t} title={t.reviewLicense} onEdit={() => go(2)} rows={[[t.licenseNumber, f.licenseNumber], [t.licenseCountry, f.licenseCountry], [t.licenseExpiry, f.licenseExpiry]]} />
              {data.uploads && (
                <ReviewBlock
                  t={t}
                  title={t.reviewDocs}
                  onEdit={() => go(3)}
                  rows={[
                    [t.docPhoto, files.doc ? t.uploaded : '—'],
                    [t.licensePhoto, files.license ? t.uploaded : '—'],
                    [t.receiptPhoto, files.receipt ? t.uploaded : '—'],
                  ]}
                />
              )}
              <label className="block rounded-3xl border border-[#ece6d9] bg-white p-4">
                <span className="block text-xs font-bold uppercase tracking-widest text-[#52796f]">{t.comments}</span>
                <textarea rows={2} placeholder={t.commentsPh} value={f.comments ?? ''} onChange={(e) => set('comments')(e.target.value)} className="mt-1 w-full resize-none bg-transparent text-base outline-none placeholder:text-[#a3ada7]" />
              </label>
              <label className={`flex items-start gap-3 rounded-3xl border bg-white p-4 ${tried && !accept ? 'border-rose-300' : 'border-[#ece6d9]'}`}>
                <input type="checkbox" checked={accept} onChange={(e) => setAccept(e.target.checked)} className="mt-0.5 h-6 w-6 shrink-0 accent-[#8CC63F]" />
                <span className="text-sm leading-relaxed text-[#1f2a24]">{t.accept}</span>
              </label>
              <div className={`rounded-3xl border bg-white p-4 ${tried && !String(f.signature ?? '').trim() ? 'border-rose-300' : 'border-[#ece6d9]'}`}>
                <p className="text-xs font-bold uppercase tracking-widest text-[#52796f]">{t.signature}</p>
                <input
                  value={f.signature ?? ''}
                  onChange={(e) => set('signature')(e.target.value)}
                  placeholder={t.signaturePh}
                  className="mt-1 w-full border-b-2 border-dashed border-[#d9d1bf] bg-transparent pb-2 pt-3 font-serif text-3xl italic text-[#0f2a1f] outline-none placeholder:font-sans placeholder:text-base placeholder:not-italic placeholder:text-[#a3ada7] focus:border-[#8CC63F]"
                />
                <p className="mt-2 text-xs text-[#a3ada7]">{new Date().toLocaleDateString(lang === 'es' ? 'es-CR' : 'en-US', { dateStyle: 'long' })}</p>
              </div>
            </div>
          </div>
        )}

        {data && (
          <footer className="pt-10 text-center text-xs leading-relaxed text-white/75 [text-shadow:0_1px_4px_rgba(0,0,0,.4)]">
            <p className="font-semibold text-white">Sloth Rent a Car</p>
            <p>Turrialba, Ruta 10, Plaza Nuri · <a className="underline" href={WHATSAPP}>WhatsApp +506 7189 6080</a></p>
          </footer>
        )}
      </main>

      {/* Bottom action bar */}
      {data && !done && (
        <div className="fixed inset-x-0 bottom-0 z-20 border-t border-white/10 bg-[#0b3d1f]/75 px-4 pb-[max(0.9rem,env(safe-area-inset-bottom))] pt-3 backdrop-blur-md">
          <div className="mx-auto max-w-xl">
            {error && <p className="mb-2 flex gap-2 rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-700"><Icon name="alert" className="h-5 w-5 shrink-0" />{error}</p>}
            <div className="flex gap-2">
              {step > 0 && (
                <button type="button" aria-label={t.back} onClick={() => go(stepIndex > 0 ? steps[stepIndex - 1] : 0)} className="rounded-full border border-white/25 px-5 py-4 text-base font-semibold text-white">
                  <Icon name="left" className="h-5 w-5" />
                </button>
              )}
              <button
                type="button"
                disabled={busy || uploading}
                onClick={step === 0 ? (general ? startGeneral : () => go(steps[0])) : step === 4 ? submit : next}
                className="flex-1 rounded-full bg-[#8CC63F] py-4 text-base font-bold text-[#0f2a1f] shadow-[0_10px_25px_-8px_rgba(140,198,63,.55)] transition active:scale-[0.99] disabled:opacity-60"
              >
                <span className="inline-flex items-center justify-center gap-2">{step === 0 ? (general ? (busy ? t.sending : t.continue) : t.start) : step === 4 ? (busy ? t.sending : t.submit) : t.continue}{!busy && <Icon name={step === 4 ? 'check' : 'right'} className="h-5 w-5" />}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
