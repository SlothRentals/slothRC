'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { fleet } from '@/lib/fleet';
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
  'w-full rounded-lg border border-forest/15 bg-white px-3 py-2 text-sm outline-none focus:border-forest focus:ring-2 focus:ring-forest/20';
const labelCls = 'mb-1 block text-xs font-medium text-forest-muted';
const card = 'rounded-2xl bg-white p-5 shadow-sm';

type Draft = Omit<Reservation, 'id' | 'createdAt' | 'updatedAt' | 'email'> & { id?: string; createdAt?: string; email?: string };
interface PanelConfig { email: boolean; ai: boolean; storage: string }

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
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setF((x) => ({ ...x, [k]: v }));

  const days = f.end >= f.start ? rentalDays(f.start, f.end) : 0;
  const conflicts = all.filter((r) => r.id !== f.id && r.vehicle === f.vehicle && overlaps(r, f.start, f.end));

  const recalc = () => {
    const total = priceOf(f.vehicle) * days;
    setF((x) => ({ ...x, total, advance: Math.round(total / 2) }));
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
    const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...f, sendEmail: wantsEmail }) });
    setBusy(false);
    const data = await res.json().catch(() => ({}));
    if (!res.ok) return setError(data.error || 'No se pudo guardar.');
    if (!wantsEmail) return onSaved('Reserva guardada.');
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
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto bg-black/40 p-4" onClick={onClose}>
      <div className="mt-8 w-full max-w-lg rounded-2xl bg-white p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="mb-4 flex items-center justify-between">
          <h3 className="font-heading text-lg font-semibold text-forest">{f.id ? 'Editar' : 'Nueva'} {bloqueo ? 'bloqueo' : 'reserva'}</h3>
          <button type="button" onClick={onClose} className="text-2xl leading-none text-gray-400 hover:text-gray-700">×</button>
        </div>

        <div className="mb-3 flex gap-2 text-sm">
          {(['reserva', 'bloqueo'] as const).map((k) => (
            <button
              key={k}
              type="button"
              onClick={() => set('kind', k)}
              className={cn('flex-1 rounded-lg border py-1.5', f.kind === k ? 'border-forest bg-forest text-white' : 'border-forest/20')}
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
          {days > 0 && <p className="text-xs text-forest-muted">{days} día{days === 1 ? '' : 's'} de alquiler</p>}
          {conflicts.length > 0 && (
            <p className="rounded-lg bg-rose-50 px-3 py-2 text-xs text-rose-700">
              ⚠️ Choca con: {conflicts.map((c) => `${c.customer || 'Bloqueo'} (${c.start} → ${c.end})`).join(', ')}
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
        </div>

        {error && <p className="mt-3 text-sm text-rose-700">{error}</p>}

        <div className="mt-4 flex gap-2">
          <button type="button" disabled={busy} onClick={save} className="flex-1 rounded-lg bg-forest py-2 text-sm font-semibold text-white hover:bg-forest-light disabled:opacity-50">
            {busy ? 'Guardando…' : 'Guardar'}
          </button>
          {f.id && (
            <button type="button" disabled={busy} onClick={remove} className="rounded-lg border border-rose-200 px-3 text-sm text-rose-700">Borrar</button>
          )}
        </div>
      </div>
    </div>
  );
}

function UpcomingRow({ r, date, today, onOpen }: { r: Reservation; date: string; today: string; onOpen: (r: Reservation) => void }) {
  return (
    <button type="button" onClick={() => onOpen(r)} className="flex w-full justify-between gap-2 py-1 text-left text-sm hover:text-forest">
      <span>{vehicleName(r.vehicle)} · {r.customer || '—'}</span>
      <span className="text-forest-muted">{date === today ? 'Hoy' : parse(date).toLocaleDateString('es-CR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' })}</span>
    </button>
  );
}

function Stat({ title, value, sub }: { title: string; value: string; sub?: string }) {
  return (
    <div className={card}>
      <div className="text-xs font-medium uppercase tracking-wide text-forest-muted">{title}</div>
      <div className="mt-1 font-heading text-2xl font-bold text-forest">{value}</div>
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
    <div className="grid gap-4 md:grid-cols-3">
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
function CalendarTab({ all, onNew, onOpen }: { all: Reservation[]; onNew: (vehicle: string, day: string) => void; onOpen: (r: Reservation) => void }) {
  const today = todayCR();
  const [ym, setYm] = useState(() => ({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) - 1 }));
  const days = monthDays(ym.y, ym.m);
  const shift = (n: number) => setYm(({ y, m }) => ({ y: y + Math.floor((m + n) / 12), m: (((m + n) % 12) + 12) % 12 }));

  return (
    <div className={cn(card, 'p-0')}>
      <div className="flex flex-wrap items-center gap-3 border-b border-forest/10 p-4">
        <button type="button" onClick={() => shift(-1)} className="rounded-lg border border-forest/20 px-3 py-1">‹</button>
        <h3 className="min-w-40 text-center font-heading text-lg font-semibold text-forest">{MONTHS[ym.m]} {ym.y}</h3>
        <button type="button" onClick={() => shift(1)} className="rounded-lg border border-forest/20 px-3 py-1">›</button>
        <button type="button" onClick={() => setYm({ y: Number(today.slice(0, 4)), m: Number(today.slice(5, 7)) - 1 })} className="text-sm text-forest underline">Hoy</button>
        <div className="ml-auto flex flex-wrap gap-3 text-xs">
          <span className="flex items-center gap-1"><i className="h-3 w-3 rounded bg-forest" /> Confirmada</span>
          <span className="flex items-center gap-1"><i className="h-3 w-3 rounded bg-amber" /> Pendiente</span>
          <span className="flex items-center gap-1"><i className="h-3 w-3 rounded bg-gray-400" /> Bloqueado</span>
          <span className="flex items-center gap-1"><i className="h-3 w-3 rounded border border-forest/20 bg-white" /> Disponible</span>
        </div>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-xs">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 min-w-32 bg-white p-2 text-left font-medium text-forest-muted">Vehículo</th>
              {days.map((d) => {
                const wd = parse(d).getUTCDay();
                return (
                  <th key={d} className={cn('min-w-8 p-1 text-center font-normal', d === today && 'rounded-t bg-amber-light/40', (wd === 0 || wd === 6) && 'text-forest-muted')}>
                    <div>{WEEKDAYS[wd]}</div>
                    <div className="font-semibold">{Number(d.slice(8))}</div>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {fleet.map((v) => (
              <tr key={v.slug} className="border-t border-forest/5">
                <td className="sticky left-0 z-10 bg-white p-2 font-medium text-forest">{v.name}</td>
                {days.map((d) => {
                  const r = all.find((x) => x.vehicle === v.slug && occupies(x, d));
                  return (
                    <td key={d} className={cn('p-0.5', d === today && 'bg-amber-light/20')}>
                      {r ? (
                        <button
                          type="button"
                          title={`${r.kind === 'bloqueo' ? 'Bloqueado' : r.customer || 'Reserva'} · ${r.start} → ${r.end}${r.notes ? ` · ${r.notes}` : ''}`}
                          onClick={() => onOpen(r)}
                          className={cn('h-8 w-full truncate px-0.5', cellColor(r), r.start === d && 'rounded-l-md', r.end === d && 'rounded-r-md opacity-70')}
                        >
                          {r.start === d ? (r.kind === 'bloqueo' ? '⛔' : (r.customer || '•').slice(0, 3)) : ''}
                        </button>
                      ) : (
                        <button
                          type="button"
                          title="Disponible: clic para reservar"
                          onClick={() => onNew(v.slug, d)}
                          className="h-8 w-full rounded-md border border-dashed border-transparent hover:border-forest/30 hover:bg-emerald-50"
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
      <p className="p-4 text-xs text-forest-muted">Clic en un día libre para crear una reserva; clic en una reserva para verla o editarla. El día de devolución se muestra más claro.</p>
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
        <input className={cn(input, 'max-w-xs')} placeholder="Buscar cliente, teléfono, vehículo…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className={cn(input, 'w-auto')} value={scope} onChange={(e) => setScope(e.target.value as typeof scope)}>
          <option value="proximas">Actuales y próximas</option>
          <option value="pasadas">Pasadas</option>
          <option value="todas">Todas</option>
        </select>
      </div>
      <div className="overflow-x-auto rounded-2xl bg-white shadow-sm">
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
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-xl bg-white p-1 shadow-sm">
          {(['semana', 'mes', 'año'] as const).map((p) => (
            <button key={p} type="button" onClick={() => { setPeriod(p); setOffset(0); }} className={cn('rounded-lg px-3 py-1.5 text-sm capitalize', period === p ? 'bg-forest text-white' : 'text-forest')}>
              {p}
            </button>
          ))}
        </div>
        <button type="button" onClick={() => setOffset((o) => o - 1)} className="rounded-lg border border-forest/20 bg-white px-3 py-1.5">‹</button>
        <span className="min-w-44 text-center font-heading font-semibold text-forest">{label}</span>
        <button type="button" onClick={() => setOffset((o) => o + 1)} className="rounded-lg border border-forest/20 bg-white px-3 py-1.5">›</button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat title="Alquileres" value={String(started.length)} sub={`${confirmed.length} confirmados · ${cancelled} cancelados`} />
        <Stat title="Días alquilados" value={String(rentedDays)} sub={`de ${fleet.length * totalDays} días-vehículo`} />
        <Stat title="Ocupación" value={`${Math.round(occupancy * 100)}%`} />
        <Stat title="Ingresos" value={formatCRC(income)} sub={`Confirmados: ${formatCRC(incomeConfirmed)}`} />
      </div>

      <div className="overflow-x-auto rounded-2xl bg-white shadow-sm">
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

  const vehicle = fleet.find((v) => v.slug === q.slug)!;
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
    setMsg(res.ok ? `✅ Cotización enviada a ${q.email}` : `⚠️ ${data.error || 'No se pudo enviar'}`);
  };
  const whatsapp = () => {
    const text = `🦥🍃 Cotización Sloth Rent a Car\n${summaryEs}\n\n${summaryEn}`;
    const digits = q.phone.replace(/\D/g, '');
    window.open(`https://wa.me/${digits}?text=${encodeURIComponent(text)}`, '_blank');
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,380px)]">
      <div className={cn(card, 'space-y-3')}>
        <h3 className="font-heading font-semibold text-forest">Nueva cotización</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <div><label className={labelCls}>Cliente</label><input className={input} value={q.customer} onChange={(e) => set('customer', e.target.value)} /></div>
          <div><label className={labelCls}>WhatsApp</label><input className={input} placeholder="+506 ..." value={q.phone} onChange={(e) => set('phone', e.target.value)} /></div>
          <div><label className={labelCls}>Correo</label><input type="email" className={input} value={q.email} onChange={(e) => set('email', e.target.value)} /></div>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <label className={labelCls}>Vehículo</label>
            <select className={input} value={q.slug} onChange={(e) => set('slug', e.target.value)}>
              {fleet.map((v) => <option key={v.slug} value={v.slug}>{v.name} — {formatCRC(v.pricePerDayCRC)}/día</option>)}
            </select>
          </div>
          <div><label className={labelCls}>Retiro</label><input type="date" className={input} value={q.start} onChange={(e) => set('start', e.target.value)} /></div>
          <div><label className={labelCls}>Devolución</label><input type="date" className={input} value={q.end} onChange={(e) => set('end', e.target.value)} /></div>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div><label className={labelCls}>Precio/día especial (₡)</label><input type="number" className={input} placeholder={String(vehicle.pricePerDayCRC)} value={q.price} onChange={(e) => set('price', e.target.value)} /></div>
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
          {busy === 'mail' ? 'Enviando…' : '✉️ Enviar PDF por correo'}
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
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* AI assistant                                                        */
/* ------------------------------------------------------------------ */
type ChatTurn = { role: 'user' | 'assistant'; content: string };

function AssistantTab({ config }: { config: PanelConfig | null }) {
  const [turns, setTurns] = useState<ChatTurn[]>([]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const examples = ['¿Está disponible algún carro el 17 de diciembre?', '¿Qué vehículos de 7 pasajeros están libres del 20 al 24?', '¿Cuánto hemos facturado este mes?', '¿Qué entregas hay esta semana?'];

  const ask = async (question: string) => {
    if (!question.trim() || busy) return;
    const next: ChatTurn[] = [...turns, { role: 'user', content: question.trim() }];
    setTurns(next);
    setText('');
    setBusy(true);
    const res = await fetch('/panel/api/assistant', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ messages: next }) });
    const data = await res.json().catch(() => ({}));
    setBusy(false);
    setTurns([...next, { role: 'assistant', content: res.ok ? data.reply : `⚠️ ${data.error || 'Error'}` }]);
  };

  return (
    <div className={cn(card, 'flex min-h-[60vh] flex-col')}>
      <div className="mb-3 flex items-center justify-between">
        <h3 className="font-heading font-semibold text-forest">Asistente 🦥 (pregúntele por disponibilidad, reservas o ingresos)</h3>
        {turns.length > 0 && <button type="button" onClick={() => setTurns([])} className="text-xs text-forest underline">Nueva conversación</button>}
      </div>
      {config && !config.ai && <p className="mb-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">Falta configurar ANTHROPIC_API_KEY en Vercel para usar el asistente.</p>}
      <div className="flex-1 space-y-3 overflow-y-auto">
        {turns.length === 0 && (
          <div className="flex flex-wrap gap-2">
            {examples.map((e) => (
              <button key={e} type="button" onClick={() => ask(e)} className="rounded-full border border-forest/20 bg-sand-light px-3 py-1.5 text-left text-sm text-forest hover:bg-sand">
                {e}
              </button>
            ))}
          </div>
        )}
        {turns.map((t, i) => (
          <div key={i} className={cn('max-w-[85%] whitespace-pre-wrap rounded-2xl px-4 py-2.5 text-sm', t.role === 'user' ? 'ml-auto bg-forest text-white' : 'bg-sand-light text-gray-800')}>
            {t.content}
          </div>
        ))}
        {busy && <div className="w-fit rounded-2xl bg-sand-light px-4 py-2.5 text-sm text-forest-muted">Pensando…</div>}
      </div>
      <form
        className="mt-4 flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          ask(text);
        }}
      >
        <input className={input} placeholder="Ej: ¿Está libre el Rush del 17 al 19 de diciembre?" value={text} onChange={(e) => setText(e.target.value)} />
        <button type="submit" disabled={busy || !text.trim()} className="rounded-lg bg-forest px-4 text-sm font-semibold text-white disabled:opacity-50">Enviar</button>
      </form>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Shell                                                               */
/* ------------------------------------------------------------------ */
const TABS = [
  { id: 'calendario', label: 'Calendario' },
  { id: 'disponibilidad', label: 'Por vehículo' },
  { id: 'reservas', label: 'Reservas' },
  { id: 'cotizar', label: 'Cotizar' },
  { id: 'estadisticas', label: 'Estadísticas' },
  { id: 'asistente', label: 'Asistente IA' },
] as const;

export default function AdminPanel() {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('calendario');
  const [all, setAll] = useState<Reservation[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [config, setConfig] = useState<PanelConfig | null>(null);
  const [toast, setToast] = useState('');

  useEffect(() => {
    fetch('/panel/api/config', { cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : null))
      .then(setConfig)
      .catch(() => {});
  }, []);

  const load = useCallback(async () => {
    try {
      const res = await fetch(API, { cache: 'no-store' });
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

  return (
    <div className="min-h-screen bg-cream">
      <header className="bg-forest-dark text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-4 px-4 py-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/LOGOSLOTH.png" alt="Sloth Rent a Car" className="h-9 w-auto" />
          <h1 className="font-heading text-xl font-bold">Panel privado</h1>
          <nav className="flex flex-wrap gap-1 rounded-xl bg-white/10 p-1">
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
          <button type="button" onClick={() => openNew()} className="ml-auto rounded-lg bg-amber px-4 py-2 text-sm font-semibold text-forest-dark hover:bg-amber-light">
            + Nueva reserva
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 py-6">
        {error && <p className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700">⚠️ {error}</p>}
        {toast && <p className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">{toast}</p>}
        {loading ? (
          <p className="text-sm text-forest-muted">Cargando…</p>
        ) : (
          <>
            {(tab === 'calendario' || tab === 'reservas') && <TodaySummary all={all} onOpen={(r) => setDraft(r)} />}
            {tab === 'calendario' && <CalendarTab all={all} onNew={(v, d) => openNew(v, d)} onOpen={(r) => setDraft(r)} />}
            {tab === 'disponibilidad' && <AvailabilityTab all={all} onNew={(v, d, e) => openNew(v, d, e)} onOpen={(r) => setDraft(r)} />}
            {tab === 'cotizar' && <QuoteTab config={config} onBook={(d) => setDraft(d)} />}
            {tab === 'asistente' && <AssistantTab config={config} />}
            {tab === 'reservas' && <ListTab all={all} onOpen={(r) => setDraft(r)} />}
            {tab === 'estadisticas' && <StatsTab all={all} />}
          </>
        )}
      </main>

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
