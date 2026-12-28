'use client';

import { Fragment, useCallback, useEffect, useMemo, useState } from 'react';
import { fleet, guestName } from '@/lib/panel/fleet';
import FinanceTab from './FinanceTab';
import NoticesSheet, { turnOffPush, useNotices } from './NoticesSheet';
import { IconAlert, IconBan, IconBell, IconCalendar, IconCar, IconChart, IconCheck, IconEye, IconFile, IconForm, IconIdCard, IconLink, IconList, IconMail, IconPin, IconReceipt, IconWallet } from './PanelIcons';
import { cn, formatCRC } from '@/lib/utils';
import type { Reservation } from '@/lib/panel/types';
import { buildQuotePdf, quoteTotals, type QuoteInput } from '@/lib/panel/quotePdf';
import {
  MONTHS,
  WEEKDAYS,
  addDays,
  monthDays,
  overlapDays,
  parse,
  rentalDays,
  todayCR,
  toISO,
} from '@/lib/panel/dates';

const API = '/panel/api/reservations';
const vehicleName = (slug: string) => fleet.find((v) => v.slug === slug)?.name ?? slug;
const priceOf = (slug: string) => fleet.find((v) => v.slug === slug)?.pricePerDayCRC ?? 0;
const active = (r: Reservation) => r.status !== 'cancelada';
const isRental = (r: Reservation) => r.kind === 'reserva' && active(r);
/** Calendar occupancy: pickup day through return day, inclusive. */
const occupies = (r: Reservation, day: string) => active(r) && r.start <= day && day <= r.end;
const overlaps = (r: Reservation, from: string, to: string) => active(r) && r.start <= to && from <= r.end;

const input =
  // 16px text on phones so iOS/Android don't zoom into fields
  'w-full rounded-xl border border-forest/15 bg-white px-3 py-2.5 text-base outline-none focus:border-forest focus:ring-2 focus:ring-forest/20 sm:py-2 sm:text-sm';
const labelCls = 'mb-1 block text-xs font-medium text-forest-muted';
const card = 'rounded-2xl bg-white p-4 shadow-sm sm:p-5';

type Draft = Omit<Reservation, 'id' | 'createdAt' | 'updatedAt' | 'email'> & { id?: string; createdAt?: string; email?: string };
interface PanelConfig { email: boolean; storage: string; uploads?: boolean }

function newDraft(vehicle = fleet[0].slug, start = todayCR()): Draft {
  const end = addDays(start, 2);
  return {
    vehicle,
    kind: 'reserva',
    status: 'pendiente',
    start,
    end,
    customer: '',
    phone: '',
    email: '',
    pickupTime: '09:00',
    returnTime: '09:00',
    lang: 'es',
    place: '',
    total: priceOf(vehicle) * 2,
    advance: priceOf(vehicle),
    guarantee: '',
    notes: '',
  };
}

function cellColor(r: Reservation): string {
  if (r.kind === 'bloqueo') return 'bg-gray-400 text-white';
  if (r.status === 'confirmada') return 'bg-forest text-white';
  return 'bg-amber text-forest-dark';
}

