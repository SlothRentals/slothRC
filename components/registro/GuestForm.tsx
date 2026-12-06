'use client';

import { useEffect, useState } from 'react';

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
}

const T = {
  es: {
    hello: (n: string) => (n ? `¡Hola, ${n}!` : '¡Hola!'),
    intro: 'Complete su registro para que la entrega de su vehículo sea rápida y sin papeleo. Toma unos 3 minutos.',
    yourBooking: 'Su reserva',
    pickup: 'Retiro',
    ret: 'Devolución',
    place: 'Lugar de entrega',
    s1: 'Datos personales',
    s2: 'Licencia de conducir',
    s3: 'Documentos',
    s4: 'Confirmación',
    fullName: 'Nombre completo (como aparece en su documento)',
    docType: 'Tipo de documento',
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
    licenseCountry: 'País que emitió la licencia',
    licenseExpiry: 'Vencimiento de la licencia',
    flight: 'Número de vuelo (opcional)',
    flightPh: 'Ej. AA 1234',
    comments: 'Comentarios (opcional)',
    docPhoto: 'Cédula o pasaporte',
    docHint: 'Foto clara del frente, que se lean los datos.',
    licensePhoto: 'Licencia de conducir',
    licenseHint: 'Foto del frente de la licencia.',
    receiptPhoto: 'Comprobante de pago',
    receiptHint: 'Opcional: transferencia o SINPE del adelanto.',
    required: 'Obligatorio',
    optional: 'Opcional',
    take: 'Tomar foto o elegir archivo',
    change: 'Cambiar',
    uploading: 'Subiendo…',
    uploaded: 'Listo',
    privacy: '🔒 Sus documentos se guardan de forma privada, solo los ve el equipo de Sloth Rent a Car y se eliminan 30 días después de la devolución.',
    accept:
      'Confirmo que los datos son correctos y acepto los requisitos de alquiler: edad mínima de 25 años, licencia con al menos 3 años de antigüedad, depósito de garantía y devolución del vehículo con el tanque lleno.',
    signature: 'Firma: escriba su nombre completo',
    submit: 'Enviar registro',
    sending: 'Enviando…',
    under25: 'Para alquilar se requiere una edad mínima de 25 años.',
    licenseExpired: 'La licencia debe estar vigente durante todo el alquiler.',
    missing: 'Por favor complete los campos obligatorios.',
    missingFiles: 'Falta subir la foto de su documento y de su licencia.',
    error: 'Algo salió mal. Intente de nuevo o escríbanos por WhatsApp.',
    doneTitle: '¡Registro recibido! 🎉',
    doneText: 'Gracias. Ya tenemos todo listo para su retiro. Si necesita cambiar algo, escríbanos por WhatsApp.',
    edit: 'Editar mis datos',
    whatsapp: 'Escribir por WhatsApp',
    notFound: 'Este enlace no es válido o la reserva ya no está activa. Escríbanos por WhatsApp y con gusto le ayudamos.',
    loading: 'Cargando su reserva…',
    tooBig: 'El archivo es muy grande (máx. 4 MB).',
    badType: 'Use una foto (JPG, PNG) o un PDF.',
  },
  en: {
    hello: (n: string) => (n ? `Hi ${n}!` : 'Hi there!'),
    intro: 'Complete your registration so pickup is quick and paperwork-free. It takes about 3 minutes.',
    yourBooking: 'Your booking',
    pickup: 'Pickup',
    ret: 'Return',
    place: 'Delivery place',
    s1: 'Personal details',
    s2: 'Driver’s license',
    s3: 'Documents',
    s4: 'Confirmation',
    fullName: 'Full name (as it appears on your ID)',
    docType: 'Document type',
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
    licenseCountry: 'Country that issued the license',
    licenseExpiry: 'License expiry date',
    flight: 'Flight number (optional)',
    flightPh: 'e.g. AA 1234',
    comments: 'Comments (optional)',
    docPhoto: 'Passport or ID',
    docHint: 'A clear photo of the front, with readable details.',
    licensePhoto: 'Driver’s license',
    licenseHint: 'A photo of the front of your license.',
    receiptPhoto: 'Payment receipt',
    receiptHint: 'Optional: bank transfer or SINPE for the advance.',
    required: 'Required',
    optional: 'Optional',
    take: 'Take a photo or choose a file',
    change: 'Change',
    uploading: 'Uploading…',
    uploaded: 'Done',
    privacy: '🔒 Your documents are stored privately, only the Sloth Rent a Car team can see them, and they are deleted 30 days after return.',
    accept:
      'I confirm my details are correct and I accept the rental requirements: minimum age 25, license held for at least 3 years, security deposit, and returning the vehicle with a full tank.',
    signature: 'Signature: type your full name',
    submit: 'Submit registration',
    sending: 'Sending…',
    under25: 'The minimum age to rent is 25.',
    licenseExpired: 'Your license must be valid for the whole rental.',
    missing: 'Please fill in the required fields.',
    missingFiles: 'Please upload a photo of your ID and your license.',
    error: 'Something went wrong. Please try again or message us on WhatsApp.',
    doneTitle: 'Registration received! 🎉',
    doneText: 'Thank you. Everything is ready for your pickup. If you need to change anything, message us on WhatsApp.',
    edit: 'Edit my details',
    whatsapp: 'Message us on WhatsApp',
    notFound: 'This link is not valid or the booking is no longer active. Message us on WhatsApp and we’ll be happy to help.',
    loading: 'Loading your booking…',
    tooBig: 'The file is too large (max 4 MB).',
    badType: 'Please use a photo (JPG, PNG) or a PDF.',
  },
};

