'use client';

import { useEffect, useMemo, useState } from 'react';
import { fleet } from '@/lib/fleet';
import { cn, formatCRC } from '@/lib/utils';

/* ------------------------------------------------------------------ */
/* Business settings used by the panel (edit here when they change)    */
/* ------------------------------------------------------------------ */
const ZERO_DEDUCTIBLE_USD_PER_DAY = 15;
const ADVANCE_PERCENT = 50;
const MIN_AGE = 25;
const MIN_LICENSE_YEARS = 3;
const LOCATION = 'Turrialba, Ruta 10, frente al colegio IET, Plaza Nuri';

const STORAGE_KEY = 'sloth-panel-leads-v1';

type Status = 'nuevo' | 'cotizado' | 'reservado' | 'entregado' | 'cerrado' | 'perdido';
const STATUSES: { id: Status; label: string; color: string }[] = [
  { id: 'nuevo', label: 'Nuevo', color: 'bg-sky-100 text-sky-800' },
  { id: 'cotizado', label: 'Cotizado', color: 'bg-amber-100 text-amber-800' },
  { id: 'reservado', label: 'Reservado', color: 'bg-emerald-100 text-emerald-800' },
  { id: 'entregado', label: 'Entregado', color: 'bg-violet-100 text-violet-800' },
  { id: 'cerrado', label: 'Cerrado', color: 'bg-gray-200 text-gray-700' },
  { id: 'perdido', label: 'Perdido', color: 'bg-rose-100 text-rose-800' },
];

interface Lead {
  id: string;
  createdAt: string;
  name: string;
  phone: string;
  vehicle: string;
  pickup: string;
  dropoff: string;
  place: string;
  status: Status;
  notes: string;
}

const emptyLead = (): Omit<Lead, 'id' | 'createdAt'> => ({
  name: '',
  phone: '',
  vehicle: '',
  pickup: '',
  dropoff: '',
  place: '',
  status: 'nuevo',
  notes: '',
});

function daysBetween(a: string, b: string): number {
  if (!a || !b) return 0;
  const ms = new Date(b).getTime() - new Date(a).getTime();
  return Math.max(0, Math.round(ms / 86_400_000));
}

function waLink(phone: string, text?: string): string {
  const digits = phone.replace(/\D/g, '');
  return `https://wa.me/${digits}${text ? `?text=${encodeURIComponent(text)}` : ''}`;
}

function useRate(): number | null {
  const [rate, setRate] = useState<number | null>(null);
  useEffect(() => {
    fetch('/api/exchange-rate')
      .then((r) => r.json())
      .then((d) => {
        const v = Number(d?.rate ?? d?.venta ?? d?.sell);
        if (v > 0) setRate(v);
      })
      .catch(() => {});
  }, []);
  return rate;
}

/* ------------------------------------------------------------------ */
/* Small UI helpers                                                    */
/* ------------------------------------------------------------------ */
function CopyBlock({ title, text }: { title: string; text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="rounded-xl border border-forest/10 bg-white">
      <div className="flex items-center justify-between border-b border-forest/10 px-3 py-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-forest-muted">{title}</span>
        <button
          type="button"
          onClick={() => {
            navigator.clipboard.writeText(text);
            setCopied(true);
            setTimeout(() => setCopied(false), 1500);
          }}
          className="rounded-md bg-forest px-2.5 py-1 text-xs font-medium text-white hover:bg-forest-light"
        >
          {copied ? '¡Copiado!' : 'Copiar'}
        </button>
      </div>
      <pre className="whitespace-pre-wrap px-3 py-2 font-sans text-sm text-gray-800">{text}</pre>
    </div>
  );
}

const input =
  'w-full rounded-lg border border-forest/15 bg-white px-3 py-2 text-sm outline-none focus:border-forest focus:ring-2 focus:ring-forest/20';
const label = 'mb-1 block text-xs font-medium text-forest-muted';