/* ------------------------------------------------------------------ */
/* Reservation form (modal)                                            */
/* ------------------------------------------------------------------ */
function ReservationForm({
  draft,
  all,
  config,
  onClose,
  onSaved,
}: {
  draft: Draft;
  all: Reservation[];
  config: PanelConfig | null;
  onClose: () => void;
  onSaved: (msg?: string) => void;
}) {
  const [f, setF] = useState<Draft>(draft);
  const [sendEmail, setSendEmail] = useState(!draft.id);
  const [sendForm, setSendForm] = useState(!draft.checkin && !draft.formSentAt);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [preview, setPreview] = useState<{ subject: string; html: string } | null>(null);
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setF((x) => ({ ...x, [k]: v }));

  const days = f.end >= f.start ? rentalDays(f.start, f.end) : 0;
  const conflicts = all.filter((r) => r.id !== f.id && r.vehicle === f.vehicle && overlaps(r, f.start, f.end));

  const recalc = () => {
    const total = priceOf(f.vehicle) * days;
    setF((x) => ({ ...x, total, advance: Math.round(total / 2) }));
  };

  const showPreview = async () => {
    setError('');
    const res = await fetch('/panel/api/email-preview', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...f, sendForm }) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return setError(data.error || 'No se pudo generar la vista previa.');
    setPreview(data);
  };

  const save = async () => {
    if (f.end < f.start) return setError('La devolución es antes del retiro.');
    if (
      conflicts.length &&
      !window.confirm(`Ese vehículo ya está ocupado en esas fechas (${conflicts.map((c) => c.customer || 'bloqueo').join(', ')}). ¿Guardar de todos modos?`)
    )
      return;
    setBusy(true);
    setError('');
    const wantsEmail = sendEmail && Boolean(f.email) && f.kind === 'reserva';
    const wantsForm = sendForm && f.kind === 'reserva' && f.status === 'confirmada' && !f.checkin;
    const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...f, sendEmail: wantsEmail, sendForm: wantsForm }) });
    setBusy(false);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return setError(data.error || 'No se pudo guardar.');
    if (!wantsEmail) return onSaved(wantsForm ? 'Reserva guardada. Ábrela para copiar o enviar por WhatsApp el enlace del formulario.' : 'Reserva guardada.');
    onSaved(data.emailStatus === 'sent' ? `Reserva guardada y correo enviado a ${f.email}.` : `Reserva guardada, pero el correo no se envió: ${data.emailStatus}`);
  };

  const remove = async () => {
    if (!f.id || !window.confirm('¿Borrar definitivamente esta reserva?')) return;
    setBusy(true);
    const res = await fetch(`${API}?id=${encodeURIComponent(f.id)}`, { method: 'DELETE' });
    setBusy(false);
    if (!res.ok) return setError('No se pudo borrar.');
    onSaved();
  };

  const bloqueo = f.kind === 'bloqueo';

  return (
    <div className="fixed inset-0 z-50 flex items-stretch justify-center bg-black/40 sm:items-start sm:overflow-y-auto sm:p-4" onClick={onClose}>
      <div className="flex w-full max-w-lg flex-col bg-white shadow-xl sm:mt-8 sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-forest/10 bg-white px-4 py-3 sm:rounded-t-2xl sm:px-5">
          <h3 className="font-heading text-lg font-semibold text-forest">{f.id ? 'Editar' : 'Nueva'} {bloqueo ? 'bloqueo' : 'reserva'}</h3>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="flex h-10 w-10 items-center justify-center rounded-full text-2xl leading-none text-gray-500 hover:bg-cream">×</button>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-4 sm:px-5">

        <div className="mb-3 flex gap-2 text-sm">
          {(['reserva', 'bloqueo'] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => set('kind', k)}
              className={cn('flex-1 rounded-xl border px-2 py-2.5', f.kind === k ? 'border-forest bg-forest text-white' : 'border-forest/20')}
            >
              {k === 'reserva' ? 'Reserva de cliente' : 'Bloqueo (taller / uso propio)'}
            </button>
          ))}
        </div>

        <div className="space-y-3">
          <div>
            <label className={labelCls}>Vehículo</label>
            <select className={input} value={f.vehicle} onChange={(e) => set('vehicle', e.target.value)}>
              {fleet.map((v) => <option key={v.slug} value={v.slug}>{v.name}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div><label className={labelCls}>Retiro</label><input type="date" className={input} value={f.start} onChange={(e) => set('start', e.target.value)} /></div>
            <div><label className={labelCls}>Devolución</label><input type="date" className={input} value={f.end} onChange={(e) => set('end', e.target.value)} /></div>
          </div>
          {!bloqueo && (
            <div className="grid grid-cols-2 gap-3">
              <div><label className={labelCls}>Hora de retiro</label><input type="time" className={input} value={f.pickupTime ?? ''} onChange={(e) => set('pickupTime', e.target.value)} /></div>
              <div><label className={labelCls}>Hora de devolución</label><input type="time" className={input} value={f.returnTime ?? ''} onChange={(e) => set('returnTime', e.target.value)} /></div>
            </div>
          )}
          {days > 0 && <p className="text-xs text-forest-muted">{days} día{days === 1 ? '' : 's'} de alquiler</p>}
          {conflicts.length > 0 && (
            <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
              <IconAlert className="inline h-4 w-4 align-[-3px]" /> Choca con: {conflicts.map((c) => `${c.customer || 'Bloqueo'} (${c.start} → ${c.end})`).join(', ')}
            </p>
          )}

          {!bloqueo && (
            <>
              <div>
                <label className={labelCls}>Estado</label>
                <select className={input} value={f.status} onChange={(e) => set('status', e.target.value as Reservation['status'])}>
                  <option value="pendiente">Pendiente (sin adelanto)</option>
                  <option value="confirmada">Confirmada</option>
                  <option value="cancelada">Cancelada</option>
                </select>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div><label className={labelCls}>Cliente</label><input className={input} value={f.customer} onChange={(e) => set('customer', e.target.value)} /></div>
                <div><label className={labelCls}>WhatsApp</label><input className={input} placeholder="+506 ..." value={f.phone} onChange={(e) => set('phone', e.target.value)} /></div>
              </div>
              <div><label className={labelCls}>Correo del huésped</label><input type="email" className={input} placeholder="cliente@correo.com" value={f.email ?? ''} onChange={(e) => set('email', e.target.value)} /></div>
              <div><label className={labelCls}>Lugar de entrega</label><input className={input} placeholder="Turrialba, Aeropuerto SJO..." value={f.place} onChange={(e) => set('place', e.target.value)} /></div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls}>Total (₡) <button type="button" onClick={recalc} className="ml-1 text-forest underline">calcular</button></label>
                  <input type="number" className={input} value={f.total || ''} onChange={(e) => set('total', Number(e.target.value))} />
                </div>
                <div><label className={labelCls}>Adelanto recibido (₡)</label><input type="number" className={input} value={f.advance || ''} onChange={(e) => set('advance', Number(e.target.value))} /></div>
              </div>
              <div>
                <label className={labelCls}>Garantía</label>
                <select className={input} value={f.guarantee} onChange={(e) => set('guarantee', e.target.value as Reservation['guarantee'])}>
                  <option value="">—</option>
                  <option value="tarjeta">Tarjeta de crédito</option>
                  <option value="efectivo">Efectivo</option>
                </select>
              </div>
            </>
          )}
          <div><label className={labelCls}>Notas</label><textarea rows={2} className={input} value={f.notes} onChange={(e) => set('notes', e.target.value)} /></div>
          {!bloqueo && (
            <label className={cn('flex items-start gap-2 text-sm', !f.email && 'opacity-50')}>
              <input type="checkbox" className="mt-1" checked={sendEmail} disabled={!f.email} onChange={(e) => setSendEmail(e.target.checked)} />
              <span>
                Enviar correo de confirmación al huésped al guardar
                {config && !config.email && <span className="block text-xs text-rose-700">El correo aún no está configurado en Vercel (RESEND_API_KEY y EMAIL_FROM).</span>}
              </span>
            </label>
          )}
          {!bloqueo && (
            <div className="flex items-center gap-2">
              <div className="flex rounded-lg bg-cream p-1 text-sm">
                {(['es', 'en'] as const).map((l) => (
                  <button key={l} type="button" onClick={() => set('lang', l)} className={cn('rounded-md px-3 py-1.5 font-medium', (f.lang ?? 'es') === l ? 'bg-forest text-white' : 'text-forest-muted')}>
                    {l === 'es' ? '🇨🇷 Español' : '🇺🇸 English'}
                  </button>
                ))}
              </div>
              <button type="button" onClick={showPreview} className="ml-auto rounded-lg border border-forest px-3 py-2 text-sm font-semibold text-forest"><IconEye className="inline h-4 w-4 align-[-3px]" /> Ver correo</button>
            </div>
          )}
          {!bloqueo && <GuestRegistration f={f} config={config} sendForm={sendForm} setSendForm={setSendForm} />}
        </div>

        {error && <p className="mt-3 text-sm text-rose-700">{error}</p>}
        {f.phone && (
          <a href={`https://wa.me/${f.phone.replace(/\D/g, '')}`} target="_blank" rel="noreferrer" className="mt-4 flex items-center justify-center rounded-xl bg-[#25D366] py-2.5 text-sm font-semibold text-white">
            Abrir WhatsApp del cliente
          </a>
        )}
        </div>

        {preview && (
          <div className="fixed inset-0 z-[60] flex flex-col bg-black/60 sm:p-6" onClick={() => setPreview(null)}>
            <div className="mx-auto flex h-full w-full max-w-2xl flex-col overflow-hidden bg-white sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center gap-2 border-b border-forest/10 px-4 py-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
                <p className="min-w-0 flex-1 truncate text-sm font-semibold text-forest-dark">{preview.subject}</p>
                <button type="button" onClick={() => setPreview(null)} className="rounded-full bg-cream px-3 py-1.5 text-sm font-medium">Cerrar</button>
              </div>
              <iframe title="Vista previa del correo" srcDoc={preview.html} className="w-full flex-1 border-0" sandbox="" />
            </div>
          </div>
        )}
        <div className="sticky bottom-0 flex gap-2 border-t border-forest/10 bg-white px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:rounded-b-2xl sm:px-5">
          <button type="button" disabled={busy} onClick={save} className="flex-1 rounded-xl bg-forest py-3 text-base font-semibold text-white hover:bg-forest-light disabled:opacity-50 sm:py-2.5 sm:text-sm">
            {busy ? 'Guardando…' : 'Guardar'}
          </button>
          {f.id && (
            <button type="button" disabled={busy} onClick={remove} className="rounded-xl border border-rose-200 px-4 text-sm text-rose-700">Borrar</button>
          )}
        </div>
      </div>
    </div>
  );
}

const DOC_LABELS: Record<string, string> = { doc: 'Cédula / pasaporte', license: 'Licencia', receipt: 'Comprobante de pago' };

/** Credenciales del cliente: fotos de cédula / licencia / comprobante, servidas solo por /panel/api/files (requiere sesión). */
function GuestDocs({ files, uploads }: { files: [string, string][]; uploads?: boolean }) {
  return (
    <div className="mt-3 rounded-lg border border-emerald-200 bg-white p-2">
      <p className="text-sm font-semibold text-forest-dark"><IconIdCard className="inline h-4 w-4 align-[-3px]" /> Credenciales</p>
      {files.length > 0 ? (
        <div className="mt-2 grid grid-cols-3 gap-2">
          {files.map(([kind, path]) => {
            const url = `/panel/api/files?path=${encodeURIComponent(path)}`;
            return (
              <a key={kind} href={url} target="_blank" rel="noreferrer" className="block overflow-hidden rounded-lg border border-emerald-200 bg-white text-center text-xs">
                {path.endsWith('.pdf') ? (
                  <div className="flex h-24 items-center justify-center text-forest-muted"><IconFile className="h-9 w-9" /></div>
                ) : (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={url} alt={DOC_LABELS[kind]} className="h-24 w-full object-cover" />
                )}
                <div className="truncate px-1 py-1">{DOC_LABELS[kind]}</div>
              </a>
            );
          })}
        </div>
      ) : uploads === false ? (
        <p className="mt-1 text-xs text-rose-700">
          No hay fotos: el sitio todavía no puede recibirlas porque falta conectar el almacenamiento privado (Vercel Blob) al proyecto sloth-rc. Mientras tanto el formulario se salta el paso de fotos. Una vez conectado, mande de nuevo el enlace del formulario para que el cliente las suba.
        </p>
      ) : (
        <p className="mt-1 text-xs text-forest-muted">El cliente no subió fotos de cédula ni licencia.</p>
      )}
    </div>
  );
}