const WHATSAPP = 'https://wa.me/50671896080';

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

const inputCls =
  'w-full rounded-xl border border-[#e3ddd0] bg-white px-4 py-3 text-base text-[#1f2a24] outline-none transition placeholder:text-[#9aa79f] focus:border-[#D4A017] focus:ring-2 focus:ring-[#D4A017]/30';

function Field({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-sm font-semibold text-[#1B4332]">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-xs text-rose-700">{hint}</span>}
    </label>
  );
}

function Section({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-3xl bg-white p-5 shadow-[0_2px_16px_rgba(15,42,31,0.06)] sm:p-6">
      <h2 className="mb-4 flex items-center gap-3 font-heading text-lg font-bold text-[#0f2a1f]">
        <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[#0f2a1f] text-sm text-[#F5E6C8]">{n}</span>
        {title}
      </h2>
      <div className="space-y-4">{children}</div>
    </section>
  );
}

function UploadCard({
  title, hint, badge, done, state, preview, onPick, t,
}: {
  title: string; hint: string; badge: string; done: boolean; state: 'idle' | 'uploading' | 'error'; preview?: string;
  onPick: (f: File) => void; t: (typeof T)['es'];
}) {
  return (
    <label className={`relative flex cursor-pointer items-center gap-4 rounded-2xl border-2 border-dashed p-4 transition ${done ? 'border-emerald-400 bg-emerald-50/60' : 'border-[#e3ddd0] bg-[#FAFAF7] hover:border-[#D4A017]'}`}>
      <input type="file" accept="image/*,application/pdf" className="sr-only" onChange={(e) => { const f = e.target.files?.[0]; if (f) onPick(f); e.target.value = ''; }} />
      <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white text-3xl shadow-sm">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {preview ? <img src={preview} alt="" className="h-full w-full object-cover" /> : done ? '✅' : '📷'}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-semibold text-[#0f2a1f]">{title}</span>
          <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${badge === t.required ? 'bg-[#0f2a1f] text-white' : 'bg-[#F5E6C8] text-[#1B4332]'}`}>{badge}</span>
        </div>
        <p className="mt-0.5 text-xs text-[#52796f]">{hint}</p>
        <p className={`mt-1.5 text-sm font-semibold ${done ? 'text-emerald-700' : state === 'error' ? 'text-rose-700' : 'text-[#b8860b]'}`}>
          {state === 'uploading' ? t.uploading : done ? `✓ ${t.uploaded} · ${t.change}` : t.take}
        </p>
      </div>
    </label>
  );
}

export default function GuestForm({ token }: { token: string }) {
  const [data, setData] = useState<Summary | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [lang, setLang] = useState<Lang>('es');
  const [f, setF] = useState<Record<string, string>>({ docType: 'cedula' });
  const [accept, setAccept] = useState(false);
  const [files, setFiles] = useState<Record<Kind, boolean>>({ doc: false, license: false, receipt: false });
  const [up, setUp] = useState<Record<Kind, 'idle' | 'uploading' | 'error'>>({ doc: 'idle', license: 'idle', receipt: 'idle' });
  const [previews, setPreviews] = useState<Partial<Record<Kind, string>>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const t = T[lang];

  useEffect(() => {
    fetch(`/api/registro/${encodeURIComponent(token)}`, { cache: 'no-store' })
      .then(async (res) => {
        if (!res.ok) throw new Error('nf');
        const d = (await res.json()) as Summary;
        setData(d);
        setLang(d.lang);
        setFiles(d.files);
        setDone(d.submitted);
        setF({ docType: 'cedula', fullName: d.customer, email: d.email, phone: d.phone, ...(d.checkin ?? {}) });
      })
      .catch(() => setNotFound(true));
  }, [token]);

  const set = (k: string) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setF((x) => ({ ...x, [k]: e.target.value }));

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
    const res = await fetch(`/api/registro/${encodeURIComponent(token)}/upload?kind=${kind}`, { method: 'POST', body }).catch(() => null);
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

  const under25 = data && /^\d{4}-\d{2}-\d{2}$/.test(f.birthDate || '') && ageAt(f.birthDate, data.start) < 25;
  const expired = data && /^\d{4}-\d{2}-\d{2}$/.test(f.licenseExpiry || '') && f.licenseExpiry < data.end;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (data?.uploads && (!files.doc || !files.license)) return setError(t.missingFiles);
    setBusy(true);
    const res = await fetch(`/api/registro/${encodeURIComponent(token)}`, {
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

  const first = (data?.customer || f.fullName || '').trim().split(/\s+/)[0] || '';

  return (
    <div className="min-h-screen bg-[#FAFAF7] pb-16">
      {/* Hero */}
      <header className="relative overflow-hidden bg-[#0f2a1f] px-5 pb-24 pt-6 text-white">
        <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-[#1B4332] opacity-60" />
        <div className="pointer-events-none absolute -bottom-24 -left-10 h-56 w-56 rounded-full bg-[#D4A017] opacity-10" />
        <div className="relative mx-auto flex max-w-xl items-center justify-between">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/LOGOSLOTH.png" alt="Sloth Rent a Car" className="h-10 w-auto" />
          <div className="flex rounded-full bg-white/10 p-1 text-xs font-semibold">
            {(['es', 'en'] as const).map((l) => (
              <button key={l} type="button" onClick={() => setLang(l)} className={`rounded-full px-3 py-1.5 transition ${lang === l ? 'bg-[#D4A017] text-[#0f2a1f]' : 'text-white/80'}`}>
                {l.toUpperCase()}
              </button>
            ))}
          </div>
        </div>
        {data && (
          <div className="relative mx-auto mt-8 max-w-xl">
            <h1 className="font-heading text-3xl font-bold leading-tight">{done ? t.doneTitle : `${t.hello(first)} 🦥`}</h1>
            <p className="mt-2 text-[15px] leading-relaxed text-white/80">{done ? t.doneText : t.intro}</p>
          </div>
        )}
      </header>

      <main className="relative mx-auto -mt-16 max-w-xl space-y-5 px-4">
        {!data && !notFound && <div className="rounded-3xl bg-white p-8 text-center text-[#52796f] shadow">{t.loading}</div>}
        {notFound && (
          <div className="space-y-4 rounded-3xl bg-white p-6 text-center shadow">
            <p className="text-4xl">🦥</p>
            <p className="text-[#1f2a24]">{t.notFound}</p>
            <a href={WHATSAPP} className="inline-block rounded-full bg-[#25D366] px-5 py-3 font-semibold text-white">💬 {t.whatsapp}</a>
          </div>
        )}

        {data && (
          <>
            {/* Booking card */}
            <div className="overflow-hidden rounded-3xl bg-white shadow-[0_8px_30px_rgba(15,42,31,0.12)]">
              {data.vehicle.image && (
                <div className="bg-[#f3f1ea]">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={data.vehicle.image} alt={data.vehicle.name} className="mx-auto h-44 w-full object-contain" />
                </div>
              )}
              <div className="p-5">
                <p className="text-xs font-bold uppercase tracking-widest text-[#52796f]">{t.yourBooking}</p>
                <p className="mt-1 font-heading text-xl font-bold text-[#0f2a1f]">
                  {data.vehicle.name} {data.vehicle.year ? <span className="font-normal text-[#52796f]">{data.vehicle.year}</span> : null}
                </p>
                <div className="mt-4 grid grid-cols-2 gap-3">
                  {[
                    [t.pickup, data.start, data.pickupTime],
                    [t.ret, data.end, data.returnTime],
                  ].map(([label, d, time]) => (
                    <div key={label} className="rounded-2xl bg-[#FAFAF7] p-3">
                      <p className="text-[11px] font-bold uppercase tracking-widest text-[#52796f]">{label}</p>
                      <p className="mt-0.5 font-semibold text-[#1B4332]">{fmtDate(d, lang)}</p>
                      {time && <p className="text-sm text-[#1f2a24]">🕒 {fmtTime(time, lang)}</p>}
                    </div>
                  ))}
                </div>
                {data.place && <p className="mt-3 text-sm text-[#1f2a24]">📍 <b>{t.place}:</b> {data.place}</p>}
              </div>
            </div>

            {done ? (
              <div className="space-y-3 rounded-3xl bg-white p-6 text-center shadow">
                <p className="text-5xl">✅</p>
                <a href={WHATSAPP} className="block rounded-full bg-[#25D366] px-5 py-3.5 font-semibold text-white">💬 {t.whatsapp}</a>
                <button type="button" onClick={() => setDone(false)} className="w-full rounded-full border border-[#0f2a1f] px-5 py-3 font-semibold text-[#0f2a1f]">{t.edit}</button>
              </div>
            ) : (
              <form onSubmit={submit} className="space-y-5">
                <Section n={1} title={t.s1}>
                  <Field label={t.fullName}><input required autoComplete="name" className={inputCls} value={f.fullName ?? ''} onChange={set('fullName')} /></Field>
                  <div className="grid grid-cols-[minmax(0,2fr)_minmax(0,3fr)] gap-3">
                    <Field label={t.docType}>
                      <select className={inputCls} value={f.docType} onChange={set('docType')}>
                        <option value="cedula">{t.cedula}</option>
                        <option value="pasaporte">{t.pasaporte}</option>
                        <option value="dimex">{t.dimex}</option>
                      </select>
                    </Field>
                    <Field label={t.docNumber}><input required className={inputCls} value={f.docNumber ?? ''} onChange={set('docNumber')} /></Field>
                  </div>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label={t.nationality}><input required autoComplete="country-name" className={inputCls} value={f.nationality ?? ''} onChange={set('nationality')} /></Field>
                    <Field label={t.birthDate} hint={under25 ? t.under25 : undefined}><input required type="date" autoComplete="bday" className={inputCls} value={f.birthDate ?? ''} onChange={set('birthDate')} /></Field>
                  </div>
                  <Field label={t.phone}><input required type="tel" autoComplete="tel" className={inputCls} value={f.phone ?? ''} onChange={set('phone')} /></Field>
                  <Field label={t.email}><input required type="email" autoComplete="email" className={inputCls} value={f.email ?? ''} onChange={set('email')} /></Field>
                  <Field label={t.address}><input className={inputCls} placeholder={t.addressPh} value={f.address ?? ''} onChange={set('address')} /></Field>
                  <Field label={t.flight}><input className={inputCls} placeholder={t.flightPh} value={f.flight ?? ''} onChange={set('flight')} /></Field>
                </Section>

                <Section n={2} title={t.s2}>
                  <Field label={t.licenseNumber}><input required className={inputCls} value={f.licenseNumber ?? ''} onChange={set('licenseNumber')} /></Field>
                  <div className="grid grid-cols-2 gap-3">
                    <Field label={t.licenseCountry}><input className={inputCls} value={f.licenseCountry ?? ''} onChange={set('licenseCountry')} /></Field>
                    <Field label={t.licenseExpiry} hint={expired ? t.licenseExpired : undefined}><input required type="date" className={inputCls} value={f.licenseExpiry ?? ''} onChange={set('licenseExpiry')} /></Field>
                  </div>
                </Section>

                {data.uploads && (
                  <Section n={3} title={t.s3}>
                    <UploadCard t={t} title={t.docPhoto} hint={t.docHint} badge={t.required} done={files.doc} state={up.doc} preview={previews.doc} onPick={(x) => upload('doc', x)} />
                    <UploadCard t={t} title={t.licensePhoto} hint={t.licenseHint} badge={t.required} done={files.license} state={up.license} preview={previews.license} onPick={(x) => upload('license', x)} />
                    <UploadCard t={t} title={t.receiptPhoto} hint={t.receiptHint} badge={t.optional} done={files.receipt} state={up.receipt} preview={previews.receipt} onPick={(x) => upload('receipt', x)} />
                    <p className="text-xs leading-relaxed text-[#52796f]">{t.privacy}</p>
                  </Section>
                )}

                <Section n={data.uploads ? 4 : 3} title={t.s4}>
                  <Field label={t.comments}><textarea rows={2} className={inputCls} value={f.comments ?? ''} onChange={set('comments')} /></Field>
                  <label className="flex items-start gap-3 rounded-2xl bg-[#FAFAF7] p-4">
                    <input type="checkbox" required checked={accept} onChange={(e) => setAccept(e.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[#D4A017]" />
                    <span className="text-sm leading-relaxed text-[#1f2a24]">{t.accept}</span>
                  </label>
                  <Field label={t.signature}>
                    <input required className={`${inputCls} font-heading text-xl italic`} value={f.signature ?? ''} onChange={set('signature')} />
                  </Field>
                  {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">⚠️ {error}</p>}
                  <button type="submit" disabled={busy || up.doc === 'uploading' || up.license === 'uploading' || up.receipt === 'uploading'} className="w-full rounded-full bg-[#D4A017] py-4 text-base font-bold text-[#0f2a1f] shadow-lg shadow-[#D4A017]/30 transition hover:brightness-105 disabled:opacity-60">
                    {busy ? t.sending : `${t.submit} →`}
                  </button>
                </Section>
              </form>
            )}

            <footer className="pt-2 text-center text-xs leading-relaxed text-[#52796f]">
              <p className="font-semibold text-[#1B4332]">Sloth Rent a Car 🦥🍃</p>
              <p>Turrialba, Ruta 10, Plaza Nuri · WhatsApp <a className="underline" href={WHATSAPP}>+506 7189 6080</a></p>
            </footer>
          </>
        )}
      </main>
    </div>
  );
}