/* ------------------------------------------------------------------ */
/* Quote tab                                                           */
/* ------------------------------------------------------------------ */
function QuoteTab({ rate }: { rate: number | null }) {
  const [slug, setSlug] = useState(fleet[0].slug);
  const [days, setDays] = useState(2);
  const [zeroDed, setZeroDed] = useState(false);
  const [customPrice, setCustomPrice] = useState('');
  const [delivery, setDelivery] = useState('');

  const v = fleet.find((f) => f.slug === slug)!;
  const perDay = Number(customPrice) > 0 ? Number(customPrice) : v.pricePerDayCRC;
  const base = perDay * days;
  const zeroDedCRC = zeroDed && rate ? ZERO_DEDUCTIBLE_USD_PER_DAY * rate * days : 0;
  const total = base + zeroDedCRC;
  const advance = (total * ADVANCE_PERCENT) / 100;

  const extraEs = zeroDed
    ? `\n• Deducible cero: $${ZERO_DEDUCTIBLE_USD_PER_DAY}/día${rate ? ` (${formatCRC(zeroDedCRC)})` : ''}`
    : '';
  const extraEn = zeroDed
    ? `\n• Zero deductible: $${ZERO_DEDUCTIBLE_USD_PER_DAY}/day${rate ? ` (${formatCRC(zeroDedCRC)})` : ''}`
    : '';
  const delEs = delivery ? `\n• Entrega: ${delivery}` : '';
  const delEn = delivery ? `\n• Delivery: ${delivery}` : '';

  const es = `🦥🍃 Cotización Sloth Rent a Car
• ${v.name} (${v.passengers} pasajeros, automático)
• ${formatCRC(perDay)}/día × ${days} día${days === 1 ? '' : 's'} = ${formatCRC(base)}${extraEs}${delEs}
• Total: ${formatCRC(total)}
• Adelanto para reservar (${ADVANCE_PERCENT}%): ${formatCRC(advance)}
Incluye seguro contra robo, pérdida total y daños a terceros. Se entrega con tanque lleno y se devuelve lleno.`;

  const en = `🦥🍃 Sloth Rent a Car quote
• ${v.name} (${v.passengers} passengers, automatic)
• ${formatCRC(perDay)}/day × ${days} day${days === 1 ? '' : 's'} = ${formatCRC(base)}${extraEn}${delEn}
• Total: ${formatCRC(total)}
• Advance to reserve (${ADVANCE_PERCENT}%): ${formatCRC(advance)}
Includes theft, total loss and third-party damage coverage. Delivered with a full tank, returned full.`;

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,360px)_1fr]">
      <div className="space-y-4 rounded-2xl bg-white p-5 shadow-sm">
        <div>
          <label className={label}>Vehículo</label>
          <select className={input} value={slug} onChange={(e) => setSlug(e.target.value)}>
            {fleet.map((f) => (
              <option key={f.slug} value={f.slug}>
                {f.name} — {formatCRC(f.pricePerDayCRC)}/día
              </option>
            ))}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className={label}>Días</label>
            <input
              type="number"
              min={1}
              className={input}
              value={days}
              onChange={(e) => setDays(Math.max(1, Number(e.target.value) || 1))}
            />
          </div>
          <div>
            <label className={label}>Precio/día especial (₡)</label>
            <input
              type="number"
              className={input}
              placeholder={String(v.pricePerDayCRC)}
              value={customPrice}
              onChange={(e) => setCustomPrice(e.target.value)}
            />
          </div>
        </div>
        <div>
          <label className={label}>Entrega (opcional)</label>
          <input
            className={input}
            placeholder="Ej: Aeropuerto SJO"
            value={delivery}
            onChange={(e) => setDelivery(e.target.value)}
          />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={zeroDed} onChange={(e) => setZeroDed(e.target.checked)} />
          Deducible cero (${ZERO_DEDUCTIBLE_USD_PER_DAY}/día)
        </label>
        <div className="rounded-xl bg-sand-light p-4 text-sm">
          <div className="flex justify-between"><span>Alquiler</span><b>{formatCRC(base)}</b></div>
          {zeroDed && (
            <div className="flex justify-between">
              <span>Deducible cero</span>
              <b>{rate ? formatCRC(zeroDedCRC) : `$${ZERO_DEDUCTIBLE_USD_PER_DAY * days}`}</b>
            </div>
          )}
          <div className="mt-2 flex justify-between border-t border-forest/10 pt-2 text-base">
            <span>Total</span><b className="text-forest">{formatCRC(total)}</b>
          </div>
          <div className="flex justify-between text-forest-muted">
            <span>Adelanto {ADVANCE_PERCENT}%</span><span>{formatCRC(advance)}</span>
          </div>
          {rate && (
            <div className="mt-1 text-xs text-forest-muted">
              Tipo de cambio: ₡{rate.toFixed(2)} · Total ≈ ${(total / rate).toFixed(0)}
            </div>
          )}
        </div>
      </div>
      <div className="space-y-4">
        <CopyBlock title="Español" text={es} />
        <CopyBlock title="English" text={en} />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Leads / reservations tab                                            */