function GuestRegistration({ f, config, sendForm, setSendForm }: { f: Draft; config: PanelConfig | null; sendForm: boolean; setSendForm: (v: boolean) => void }) {
  const [copied, setCopied] = useState(false);
  const link = f.formToken ? `${window.location.origin}/registro/${f.formToken}` : '';
  const c = f.checkin;
  const files = Object.entries(f.guestFiles ?? {}).filter(([, p]) => p) as [string, string][];

  if (c) {
    const rows: [string, string][] = [
      ['Nombre', c.fullName],
      [c.docType === 'pasaporte' ? 'Pasaporte' : c.docType === 'dimex' ? 'DIMEX' : 'Cédula', c.docNumber],
      ['Nacionalidad', c.nationality],
      ['Nacimiento', c.birthDate],
      ['Teléfono', c.phone],
      ['Correo', c.email],
      ['Hotel / dirección', c.address],
      ['Licencia', `${c.licenseNumber}${c.licenseCountry ? ` (${c.licenseCountry})` : ''} · vence ${c.licenseExpiry}`],
      ['Vuelo', c.flight],
      ['Comentarios', c.comments],
      ['Firma', c.signature],
    ];
    return (
      <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3">
        <p className="text-sm font-semibold text-emerald-800"><IconForm className="inline h-4 w-4 align-[-3px]" /> Registro recibido <IconCheck className="inline h-4 w-4 align-[-3px]" /> <span className="font-normal text-emerald-700">· {new Date(c.submittedAt).toLocaleString('es-CR', { dateStyle: 'medium', timeStyle: 'short' })}</span></p>
        <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
          {rows.filter(([, v]) => v).map(([k, v]) => (
            <Fragment key={k}><dt className="text-forest-muted">{k}</dt><dd className="break-words font-medium">{v}</dd></Fragment>
          ))}
        </dl>
        <GuestDocs files={files} uploads={config?.uploads} />
        {link && <button type="button" onClick={() => { navigator.clipboard?.writeText(link); setCopied(true); }} className="mt-2 text-xs text-forest underline">{copied ? 'Enlace copiado' : 'Copiar enlace del formulario (para que lo edite)'}</button>}
      </div>
    );
  }

  return (
    <div className="space-y-2 rounded-xl bg-cream p-3">
      <p className="text-sm font-semibold text-forest-dark"><IconForm className="inline h-4 w-4 align-[-3px]" /> Formulario de registro del cliente</p>
      {f.status !== 'confirmada' ? (
        <p className="text-xs text-forest-muted">Se activa cuando la reserva esté <b>Confirmada</b>. El cliente llena sus datos y sube su cédula y licencia.</p>
      ) : (
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={sendForm} onChange={(e) => setSendForm(e.target.checked)} />
          <span>Incluir el formulario de registro en el correo{f.formSentAt ? ` (ya se envió el ${new Date(f.formSentAt).toLocaleDateString('es-CR')})` : ''}</span>
        </label>
      )}
      {link && (
        <div className="flex gap-2">
          <button type="button" onClick={() => { navigator.clipboard?.writeText(link); setCopied(true); }} className="flex-1 rounded-lg border border-forest px-3 py-2 text-sm font-semibold text-forest">{copied ? <><IconCheck className="inline h-4 w-4 align-[-3px]" /> Copiado</> : <><IconLink className="inline h-4 w-4 align-[-3px]" /> Copiar enlace</>}</button>
          {f.phone && (
            <a
              href={`https://wa.me/${f.phone.replace(/\D/g, '')}?text=${encodeURIComponent(`${f.lang === 'en' ? `Hi ${f.customer.split(' ')[0]}! 🦥🍃 Please complete your booking registration here: ${link}` : `¡Hola ${f.customer.split(' ')[0]}! 🦥🍃 Para agilizar la entrega, complete su registro aquí: ${link}`}`)}`}
              target="_blank" rel="noreferrer"
              className="flex-1 rounded-lg bg-[#25D366] px-3 py-2 text-center text-sm font-semibold text-white"
            >Enviar por WhatsApp</a>
          )}
        </div>
      )}
      {link && <p className="text-xs text-forest-muted">Esperando que el cliente lo complete.</p>}
      {files.length > 0 && <GuestDocs files={files} uploads={config?.uploads} />}
    </div>
  );
}

const shortDate = (iso: string) =>
  parse(iso).toLocaleDateString('es-CR', { day: 'numeric', month: 'short', timeZone: 'UTC' });