/* ------------------------------------------------------------------ */
function LeadsTab() {
  // LeadsTab only mounts on the client (after a tab click), so reading
  // localStorage in the initializer is safe.
  const [leads, setLeads] = useState<Lead[]>(() => {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? (JSON.parse(raw) as Lead[]) : [];
    } catch {
      return [];
    }
  });
  const [form, setForm] = useState(emptyLead());
  const [editing, setEditing] = useState<string | null>(null);
  const [filter, setFilter] = useState<Status | 'todos'>('todos');
  const [q, setQ] = useState('');

  useEffect(() => {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(leads));
  }, [leads]);

  const save = () => {
    if (!form.name && !form.phone) return;
    if (editing) {
      setLeads((ls) => ls.map((l) => (l.id === editing ? { ...l, ...form } : l)));
    } else {
      setLeads((ls) => [
        { ...form, id: crypto.randomUUID(), createdAt: new Date().toISOString() },
        ...ls,
      ]);
    }
    setForm(emptyLead());
    setEditing(null);
  };

  const shown = useMemo(() => {
    const term = q.toLowerCase();
    return leads.filter(
      (l) =>
        (filter === 'todos' || l.status === filter) &&
        (!term || `${l.name} ${l.phone} ${l.vehicle} ${l.notes} ${l.place}`.toLowerCase().includes(term)),
    );
  }, [leads, filter, q]);

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(leads, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `sloth-clientes-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };

  const importJson = (file: File) => {
    file.text().then((t) => {
      try {
        const data = JSON.parse(t);
        if (Array.isArray(data)) setLeads(data);
      } catch {}
    });
  };

  const set = <K extends keyof Lead>(k: K, v: Lead[K]) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,360px)_1fr]">
      <div className="space-y-3 rounded-2xl bg-white p-5 shadow-sm">
        <h3 className="font-heading font-semibold text-forest">{editing ? 'Editar cliente' : 'Nuevo cliente'}</h3>
        <div className="grid grid-cols-2 gap-3">
          <div><label className={label}>Nombre</label><input className={input} value={form.name} onChange={(e) => set('name', e.target.value)} /></div>
          <div><label className={label}>WhatsApp</label><input className={input} placeholder="+506 ..." value={form.phone} onChange={(e) => set('phone', e.target.value)} /></div>
        </div>
        <div>
          <label className={label}>Vehículo</label>
          <select className={input} value={form.vehicle} onChange={(e) => set('vehicle', e.target.value)}>
            <option value="">— Sin definir —</option>
            {fleet.map((f) => <option key={f.slug} value={f.name}>{f.name}</option>)}
          </select>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div><label className={label}>Retiro</label><input type="date" className={input} value={form.pickup} onChange={(e) => set('pickup', e.target.value)} /></div>
          <div><label className={label}>Devolución</label><input type="date" className={input} value={form.dropoff} onChange={(e) => set('dropoff', e.target.value)} /></div>
        </div>
        <div><label className={label}>Lugar de entrega</label><input className={input} value={form.place} onChange={(e) => set('place', e.target.value)} /></div>
        <div>
          <label className={label}>Estado</label>
          <select className={input} value={form.status} onChange={(e) => set('status', e.target.value as Status)}>
            {STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
          </select>
        </div>
        <div><label className={label}>Notas</label><textarea rows={3} className={input} value={form.notes} onChange={(e) => set('notes', e.target.value)} /></div>
        <div className="flex gap-2">
          <button type="button" onClick={save} className="flex-1 rounded-lg bg-forest py-2 text-sm font-semibold text-white hover:bg-forest-light">
            {editing ? 'Guardar cambios' : 'Agregar'}
          </button>
          {editing && (
            <button type="button" onClick={() => { setEditing(null); setForm(emptyLead()); }} className="rounded-lg border border-forest/20 px-3 text-sm">
              Cancelar
            </button>
          )}
        </div>
      </div>

      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <input className={cn(input, 'max-w-xs')} placeholder="Buscar..." value={q} onChange={(e) => setQ(e.target.value)} />
          <select className={cn(input, 'w-auto')} value={filter} onChange={(e) => setFilter(e.target.value as Status | 'todos')}>
            <option value="todos">Todos ({leads.length})</option>
            {STATUSES.map((s) => (
              <option key={s.id} value={s.id}>{s.label} ({leads.filter((l) => l.status === s.id).length})</option>
            ))}
          </select>
          <div className="ml-auto flex gap-2 text-xs">
            <button type="button" onClick={exportJson} className="rounded-lg border border-forest/20 bg-white px-3 py-2">Exportar</button>
            <label className="cursor-pointer rounded-lg border border-forest/20 bg-white px-3 py-2">
              Importar
              <input type="file" accept="application/json" className="hidden" onChange={(e) => e.target.files?.[0] && importJson(e.target.files[0])} />
            </label>
          </div>
        </div>

        {shown.length === 0 && (
          <p className="rounded-2xl bg-white p-6 text-center text-sm text-forest-muted shadow-sm">
            No hay clientes todavía. Los datos se guardan en este navegador; use Exportar para respaldarlos.
          </p>
        )}

        {shown.map((l) => {
          const st = STATUSES.find((s) => s.id === l.status)!;
          const d = daysBetween(l.pickup, l.dropoff);
          return (
            <div key={l.id} className="rounded-2xl bg-white p-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="font-semibold text-forest">{l.name || 'Sin nombre'}</div>
                  <div className="text-sm text-gray-600">
                    {l.phone}
                    {l.vehicle && ` · ${l.vehicle}`}
                    {l.pickup && ` · ${l.pickup} → ${l.dropoff || '?'}`}
                    {d > 0 && ` (${d} día${d === 1 ? '' : 's'})`}
                    {l.place && ` · ${l.place}`}
                  </div>
                </div>
                <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-medium', st.color)}>{st.label}</span>
              </div>
              {l.notes && <p className="mt-2 whitespace-pre-wrap text-sm text-gray-700">{l.notes}</p>}
              <div className="mt-3 flex flex-wrap gap-2 text-xs">
                {l.phone && (
                  <a href={waLink(l.phone)} target="_blank" rel="noreferrer" className="rounded-lg bg-[#25D366] px-3 py-1.5 font-medium text-white">
                    WhatsApp
                  </a>
                )}
                <select
                  className="rounded-lg border border-forest/20 px-2 py-1.5"
                  value={l.status}
                  onChange={(e) => setLeads((ls) => ls.map((x) => (x.id === l.id ? { ...x, status: e.target.value as Status } : x)))}
                >
                  {STATUSES.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </select>
                <button type="button" onClick={() => { setEditing(l.id); setForm({ ...emptyLead(), ...l }); }} className="rounded-lg border border-forest/20 px-3 py-1.5">
                  Editar
                </button>
                <button
                  type="button"
                  onClick={() => window.confirm('¿Borrar este cliente?') && setLeads((ls) => ls.filter((x) => x.id !== l.id))}
                  className="rounded-lg border border-rose-200 px-3 py-1.5 text-rose-700"
                >
                  Borrar
                </button>
                <span className="ml-auto self-center text-gray-400">{new Date(l.createdAt).toLocaleDateString('es-CR')}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Quick replies tab                                                   */
/* ------------------------------------------------------------------ */
const sevenSeaters = (unit: string) =>
  fleet
    .filter((v) => v.passengers >= 7)
    .sort((a, b) => b.pricePerDayCRC - a.pricePerDayCRC)
    .map((v) => `• ${v.name}${v.drive === '4x4' ? ' 4x4' : ''}: ${formatCRC(v.pricePerDayCRC)}/${unit}`)
    .join('\n');

const REPLIES: { title: string; es: string; en: string }[] = [
  {
    title: 'Primer contacto',
    es: `Hola, ¡gracias por escribir a Sloth Rent a Car! 🦥🍃 ¿Qué tipo de vehículo le interesa y para cuántas personas? ¿Tiene alguna fecha en mente? ¿Necesita que se lo entreguemos en algún lugar?`,
    en: `Hi, thanks for contacting Sloth Rent a Car! 🦥🍃 What type of vehicle are you interested in, and for how many people? Do you have a date in mind? Do you need the vehicle delivered somewhere?`,
  },
  {
    title: 'Requisitos',
    es: `Requisitos para alquilar 🦥🍃
• Edad mínima ${MIN_AGE} años
• Licencia de conducir vigente con al menos ${MIN_LICENSE_YEARS} años de antigüedad
• Tarjeta de crédito física a nombre del conductor para el depósito
• Adelanto del ${ADVANCE_PERCENT}% para reservar`,
    en: `Rental requirements 🦥🍃
• Minimum age ${MIN_AGE}
• Valid driver's license held for at least ${MIN_LICENSE_YEARS} years
• Physical credit card in the driver's name for the deposit
• ${ADVANCE_PERCENT}% advance to reserve`,
  },
  {
    title: 'Sin tarjeta de crédito',
    es: `¡No hay problema! 🦥🍃 Si no tiene tarjeta de crédito, la garantía se puede dejar en efectivo. ¿Tiene alguna fecha en mente? ¿Necesita que se lo entreguemos en algún lugar?`,
    en: `No problem! 🦥🍃 If you don't have a credit card, the guarantee can be paid in cash. Do you have a date in mind? Do you need the vehicle delivered somewhere?`,
  },
  {
    title: 'Vehículos de 7 pasajeros',
    es: `Para 7 pasajeros tenemos 🦥🍃
${sevenSeaters('día')}
¿Tiene alguna fecha en mente? ¿Necesita que se lo entreguemos en algún lugar?`,
    en: `For 7 passengers we have 🦥🍃
${sevenSeaters('day')}
Do you have a date in mind? Do you need the vehicle delivered somewhere?`,
  },
  {
    title: 'Menor de 25 años',
    es: `¡Gracias por su interés! 🦥🍃 Lamentablemente la edad mínima para alquilar es de ${MIN_AGE} años, así que por ahora no podemos ayudarle. ¡Esperamos poder atenderle en otra ocasión!`,
    en: `Thanks for your interest! 🦥🍃 Unfortunately the minimum rental age is ${MIN_AGE}, so we can't help this time. We hope to serve you in the future!`,
  },
  {
    title: 'Sin disponibilidad',
    es: `¡Gracias por escribirnos! 🦥🍃 Para esas fechas no tenemos vehículos disponibles. ¿Tiene alguna otra fecha en mente?`,
    en: `Thanks for reaching out! 🦥🍃 We don't have vehicles available for those dates. Do you have another date in mind?`,
  },
  {
    title: 'Ubicación',
    es: `Estamos en ${LOCATION}. 🦥🍃 ¿Necesita que se lo entreguemos en algún lugar?`,
    en: `We're located in Turrialba, Route 10, in front of IET college, Plaza Nuri. 🦥🍃 Do you need the vehicle delivered somewhere?`,
  },
];

function RepliesTab() {
  return (
    <div className="space-y-6">
      {REPLIES.map((r) => (
        <div key={r.title}>
          <h3 className="mb-2 font-heading font-semibold text-forest">{r.title}</h3>
          <div className="grid gap-3 md:grid-cols-2">
            <CopyBlock title="Español" text={r.es} />
            <CopyBlock title="English" text={r.en} />
          </div>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Fleet tab                                                           */
/* ------------------------------------------------------------------ */
function FleetTab({ rate }: { rate: number | null }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {fleet.map((v) => (
        <div key={v.slug} className="overflow-hidden rounded-2xl bg-white shadow-sm">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={v.image} alt={v.name} className="h-36 w-full object-cover" />
          <div className="p-4 text-sm">
            <div className="flex items-center justify-between">
              <b className="text-forest">{v.name} {v.year}</b>
              {v.note && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-800">Disponibilidad limitada</span>}
            </div>
            <div className="mt-1 text-gray-600">
              {v.type} · {v.drive} · {v.passengers} pasajeros · automático
            </div>
            <div className="mt-2 text-lg font-semibold text-forest">
              {formatCRC(v.pricePerDayCRC)}<span className="text-sm font-normal text-gray-500">/día</span>
              {rate && <span className="ml-2 text-sm font-normal text-gray-500">≈ ${(v.pricePerDayCRC / rate).toFixed(0)}</span>}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Shell                                                               */
/* ------------------------------------------------------------------ */
const TABS = [
  { id: 'quote', label: 'Cotizar' },
  { id: 'leads', label: 'Clientes' },
  { id: 'replies', label: 'Respuestas' },
  { id: 'fleet', label: 'Flota' },
] as const;

export default function AdminPanel() {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('quote');
  const rate = useRate();

  return (
    <div className="min-h-screen bg-cream">
      <header className="bg-forest-dark text-white">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-4 px-4 py-4">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/images/LOGOSLOTH.png" alt="" className="h-9 w-9 rounded-full bg-white object-contain" />
          <h1 className="font-heading text-xl font-bold">Panel Sloth Rent a Car</h1>
          <nav className="ml-auto flex gap-1 rounded-xl bg-white/10 p-1">
            {TABS.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={cn(
                  'rounded-lg px-3 py-1.5 text-sm font-medium transition',
                  tab === t.id ? 'bg-amber text-forest-dark' : 'text-white/80 hover:text-white',
                )}
              >
                {t.label}
              </button>
            ))}
          </nav>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-6">
        {tab === 'quote' && <QuoteTab rate={rate} />}
        {tab === 'leads' && <LeadsTab />}
        {tab === 'replies' && <RepliesTab />}
        {tab === 'fleet' && <FleetTab rate={rate} />}
      </main>
    </div>
  );
}