function UpcomingRow({ r, date, today, onOpen }: { r: Reservation; date: string; today: string; onOpen: (r: Reservation) => void }) {
  return (
    <button type="button" onClick={() => onOpen(r)} className="flex w-full justify-between gap-2 py-2 text-left text-sm hover:text-forest">
      <span>{vehicleName(r.vehicle)} · {r.customer || '—'}</span>
      <span className="text-forest-muted">{date === today ? 'Hoy' : parse(date).toLocaleDateString('es-CR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })}</span>
    </button>
  );
}

function Stat({ title, value, sub }: { title: string; value: string; sub?: string }) {
  return (
    <div className={card}>
      <div className="text-xs font-medium uppercase tracking-wide text-forest-muted">{title}</div>
      <div className="mt-1 break-words font-heading text-xl font-bold text-forest sm:text-2xl">{value}</div>
      {sub && <div className="text-xs text-gray-500">{sub}</div>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Summary (today)                                                     */
/* ------------------------------------------------------------------ */
function TodaySummary({ all, onOpen }: { all: Reservation[]; onOpen: (r: Reservation) => void }) {
  const today = todayCR();
  const week = addDays(today, 7);
  const busyToday = fleet.filter((v) => all.some((r) => r.vehicle === v.slug && occupies(r, today)));
  const freeToday = fleet.filter((v) => !busyToday.includes(v));
  const pickups = all.filter((r) => isRental(r) && r.start >= today && r.start <= week).sort((a, b) => a.start.localeCompare(b.start));
  const returns = all.filter((r) => isRental(r) && r.end >= today && r.end <= week).sort((a, b) => a.end.localeCompare(b.end));

  return (
    <div className="grid gap-3 sm:gap-4 md:grid-cols-3">
      <div className={card}>
        <h3 className="mb-2 font-heading font-semibold text-forest">Hoy</h3>
        <p className="text-sm"><b className="text-forest">{freeToday.length}</b> disponibles · <b>{busyToday.length}</b> ocupados</p>
        <div className="mt-2 flex flex-wrap gap-1">
          {fleet.map((v) => (
            <span key={v.slug} className={cn('rounded-full px-2 py-0.5 text-xs', busyToday.includes(v) ? 'bg-rose-100 text-rose-800' : 'bg-emerald-100 text-emerald-800')}>
              {v.name}
            </span>
          ))}
        </div>
      </div>
      <div className={card}>
        <h3 className="mb-2 font-heading font-semibold text-forest">Entregas próximos 7 días</h3>
        {pickups.length ? pickups.map((r) => <UpcomingRow key={r.id} r={r} date={r.start} today={today} onOpen={onOpen} />) : <p className="text-sm text-gray-500">Ninguna</p>}
      </div>
      <div className={card}>
        <h3 className="mb-2 font-heading font-semibold text-forest">Devoluciones próximos 7 días</h3>
        {returns.length ? returns.map((r) => <UpcomingRow key={r.id} r={r} date={r.end} today={today} onOpen={onOpen} />) : <p className="text-sm text-gray-500">Ninguna</p>}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Calendar                                                            */
/* ------------------------------------------------------------------ */
const shortName = (name: string) => name.replace(/^(Toyota|Suzuki|Hyundai)\s+/, '');

function CalendarTab({ all, onNew, onOpen }: { all: Reservation[]; onNew: (vehicle: string, day: string) => void; onOpen: (r: Reservation) => void }) {
  const today = todayCR();
  // Phones get a 7-day view that fits the screen; larger screens get the whole month.
  const [mode, setMode] = useState<'semana' | 'mes'>(() => (typeof window !== 'undefined' && window.innerWidth < 768 ? 'semana' : 'mes'));
  const [anchor, setAnchor] = useState(today);

  const days =
    mode === 'semana'
      ? Array.from({ length: 7 }, (_, i) => addDays(anchor, i))
      : monthDays(Number(anchor.slice(0, 4)), Number(anchor.slice(5, 7)) - 1);
  const shift = (n: number) => {
    if (mode === 'semana') return setAnchor((a) => addDays(a, 7 * n));
    const d = parse(anchor);
    setAnchor(toISO(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + n, 1))));
  };
  const first = parse(days[0]);
  const last = parse(days[days.length - 1]);
  const title =
    mode === 'mes'
      ? `${MONTHS[first.getUTCMonth()]} ${first.getUTCFullYear()}`
      : `${first.getUTCDate()} ${MONTHS[first.getUTCMonth()].slice(0, 3)} – ${last.getUTCDate()} ${MONTHS[last.getUTCMonth()].slice(0, 3)}`;
  const week = mode === 'semana';

  return (
    <div className={cn(card, 'p-0')}>
      <div className="space-y-3 border-b border-forest/10 p-3 sm:p-4">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => shift(-1)} aria-label="Anterior" className="h-10 w-10 rounded-xl border border-forest/20 text-lg">‹</button>
          <h3 className="flex-1 text-center font-heading text-base font-semibold text-forest sm:text-lg">{title}</h3>
          <button type="button" onClick={() => shift(1)} aria-label="Siguiente" className="h-10 w-10 rounded-xl border border-forest/20 text-lg">›</button>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex rounded-xl bg-cream p-1 text-sm">
            {(['semana', 'mes'] as const).map((m) => (
              <button key={m} type="button" onClick={() => { setMode(m); setAnchor(m === 'mes' ? anchor.slice(0, 8) + '01' : today); }} className={cn('rounded-lg px-3 py-1.5 capitalize', mode === m ? 'bg-forest text-white' : 'text-forest')}>
                {m}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => setAnchor(mode === 'mes' ? today.slice(0, 8) + '01' : today)} className="rounded-xl px-3 py-1.5 text-sm font-medium text-forest underline">Hoy</button>
        </div>
        <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">
          <span className="flex items-center gap-1"><i className="h-3 w-3 rounded bg-forest" /> Confirmada</span>
          <span className="flex items-center gap-1"><i className="h-3 w-3 rounded bg-amber" /> Pendiente</span>
          <span className="flex items-center gap-1"><i className="h-3 w-3 rounded bg-gray-400" /> Bloqueado</span>
          <span className="flex items-center gap-1"><i className="h-3 w-3 rounded border border-emerald-200 bg-emerald-50" /> Libre</span>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className={cn('w-full border-collapse text-xs', week && 'table-fixed')}>
          <thead>
            <tr>
              <th className={cn('sticky left-0 z-10 bg-white p-2 text-left font-medium text-forest-muted', week ? 'w-20' : 'min-w-28')}>Vehículo</th>
              {days.map((d) => {
                const wd = parse(d).getUTCDay();
                return (
                  <th key={d} className={cn('p-1 text-center font-normal', !week && 'min-w-8', d === today && 'rounded-t-lg bg-amber-light/50', (wd === 0 || wd === 6) && 'text-forest-muted')}>
                    <div>{WEEKDAYS[wd]}</div>
                    <div className={cn('font-semibold', week && 'text-sm')}>{Number(d.slice(8))}</div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {fleet.map((v) => (
              <tr key={v.slug} className="border-t border-forest/5">
                <td className="sticky left-0 z-10 bg-white p-2 font-medium leading-tight text-forest">{week ? shortName(v.name) : v.name}</td>
                {days.map((d) => {
                  const r = all.find((x) => x.vehicle === v.slug && occupies(x, d));
                  const label = r && (r.start === d || (week && d === days[0])) ? (r.kind === 'bloqueo' ? <IconBan className="inline h-3.5 w-3.5" /> : (r.customer || '•').slice(0, week ? 4 : 3)) : '';
                  return (
                    <td key={d} className={cn('p-0.5', d === today && 'bg-amber-light/20')}>
                      {r ? (
                        <button
                          type="button"
                          title={`${r.kind === 'bloqueo' ? 'Bloqueado' : r.customer || 'Reserva'} · ${r.start} → ${r.end}${r.notes ? ` · ${r.notes}` : ''}`}
                          onClick={() => onOpen(r)}
                          className={cn('w-full truncate px-0.5 text-[10px] font-medium', week ? 'h-11' : 'h-8', cellColor(r), r.start === d && 'rounded-l-md', r.end === d && 'rounded-r-md opacity-70')}
                        >
                          {label}
                        </button>
                      ) : (
                        <button
                          type="button"
                          aria-label={`Reservar ${v.name} el ${d}`}
                          onClick={() => onNew(v.slug, d)}
                          className={cn('w-full rounded-md bg-emerald-50/60 active:bg-emerald-100', week ? 'h-11' : 'h-8')}
                        />
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="p-3 text-xs text-forest-muted sm:p-4">Toque un día libre para reservar, o una reserva para verla. El día de devolución se ve más claro.</p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Availability search                                                 */
/* ------------------------------------------------------------------ */
function VehicleCalendar({ all, onNew, onOpen }: { all: Reservation[]; onNew: (vehicle: string, day: string, end: string) => void; onOpen: (r: Reservation) => void }) {
  const today = todayCR();
  const [slug, setSlug] = useState(fleet[0].slug);
  const [ym, setYm] = useState(() => ({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) - 1 }));
  const shift = (n: number) => setYm(({ y, m }) => ({ y: y + Math.floor((m + n) / 12), m: (((m + n) % 12) + 12) % 12 }));
  const days = monthDays(ym.y, ym.m);
  const lead = parse(days[0]).getUTCDay();
  const mine = all.filter((r) => r.vehicle === slug);
  const busyDays = days.filter((d) => mine.some((r) => occupies(r, d))).length;
  return (
    <div className={card}>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <select className={cn(input, 'w-auto font-semibold text-forest')} value={slug} onChange={(e) => setSlug(e.target.value)}>
          {fleet.map((v) => <option key={v.slug} value={v.slug}>{v.name}</option>)}
        </select>
        <button type="button" onClick={() => shift(-1)} className="rounded-lg border border-forest/20 px-3 py-1.5">‹</button>
        <span className="min-w-36 text-center font-heading font-semibold text-forest">{MONTHS[ym.m]} {ym.y}</span>
        <button type="button" onClick={() => shift(1)} className="rounded-lg border border-forest/20 px-3 py-1.5">›</button>
        <span className="ml-auto text-sm text-forest-muted">{busyDays} de {days.length} días ocupados</span>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-xs">
        {['D', 'L', 'K', 'M', 'J', 'V', 'S'].map((w) => <div key={w} className="py-1 font-medium text-forest-muted">{w}</div>)}
        {Array.from({ length: lead }, (_, i) => <div key={`e${i}`} />)}
        {days.map((d) => {
          const r = mine.find((x) => occupies(x, d));
          return (
            <button
              key={d}
              type="button"
              onClick={() => (r ? onOpen(r) : onNew(slug, d, addDays(d, 2)))}
              title={r ? `${r.kind === 'bloqueo' ? 'Bloqueado' : r.customer || 'Reserva'} · ${r.start} → ${r.end}` : 'Disponible'}
              className={cn(
                'flex aspect-square flex-col items-center justify-center rounded-lg text-sm',
                r ? cellColor(r) : 'bg-emerald-50 text-emerald-900 hover:bg-emerald-100',
                d === today && 'ring-2 ring-amber',
              )}
            >
              <span className="font-semibold">{Number(d.slice(8))}</span>
              {r && <span className="w-full truncate px-0.5 text-[9px] leading-tight">{r.kind === 'bloqueo' ? 'Bloq.' : r.customer}</span>}
            </button>
          );
        })}
      </div>
      <p className="mt-3 text-xs text-forest-muted">Verde claro = disponible. Toque un día libre para reservar ese vehículo.</p>
    </div>
  );
}

function AvailabilityTab({ all, onNew, onOpen }: { all: Reservation[]; onNew: (vehicle: string, day: string, end: string) => void; onOpen: (r: Reservation) => void }) {
  const [from, setFrom] = useState(todayCR());
  const [to, setTo] = useState(addDays(todayCR(), 2));
  return (
    <div className="space-y-6">
    <VehicleCalendar all={all} onNew={onNew} onOpen={onOpen} />
    <div className={card}>
      <h3 className="mb-3 font-heading font-semibold text-forest">Buscar por fechas</h3>
      <div className="flex flex-wrap items-end gap-3">
        <div><label className={labelCls}>Desde</label><input type="date" className={input} value={from} onChange={(e) => setFrom(e.target.value)} /></div>
        <div><label className={labelCls}>Hasta</label><input type="date" className={input} value={to} onChange={(e) => setTo(e.target.value)} /></div>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {fleet.map((v) => {
          const hits = all.filter((r) => r.vehicle === v.slug && overlaps(r, from, to));
          const free = hits.length === 0;
          return (
            <div key={v.slug} className={cn('rounded-xl border p-3', free ? 'border-emerald-200 bg-emerald-50' : 'border-rose-200 bg-rose-50')}>
              <div className="flex items-center justify-between">
                <b className="text-forest">{v.name}</b>
                <span className={cn('text-xs font-semibold', free ? 'text-emerald-700' : 'text-rose-700')}>{free ? 'Disponible' : 'Ocupado'}</span>
              </div>
              <div className="text-xs text-gray-600">{v.passengers} pasajeros · {formatCRC(v.pricePerDayCRC)}/día</div>
              {hits.map((r) => (
                <div key={r.id} className="mt-1 text-xs text-rose-700">{r.kind === 'bloqueo' ? 'Bloqueado' : r.customer || 'Reserva'}: {r.start} → {r.end}</div>
              ))}
              {free && (
                <button type="button" onClick={() => onNew(v.slug, from, to)} className="mt-2 text-xs font-medium text-forest underline">Reservar estas fechas</button>
              )}
            </div>
          );
        })}
      </div>
    </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Reservations list                                                   */
/* ------------------------------------------------------------------ */
function ListTab({ all, onOpen }: { all: Reservation[]; onOpen: (r: Reservation) => void }) {
  const [q, setQ] = useState('');
  const [scope, setScope] = useState<'proximas' | 'pasadas' | 'todas'>('proximas');
  const today = todayCR();
  const rows = useMemo(() => {
    const term = q.toLowerCase();
    return all
      .filter((r) => (scope === 'todas' ? true : scope === 'proximas' ? r.end >= today : r.end < today))
      .filter((r) => !term || `${r.customer} ${r.phone} ${vehicleName(r.vehicle)} ${r.place} ${r.notes}`.toLowerCase().includes(term))
      .sort((a, b) => (scope === 'pasadas' ? b.start.localeCompare(a.start) : a.start.localeCompare(b.start)));
  }, [all, q, scope, today]);

  const badge = (r: Reservation) =>
    r.kind === 'bloqueo'
      ? ['Bloqueo', 'bg-gray-200 text-gray-700']
      : r.status === 'confirmada'
        ? ['Confirmada', 'bg-emerald-100 text-emerald-800']
        : r.status === 'cancelada'
          ? ['Cancelada', 'bg-rose-100 text-rose-800']
          : ['Pendiente', 'bg-amber-100 text-amber-800'];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <input className={cn(input, 'sm:max-w-xs')} placeholder="Buscar cliente, teléfono, vehículo…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className={cn(input, 'w-auto')} value={scope} onChange={(e) => setScope(e.target.value as typeof scope)}>
          <option value="proximas">Actuales y próximas</option>
          <option value="pasadas">Pasadas</option>
          <option value="todas">Todas</option>
        </select>
      </div>
      <div className="space-y-2 md:hidden">
        {rows.map((r) => {
          const [txt, cls] = badge(r);
          return (
            <button key={r.id} type="button" onClick={() => onOpen(r)} className="block w-full rounded-2xl bg-white p-4 text-left shadow-sm active:bg-cream">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="truncate font-semibold text-forest">{r.kind === 'bloqueo' ? 'Bloqueo' : r.customer || 'Sin nombre'}</div>
                  <div className="text-sm text-gray-600">{vehicleName(r.vehicle)}{r.checkin ? ' · Registro listo' : r.formToken ? ' · Registro pendiente' : ''}{r.guestFiles?.doc || r.guestFiles?.license ? <> · <IconIdCard className="inline h-4 w-4 align-[-3px]" /></> : ''}</div>
                </div>
                <span className={cn('shrink-0 rounded-full px-2 py-0.5 text-xs', cls)}>{txt}</span>
              </div>
              <div className="mt-2 flex items-center justify-between text-sm">
                <span>{shortDate(r.start)} → {shortDate(r.end)} · {rentalDays(r.start, r.end)} d</span>
                {r.total > 0 && <b className="text-forest">{formatCRC(r.total)}</b>}
              </div>
              {r.place && <div className="mt-1 flex items-center gap-1 text-xs text-gray-500"><IconPin className="h-3.5 w-3.5" /> {r.place}</div>}
            </button>
          );
        })}
        {rows.length === 0 && <p className="rounded-2xl bg-white p-6 text-center text-sm text-gray-500 shadow-sm">No hay reservas.</p>}
      </div>
      <div className="hidden overflow-x-auto rounded-2xl bg-white shadow-sm md:block">
        <table className="w-full text-sm">
          <thead className="bg-sand-light text-left text-xs text-forest-muted">
            <tr>
              <th className="p-3">Fechas</th><th className="p-3">Vehículo</th><th className="p-3">Cliente</th><th className="p-3">Entrega</th>
              <th className="p-3 text-right">Total</th><th className="p-3 text-right">Adelanto</th><th className="p-3">Estado</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => {
              const [txt, cls] = badge(r);
              return (
                <tr key={r.id} onClick={() => onOpen(r)} className="cursor-pointer border-t border-forest/5 hover:bg-cream">
                  <td className="whitespace-nowrap p-3">{r.start} → {r.end}<div className="text-xs text-gray-500">{rentalDays(r.start, r.end)} días</div></td>
                  <td className="p-3">{vehicleName(r.vehicle)}</td>
                  <td className="p-3">{r.customer || '—'}<div className="text-xs text-gray-500">{r.phone}</div></td>
                  <td className="p-3">{r.place || '—'}</td>
                  <td className="p-3 text-right">{r.total ? formatCRC(r.total) : '—'}</td>
                  <td className="p-3 text-right">{r.advance ? formatCRC(r.advance) : '—'}</td>
                  <td className="p-3"><span className={cn('rounded-full px-2 py-0.5 text-xs', cls)}>{txt}</span></td>
                </tr>
              );
            })}
            {rows.length === 0 && (
              <tr><td colSpan={7} className="p-6 text-center text-gray-500">No hay reservas.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Statistics                                                          */
/* ------------------------------------------------------------------ */
type Period = 'semana' | 'mes' | 'año';

function periodRange(period: Period, offset: number): { from: string; to: string; label: string } {
  const t = parse(todayCR());
  if (period === 'semana') {
    const monday = new Date(t);
    monday.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7) + offset * 7);
    const from = toISO(monday);
    const to = addDays(from, 6);
    const fmt = (s: string) => parse(s).toLocaleDateString('es-CR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
    return { from, to, label: `Semana ${fmt(from)} – ${fmt(to)}` };
  }
  if (period === 'mes') {
    const d = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + offset, 1));
    const days = monthDays(d.getUTCFullYear(), d.getUTCMonth());
    return { from: days[0], to: days[days.length - 1], label: `${MONTHS[d.getUTCMonth()]} ${d.getUTCFullYear()}` };
  }
  const y = t.getUTCFullYear() + offset;
  return { from: `${y}-01-01`, to: `${y}-12-31`, label: String(y) };
}

function StatsTab({ all }: { all: Reservation[] }) {
  const [period, setPeriod] = useState<Period>('mes');
  const [offset, setOffset] = useState(0);
  const { from, to, label } = periodRange(period, offset);
  const totalDays = rentalDays(from, to) + 1;

  const rentals = all.filter(isRental);
  // Rentals that start in the period (count + income attributed to pickup date)
  const started = rentals.filter((r) => r.start >= from && r.start <= to);
  const confirmed = started.filter((r) => r.status === 'confirmada');
  const income = started.reduce((s, r) => s + (r.total || 0), 0);
  const incomeConfirmed = confirmed.reduce((s, r) => s + (r.total || 0), 0);
  const cancelled = all.filter((r) => r.kind === 'reserva' && r.status === 'cancelada' && r.start >= from && r.start <= to).length;
  const rentedDays = rentals.reduce((s, r) => s + overlapDays(r.start, r.end, from, to), 0);
  const occupancy = rentedDays / (fleet.length * totalDays);

  const perVehicle = fleet.map((v) => {
    const vr = rentals.filter((r) => r.vehicle === v.slug);
    const days = vr.reduce((s, r) => s + overlapDays(r.start, r.end, from, to), 0);
    const st = vr.filter((r) => r.start >= from && r.start <= to);
    return { v, count: st.length, days, income: st.reduce((s, r) => s + (r.total || 0), 0), occ: days / totalDays };
  });

  // Monthly bars for the selected year (only in year view)
  const year = Number(from.slice(0, 4));
  const monthly = MONTHS.map((m, i) => {
    const mf = toISO(new Date(Date.UTC(year, i, 1)));
    const mt = toISO(new Date(Date.UTC(year, i + 1, 0)));
    const st = rentals.filter((r) => r.start >= mf && r.start <= mt);
    return { m: m.slice(0, 3), count: st.length, income: st.reduce((s, r) => s + (r.total || 0), 0) };
  });
  const maxIncome = Math.max(1, ...monthly.map((x) => x.income));

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <div className="grid grid-cols-3 rounded-xl bg-white p-1 shadow-sm sm:flex">
          {(['semana', 'mes', 'año'] as const).map((p) => (
            <button key={p} type="button" onClick={() => { setPeriod(p); setOffset(0); }} className={cn('rounded-lg px-3 py-2 text-sm capitalize sm:py-1.5', period === p ? 'bg-forest text-white' : 'text-forest')}>
              {p}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setOffset((o) => o - 1)} aria-label="Anterior" className="h-10 w-10 rounded-xl border border-forest/20 bg-white">‹</button>
          <span className="flex-1 text-center font-heading font-semibold text-forest sm:min-w-44">{label}</span>
          <button type="button" onClick={() => setOffset((o) => o + 1)} aria-label="Siguiente" className="h-10 w-10 rounded-xl border border-forest/20 bg-white">›</button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
        <Stat title="Alquileres" value={String(started.length)} sub={`${confirmed.length} confirmados · ${cancelled} cancelados`} />
        <Stat title="Días alquilados" value={String(rentedDays)} sub={`de ${fleet.length * totalDays} días-vehículo`} />
        <Stat title="Ocupación" value={`${Math.round(occupancy * 100)}%`} />
        <Stat title="Ingresos" value={formatCRC(income)} sub={`Confirmados: ${formatCRC(incomeConfirmed)}`} />
      </div>

      <div className="space-y-2 md:hidden">
        {perVehicle.map(({ v, count, days, income: inc, occ }) => (
          <div key={v.slug} className="rounded-2xl bg-white p-4 shadow-sm">
            <div className="flex items-center justify-between">
              <b className="text-forest">{v.name}</b>
              <span className="text-sm font-semibold">{formatCRC(inc)}</span>
            </div>
            <div className="mt-2 flex items-center gap-2">
              <div className="h-2 flex-1 overflow-hidden rounded-full bg-forest/10"><div className="h-full bg-forest" style={{ width: `${Math.min(100, occ * 100)}%` }} /></div>
              <span className="w-10 text-right text-xs">{Math.round(occ * 100)}%</span>
            </div>
            <div className="mt-1 text-xs text-gray-500">{count} alquiler{count === 1 ? '' : 'es'} · {days} días</div>
          </div>
        ))}
      </div>
      <div className="hidden overflow-x-auto rounded-2xl bg-white shadow-sm md:block">
        <table className="w-full text-sm">
          <thead className="bg-sand-light text-left text-xs text-forest-muted">
            <tr><th className="p-3">Vehículo</th><th className="p-3 text-right">Alquileres</th><th className="p-3 text-right">Días</th><th className="p-3">Ocupación</th><th className="p-3 text-right">Ingresos</th></tr>
          </thead>
          <tbody>
            {perVehicle.map(({ v, count, days, income: inc, occ }) => (
              <tr key={v.slug} className="border-t border-forest/5">
                <td className="p-3 font-medium text-forest">{v.name}</td>
                <td className="p-3 text-right">{count}</td>
                <td className="p-3 text-right">{days}</td>
                <td className="p-3">
                  <div className="flex items-center gap-2">
                    <div className="h-2 w-24 overflow-hidden rounded-full bg-forest/10"><div className="h-full bg-forest" style={{ width: `${Math.min(100, occ * 100)}%` }} /></div>
                    <span className="text-xs">{Math.round(occ * 100)}%</span>
                  </div>
                </td>
                <td className="p-3 text-right">{formatCRC(inc)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {period === 'año' && (
        <div className={card}>
          <h3 className="mb-3 font-heading font-semibold text-forest">Ingresos por mes</h3>
          <div className="flex h-40 items-end gap-2">
            {monthly.map((x) => (
              <div key={x.m} className="flex flex-1 flex-col items-center gap-1" title={`${x.count} alquileres · ${formatCRC(x.income)}`}>
                <div className="w-full rounded-t bg-forest" style={{ height: `${(x.income / maxIncome) * 120}px` }} />
                <span className="text-[10px] text-forest-muted">{x.m}</span>
              </div>
            ))}
          </div>
        </div>
      )}
      <p className="text-xs text-forest-muted">Los alquileres e ingresos se cuentan por fecha de retiro. Los días alquilados y la ocupación cuentan solo los días dentro del periodo. No incluye canceladas ni bloqueos.</p>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Quotes (PDF + email)                                                */
/* ------------------------------------------------------------------ */
const ZERO_DEDUCTIBLE_USD = 15;

function useRate(): number | null {
  const [rate, setRate] = useState<number | null>(null);
  useEffect(() => {
    fetch('/api/exchange-rate')
      .then((r) => r.json())
      .then((d) => Number(d?.rate) > 0 && setRate(Number(d.rate)))
      .catch(() => {});
  }, []);
  return rate;
}

function QuoteTab({ config, onBook }: { config: PanelConfig | null; onBook: (d: Draft) => void }) {
  const rate = useRate();
  const today = todayCR();
  const [q, setQ] = useState({
    customer: '', phone: '', email: '', slug: fleet[0].slug, start: addDays(today, 1), end: addDays(today, 3),
    price: '', zero: false, place: '', deliveryFee: '', discount: '', notes: '',
  });
  const [busy, setBusy] = useState<'' | 'pdf' | 'mail'>('');
  const [msg, setMsg] = useState('');
  const set = <K extends keyof typeof q>(k: K, v: (typeof q)[K]) => setQ((x) => ({ ...x, [k]: v }));

  const unit = fleet.find((v) => v.slug === q.slug)!;
  const vehicle = { ...unit, name: guestName(unit) }; // guests never see the internal unit name
  const days = q.end > q.start ? rentalDays(q.start, q.end) : 1;
  const input_: QuoteInput = {
    number: `SL-${today.replace(/-/g, '').slice(2)}-${(q.customer.trim().split(/\s+/)[0] || 'CLI').slice(0, 4).toUpperCase()}`,
    date: today, validDays: 7, customer: q.customer, phone: q.phone, email: q.email, vehicle,
    start: q.start, end: q.end, days, pricePerDay: Number(q.price) > 0 ? Number(q.price) : vehicle.pricePerDayCRC,
    zeroDeductible: q.zero, zeroDeductibleUSDPerDay: ZERO_DEDUCTIBLE_USD, rate,
    deliveryPlace: q.place, deliveryFee: Number(q.deliveryFee) || 0, discount: Number(q.discount) || 0, notes: q.notes,
  };
  const t = quoteTotals(input_);
  const filename = `Cotizacion-Sloth-${input_.number}.pdf`;
  const summaryEs = `${vehicle.name}, ${days} día${days === 1 ? '' : 's'} (${q.start} al ${q.end}). Total ${formatCRC(t.total)}, adelanto ${formatCRC(t.advance)}.`;
  const summaryEn = `${vehicle.name}, ${days} day${days === 1 ? '' : 's'} (${q.start} to ${q.end}). Total ${formatCRC(t.total)}, deposit ${formatCRC(t.advance)}.`;

  const download = async () => {
    setBusy('pdf');
    const doc = await buildQuotePdf(input_);
    doc.save(filename);
    setBusy('');
  };
  const email = async () => {
    setMsg('');
    setBusy('mail');
    const doc = await buildQuotePdf(input_);
    const pdfBase64 = (doc.output('datauristring') as string).split(',')[1];
    const res = await fetch('/panel/api/quote-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to: q.email, name: q.customer, pdfBase64, filename, summaryEs, summaryEn }),
    });
    const data = await res.json().catch(() => ({}));
    setBusy('');
    setMsg(res.ok ? `Cotización enviada a ${q.email}` : data.error || 'No se pudo enviar');
  };
  const whatsapp = () => {
    const text = `🦥🍃 Cotización Sloth Rent a Car\n${summaryEs}\n\n${summaryEn}`;
    const digits = q.phone.replace(/\D/g, '');
    window.open(`https://wa.me/${digits}?text=${encodeURIComponent(text)}`, '_blank');
  };

  return (
    <div className="grid gap-4 pb-20 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)] lg:gap-6 lg:pb-0">
      <div className={cn(card, 'space-y-3')}>
        <h3 className="font-heading font-semibold text-forest">Nueva cotización</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <div><label className={labelCls}>Cliente</label><input className={input} value={q.customer} onChange={(e) => set('customer', e.target.value)} /></div>
          <div><label className={labelCls}>WhatsApp</label><input className={input} placeholder="+506 ..." value={q.phone} onChange={(e) => set('phone', e.target.value)} /></div>
          <div><label className={labelCls}>Correo</label><input type="email" className={input} value={q.email} onChange={(e) => set('email', e.target.value)} /></div>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="col-span-2 sm:col-span-1">
            <label className={labelCls}>Vehículo</label>
            <select className={input} value={q.slug} onChange={(e) => set('slug', e.target.value)}>
              {fleet.map((v) => <option key={v.slug} value={v.slug}>{v.name} — {formatCRC(v.pricePerDayCRC)}/día</option>)}
            </select>
          </div>
          <div><label className={labelCls}>Retiro</label><input type="date" className={input} value={q.start} onChange={(e) => set('start', e.target.value)} /></div>
          <div><label className={labelCls}>Devolución</label><input type="date" className={input} value={q.end} onChange={(e) => set('end', e.target.value)} /></div>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <div className="col-span-2 sm:col-span-1"><label className={labelCls}>Precio/día especial (₡)</label><input type="number" className={input} placeholder={String(vehicle.pricePerDayCRC)} value={q.price} onChange={(e) => set('price', e.target.value)} /></div>
          <div><label className={labelCls}>Cargo de entrega (₡)</label><input type="number" className={input} value={q.deliveryFee} onChange={(e) => set('deliveryFee', e.target.value)} /></div>
          <div><label className={labelCls}>Descuento (₡)</label><input type="number" className={input} value={q.discount} onChange={(e) => set('discount', e.target.value)} /></div>
        </div>
        <div><label className={labelCls}>Lugar de entrega</label><input className={input} placeholder="Turrialba, Aeropuerto SJO..." value={q.place} onChange={(e) => set('place', e.target.value)} /></div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={q.zero} onChange={(e) => set('zero', e.target.checked)} /> Deducible cero (${ZERO_DEDUCTIBLE_USD}/día)
        </label>
        <div><label className={labelCls}>Notas para el cliente (opcional)</label><textarea rows={2} className={input} value={q.notes} onChange={(e) => set('notes', e.target.value)} /></div>
      </div>

      <div className={cn(card, 'space-y-3 self-start')}>
        <h3 className="font-heading font-semibold text-forest">Resumen</h3>
        <div className="space-y-1 text-sm">
          <div className="flex justify-between"><span>{vehicle.name} · {days} día{days === 1 ? '' : 's'}</span><b>{formatCRC(t.rental)}</b></div>
          {q.zero && <div className="flex justify-between"><span>Deducible cero</span><b>{rate ? formatCRC(t.zdCRC) : `$${t.zdUSD}`}</b></div>}
          {input_.deliveryFee > 0 && <div className="flex justify-between"><span>Entrega</span><b>{formatCRC(input_.deliveryFee)}</b></div>}
          {input_.discount > 0 && <div className="flex justify-between"><span>Descuento</span><b>- {formatCRC(input_.discount)}</b></div>}
          <div className="flex justify-between border-t border-forest/10 pt-2 text-base"><span>Total</span><b className="text-forest">{formatCRC(t.total)}{t.pendingUSD ? ` + $${t.pendingUSD}` : ''}</b></div>
          <div className="flex justify-between text-forest-muted"><span>Adelanto 50%</span><span>{formatCRC(t.advance)}</span></div>
        </div>
        <button type="button" onClick={download} disabled={!!busy} className="w-full rounded-lg bg-forest py-2.5 text-sm font-semibold text-white hover:bg-forest-light disabled:opacity-50">
          {busy === 'pdf' ? 'Generando…' : '⬇️ Descargar PDF'}
        </button>
        <button type="button" onClick={email} disabled={!!busy || !q.email} className="w-full rounded-lg border border-forest py-2.5 text-sm font-semibold text-forest disabled:opacity-40">
          {busy === 'mail' ? 'Enviando…' : <><IconMail className="inline h-4 w-4 align-[-3px]" /> Enviar PDF por correo</>}
        </button>
        {config && !config.email && <p className="text-xs text-rose-700">El envío por correo necesita RESEND_API_KEY y EMAIL_FROM en Vercel.</p>}
        <button type="button" onClick={whatsapp} disabled={!q.phone} className="w-full rounded-lg bg-[#25D366] py-2.5 text-sm font-semibold text-white disabled:opacity-40">
          WhatsApp con el resumen
        </button>
        <button
          type="button"
          onClick={() =>
            onBook({ ...newDraft(q.slug, q.start), end: q.end, customer: q.customer, phone: q.phone, email: q.email, place: q.place, total: t.total, advance: 0 })
          }
          className="w-full text-sm text-forest underline"
        >
          Convertir en reserva
        </button>
        {msg && <p className="text-sm">{msg}</p>}
      </div>

      {/* Phone: total + PDF always at hand */}
      <div className="fixed inset-x-0 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-20 flex items-center gap-3 border-t border-forest/10 bg-white px-4 py-2.5 shadow-[0_-2px_10px_rgba(0,0,0,0.06)] lg:hidden">
        <div className="flex-1">
          <div className="text-xs text-forest-muted">Total · {days} día{days === 1 ? '' : 's'}</div>
          <div className="font-heading text-lg font-bold text-forest">{formatCRC(t.total)}{t.pendingUSD ? ` + $${t.pendingUSD}` : ''}</div>
        </div>
        <button type="button" onClick={download} disabled={!!busy} className="rounded-xl bg-forest px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">
          {busy === 'pdf' ? '…' : '⬇️ PDF'}
        </button>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Shell                                                               */
/* ------------------------------------------------------------------ */
const TABS = [
  { id: 'calendario', label: 'Calendario', short: 'Agenda', Icon: IconCalendar },
  { id: 'disponibilidad', label: 'Por vehículo', short: 'Carros', Icon: IconCar },
  { id: 'reservas', label: 'Reservas', short: 'Reservas', Icon: IconList },
  { id: 'cotizar', label: 'Cotizar', short: 'Cotizar', Icon: IconReceipt },
  { id: 'estadisticas', label: 'Estadísticas', short: 'Datos', Icon: IconChart },
  { id: 'finanzas', label: 'Finanzas', short: 'Caja', Icon: IconWallet },
] as const;

export default function AdminPanel() {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('calendario');
  const [all, setAll] = useState<Reservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [config, setConfig] = useState<PanelConfig | null>(null);
  const [toast, setToast] = useState('');
  const [bell, setBell] = useState<{ seen: string } | null>(null);
  const [target, setTarget] = useState<string | null>(null); // notice being opened
  const [financeMonth, setFinanceMonth] = useState<string>();
  const { notices, publicKey, unread, seen, load: loadNotices, markSeen } = useNotices();

  useEffect(() => {
    fetch('/panel/api/config', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then(setConfig)
      .catch(() => {});
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await fetch(API, { cache: 'no-store' });
      if (res.status === 401) {
        window.location.replace('/panel/login');
        return;
      }
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
      setAll(data.reservations);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron cargar las reservas.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch from the server
    load();
    const t = setInterval(load, 60_000);
    return () => clearInterval(t);
  }, [load]);

  // A tapped notification opens the panel with the place in the address, or
  // sends it here when the panel was already open.
  useEffect(() => {
    if (window.location.search) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the address is only known in the browser
      setTarget(window.location.href);
      window.history.replaceState(null, '', '/panel');
    }
    if (!('serviceWorker' in navigator)) return;
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type !== 'open') return;
      setLoading(true);
      load();
      loadNotices();
      setTarget(String(e.data.url));
    };
    navigator.serviceWorker.addEventListener('message', onMessage);
    return () => navigator.serviceWorker.removeEventListener('message', onMessage);
  }, [load, loadNotices]);

  useEffect(() => {
    if (!target || loading) return;
    const q = new URL(target, window.location.origin).searchParams;
    const r = all.find((x) => x.id === q.get('reserva'));
    /* eslint-disable react-hooks/set-state-in-effect -- waits for the reservations before opening one */
    setTarget(null);
    setBell(null);
    if (q.get('tab') === 'finanzas') {
      setFinanceMonth(q.get('mes') ?? undefined);
      setDraft(null);
      setTab('finanzas');
    }
    if (r) setDraft(r);
    else if (q.get('reserva')) setToast('Esa reserva ya no existe.');
    /* eslint-enable react-hooks/set-state-in-effect */
  }, [target, loading, all]);

  const openBell = () => {
    setBell({ seen });
    markSeen();
  };

  const logout = async () => {
    await turnOffPush().catch(() => {});
    await fetch('/panel/api/logout', { method: 'POST' }).catch(() => {});
    window.location.replace('/panel/login');
  };

  const openNew = (vehicle?: string, start?: string, end?: string) => {
    const d = newDraft(vehicle, start);
    if (end && end >= d.start) {
      const days = rentalDays(d.start, end);
      d.end = end;
      d.total = priceOf(d.vehicle) * days;
      d.advance = Math.round(d.total / 2);
    }
    setDraft(d);
  };

  const current = TABS.find((t) => t.id === tab)!;

  return (
    <div className="min-h-screen bg-cream pb-24 md:pb-0">
      <header className="sticky top-0 z-30 bg-forest-dark text-white shadow-md md:static md:shadow-none">
        <div className="mx-auto flex max-w-7xl items-center gap-2 px-4 py-3 md:gap-4 md:py-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/panel/badge.png" alt="Sloth Rent a Car" className="h-8 w-8 shrink-0 md:hidden" />
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/LOGOSLOTH.png" alt="Sloth Rent a Car" className="hidden h-9 w-auto md:block" />
          <h1 className="min-w-0 truncate font-heading text-lg font-bold md:text-xl">
            <span className="md:hidden">{current.label}</span>
            <span className="hidden md:inline">Panel privado</span>
          </h1>
          <nav className="hidden gap-1 rounded-xl bg-white/10 p-1 md:flex">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={cn('rounded-lg px-3 py-1.5 text-sm font-medium transition', tab === t.id ? 'bg-amber text-forest-dark' : 'text-white/80 hover:text-white')}
              >
                {t.label}
              </button>
            ))}
          </nav>
          <button type="button" onClick={() => openNew()} className="ml-auto hidden rounded-lg bg-amber px-4 py-2 text-sm font-semibold text-forest-dark hover:bg-amber-light md:block">
            + Nueva reserva
          </button>
          <button type="button" onClick={openBell} aria-label={unread ? `Avisos, ${unread} sin leer` : 'Avisos'} className="relative ml-auto flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 md:ml-0">
            <IconBell className="h-5 w-5" />
            {unread > 0 && <span className="absolute -right-1 -top-1 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-amber px-1 text-[11px] font-bold text-forest-dark">{unread > 9 ? '9+' : unread}</span>}
          </button>
          <button type="button" onClick={() => { load(); loadNotices(); }} aria-label="Actualizar" className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-lg md:hidden">↻</button>
          <button type="button" onClick={logout} aria-label="Cerrar sesión" title="Cerrar sesión" className="flex h-9 shrink-0 items-center justify-center rounded-full bg-white/10 px-3 text-xs font-medium text-white/80 hover:text-white md:text-sm">Salir</button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-4 px-3 py-4 sm:px-4 md:space-y-6 md:py-6">
        {error && <p className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700"><IconAlert className="mr-1 inline h-4 w-4 align-[-3px]" />{error}</p>}
        {toast && <p className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">{toast}</p>}
        {loading ? (
          <p className="text-sm text-forest-muted">Cargando…</p>
        ) : (
          <>
            {tab === 'calendario' && (
              <div className="flex flex-col gap-4 md:gap-6">
                <div className="order-last md:order-first"><TodaySummary all={all} onOpen={(r) => setDraft(r)} /></div>
                <CalendarTab all={all} onNew={(v, d) => openNew(v, d)} onOpen={(r) => setDraft(r)} />
              </div>
            )}
            {tab === 'disponibilidad' && <AvailabilityTab all={all} onNew={(v, d, e) => openNew(v, d, e)} onOpen={(r) => setDraft(r)} />}
            {tab === 'cotizar' && <QuoteTab config={config} onBook={(d) => setDraft(d)} />}
            {tab === 'reservas' && <ListTab all={all} onOpen={(r) => setDraft(r)} />}
            {tab === 'estadisticas' && <StatsTab all={all} />}
            {tab === 'finanzas' && <FinanceTab
                key={financeMonth}
                initialMonth={financeMonth}
                reservations={all}
                onReservation={(id) => {
                  const r = all.find((x) => x.id === id);
                  if (r) setDraft(r);
                }}
              />}
          </>
        )}
      </main>

      {/* Phone: floating "new booking" button + bottom tab bar */}
      {tab !== 'cotizar' && tab !== 'finanzas' && (
        <button
          type="button"
          onClick={() => openNew()}
          aria-label="Nueva reserva"
          className="fixed bottom-[calc(4.75rem+env(safe-area-inset-bottom))] right-4 z-30 flex h-14 w-14 items-center justify-center rounded-full bg-amber text-3xl font-light text-forest-dark shadow-lg active:scale-95 md:hidden"
        >
          +
        </button>
      )}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-6 border-t border-forest/10 bg-white pb-[env(safe-area-inset-bottom)] shadow-[0_-2px_10px_rgba(0,0,0,0.06)] md:hidden">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setTab(t.id);
              window.scrollTo({ top: 0 });
            }}
            className={cn('flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium', tab === t.id ? 'text-forest' : 'text-gray-400')}
          >
            <span className={cn('flex h-7 w-10 items-center justify-center rounded-full', tab === t.id && 'bg-sand')}><t.Icon className="h-5 w-5" /></span>
            {t.short}
          </button>
        ))}
      </nav>

      {bell && <NoticesSheet notices={notices} publicKey={publicKey} seen={bell.seen} onOpen={setTarget} onClose={() => setBell(null)} />}

      {draft && (
        <ReservationForm
          key={draft.id ?? 'new'}
          draft={draft}
          all={all}
          config={config}
          onClose={() => setDraft(null)}
          onSaved={(msg) => {
            setDraft(null);
            if (msg) {
              setToast(msg);
              setTimeout(() => setToast(''), 6000);
            }
            load();
          }}
        />
      )}
    </div>
  );
}
