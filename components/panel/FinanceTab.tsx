'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { fleet } from '@/lib/panel/fleet';
import { cn, formatCRC } from '@/lib/utils';
import { todayCR } from '@/lib/panel/dates';
import {
  EXPENSE_CATEGORIES,
  INCOME_CATEGORIES,
  PARTNERS,
  PAY_METHODS,
  entryRows,
  monthLabel,
  monthOf,
  monthSummary,
  periodLabel,
  periodSummary,
  shiftMonth,
  toCsv,
  type EntryType,
  type FinanceEntry,
  type FinanceSettings,
  type MonthClose,
  type MonthSummary,
} from '@/lib/panel/finance';
import { IconAlert, IconCheck, IconLock } from './PanelIcons';

const API = '/panel/api/finance';
const input =
  'w-full rounded-xl border border-forest/15 bg-white px-3 py-2.5 text-base outline-none focus:border-forest focus:ring-2 focus:ring-forest/20 sm:py-2 sm:text-sm';
const labelCls = 'mb-1 block text-xs font-medium text-forest-muted';
const card = 'rounded-2xl bg-white p-4 shadow-sm sm:p-5';
const vName = (slug?: string) => (slug ? fleet.find((v) => v.slug === slug)?.name ?? slug : '');
const money = (n: number) => (n < 0 ? `−${formatCRC(-n)}` : formatCRC(n));
const dayLabel = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('es-CR', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

type View = 'resumen' | 'movimientos' | 'socios' | 'cierres' | 'periodo';
type Draft = Partial<FinanceEntry> & { type: EntryType };

interface Data {
  entries: FinanceEntry[];
  closes: MonthClose[];
  settings: FinanceSettings;
  sheets: boolean;
}

async function post(body: unknown) {
  const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Error ${res.status}`);
  return data;
}

/** Sends tabs to Google Sheets, then opens the sheet or downloads it as Excel (charts included). */
interface SheetLink { text: string; href: string; label: string }

// No window is opened before the request: on phones (and in the installed
// app) a pre-opened blank tab steals focus and loses the result. Instead the
// panel shows a button to open the sheet once it is ready.
async function sheetsExport(body: Record<string, unknown>, excel: boolean): Promise<SheetLink> {
  const d = await post({ action: 'sheets', ...body });
  const href = excel ? d.excel : d.url;
  if (!href) throw new Error('Google Sheets no devolvió el enlace de la hoja.');
  return excel
    ? { text: `Excel listo (${d.tabs.join(', ')}), con gráficas.`, href, label: 'Descargar Excel' }
    : { text: `Listo en Google Sheets: ${d.tabs.join(', ')}.`, href, label: 'Abrir Google Sheets' };
}

function download(name: string, content: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([content], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/* ------------------------------------------------------------------ */
/* Entry form (modal)                                                  */
/* ------------------------------------------------------------------ */
function EntryForm({ draft, onClose, onSaved }: { draft: Draft; onClose: () => void; onSaved: (msg: string) => void }) {
  const [f, setF] = useState<Draft>(draft);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const set = <K extends keyof Draft>(k: K, v: Draft[K]) => setF((x) => ({ ...x, [k]: v }));
  const cats: readonly string[] = f.type === 'gasto' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;

  const save = async () => {
    if (!(Number(f.amount) > 0)) return setError('Escribe el monto.');
    setBusy(true);
    setError('');
    try {
      const data = await post({ action: 'save', entry: f });
      onSaved(`${f.type === 'gasto' ? 'Gasto' : 'Ingreso'} guardado.${data.sheets && data.sheets !== 'ok' && data.sheets !== 'off' ? ` (Google Sheets: ${data.sheets})` : ''}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo guardar.');
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!f.id || !window.confirm('¿Borrar este movimiento?')) return;
    setBusy(true);
    try {
      await post({ action: 'delete', id: f.id });
      onSaved('Movimiento borrado.');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo borrar.');
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-stretch justify-center bg-black/40 sm:items-start sm:overflow-y-auto sm:p-4" onClick={onClose}>
      <div className="flex w-full max-w-lg flex-col bg-white shadow-xl sm:mt-8 sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-forest/10 bg-white px-4 py-3 sm:rounded-t-2xl sm:px-5">
          <h3 className="font-heading text-lg font-semibold text-forest">{f.id ? 'Editar' : 'Nuevo'} {f.type === 'gasto' ? 'gasto' : 'ingreso'}</h3>
          <button type="button" onClick={onClose} aria-label="Cerrar" className="flex h-9 w-9 items-center justify-center rounded-full text-2xl text-gray-400 hover:bg-gray-100">×</button>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto px-4 py-4 sm:px-5">
          {!f.id && (
            <div className="grid grid-cols-2 rounded-xl bg-cream p-1">
              {(['gasto', 'ingreso'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setF((x) => ({ ...x, type: t, category: t === 'gasto' ? EXPENSE_CATEGORIES[0] : INCOME_CATEGORIES[0] }))}
                  className={cn('rounded-lg py-2 text-sm font-semibold', f.type === t ? (t === 'gasto' ? 'bg-rose-600 text-white' : 'bg-emerald-600 text-white') : 'text-forest')}
                >
                  {t === 'gasto' ? 'Gasto' : 'Ingreso'}
                </button>
              ))}
            </div>
          )}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Monto (₡)</label>
              <input className={input} inputMode="numeric" autoFocus={!f.id} value={f.amount ? String(f.amount) : ''} onChange={(e) => set('amount', Number(e.target.value.replace(/[^\d]/g, '')) || 0)} placeholder="0" />
              {Number(f.amount) > 0 && <p className="mt-1 text-xs text-forest-muted">{formatCRC(Number(f.amount))}</p>}
            </div>
            <div>
              <label className={labelCls}>Fecha</label>
              <input type="date" className={input} value={f.date ?? ''} onChange={(e) => set('date', e.target.value)} />
            </div>
          </div>
          <div>
            <label className={labelCls}>{f.type === 'gasto' ? '¿Quién lo pagó?' : 'Socio (opcional)'}</label>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              {PARTNERS.map((p) => (
                <button key={p} type="button" onClick={() => set('partner', f.partner === p ? '' : p)} className={cn('rounded-xl border px-2 py-2 text-sm font-medium', f.partner === p ? 'border-forest bg-forest text-white' : 'border-forest/15 text-forest')}>
                  {p}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className={labelCls}>Categoría</label>
            <select className={input} value={f.category ?? cats[0]} onChange={(e) => set('category', e.target.value)}>
              {cats.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className={labelCls}>Descripción</label>
            <input className={input} value={f.description ?? ''} onChange={(e) => set('description', e.target.value)} placeholder={f.type === 'gasto' ? 'Ej. Cambio de aceite Rush' : 'Ej. Alquiler Agya, Juan Pérez'} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className={labelCls}>Método</label>
              <select className={input} value={f.method ?? ''} onChange={(e) => set('method', e.target.value as FinanceEntry['method'])}>
                <option value="">—</option>
                {PAY_METHODS.map((m) => <option key={m.id} value={m.id}>{m.label}</option>)}
              </select>
            </div>
            <div>
              <label className={labelCls}>Vehículo (opcional)</label>
              <select className={input} value={f.vehicle ?? ''} onChange={(e) => set('vehicle', e.target.value || undefined)}>
                <option value="">General</option>
                {fleet.map((v) => <option key={v.slug} value={v.slug}>{v.name}</option>)}
              </select>
            </div>
          </div>
          {error && <p className="rounded-xl bg-rose-50 p-3 text-sm text-rose-700">{error}</p>}
        </div>
        <div className="sticky bottom-0 flex gap-2 border-t border-forest/10 bg-white px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:rounded-b-2xl sm:px-5">
          {f.id && (
            <button type="button" onClick={remove} disabled={busy} className="rounded-xl px-4 py-3 text-sm font-medium text-rose-700 hover:bg-rose-50 sm:py-2">Borrar</button>
          )}
          <button type="button" onClick={save} disabled={busy} className="ml-auto flex-1 rounded-xl bg-forest px-5 py-3 text-sm font-semibold text-white disabled:opacity-50 sm:flex-none sm:py-2">
            {busy ? 'Guardando…' : 'Guardar'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Pieces                                                              */
/* ------------------------------------------------------------------ */
function Kpi({ title, value, tone, sub }: { title: string; value: string; tone?: 'up' | 'down'; sub?: string }) {
  return (
    <div className={card}>
      <div className="text-xs font-medium uppercase tracking-wide text-forest-muted">{title}</div>
      <div className={cn('mt-1 break-words font-heading text-xl font-bold sm:text-2xl', tone === 'up' ? 'text-emerald-700' : tone === 'down' ? 'text-rose-700' : 'text-forest')}>{value}</div>
      {sub && <div className="text-xs text-gray-500">{sub}</div>}
    </div>
  );
}

function Bars({ title, data, color, empty }: { title: string; data: Record<string, number>; color: string; empty: string }) {
  const items = Object.entries(data).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, ...items.map((i) => i[1]));
  const total = items.reduce((s, i) => s + i[1], 0);
  return (
    <div className={card}>
      <h3 className="mb-3 font-heading font-semibold text-forest">{title}</h3>
      {items.length ? (
        <div className="space-y-2.5">
          {items.map(([k, v]) => (
            <div key={k}>
              <div className="flex justify-between gap-2 text-sm">
                <span className="truncate">{k}</span>
                <span className="shrink-0 font-medium">{formatCRC(v)} <span className="text-xs text-gray-400">{Math.round((v / total) * 100)}%</span></span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-forest/10"><div className={cn('h-full rounded-full', color)} style={{ width: `${(v / max) * 100}%` }} /></div>
            </div>
          ))}
        </div>
      ) : (
        <p className="text-sm text-gray-500">{empty}</p>
      )}
    </div>
  );
}

/** Daily cash flow: cash balance line on top and daily income/expense bars below, each with its own scale. */
function FlowChart({ s }: { s: MonthSummary }) {
  const W = 640;
  const step = W / s.daily.length;
  const bal = s.daily.map((d) => d.balance);
  const lo = Math.min(...bal, s.opening);
  const hi = Math.max(...bal, s.opening);
  const pad = Math.max(1, (hi - lo) * 0.15);
  const yB = (v: number) => 8 + ((hi + pad - v) / (hi - lo + 2 * pad)) * 84;
  const line = s.daily.map((d, i) => `${i ? 'L' : 'M'}${((i + 0.5) * step).toFixed(1)},${yB(d.balance).toFixed(1)}`).join(' ');
  const dMax = Math.max(1, ...s.daily.flatMap((d) => [d.income, d.expenses]));
  const yD = (v: number) => 120 + ((dMax - v) / dMax) * 90;
  const bw = Math.max(2, step / 2 - 1.5);
  return (
    <div className={card}>
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-heading font-semibold text-forest">Flujo de caja del mes</h3>
        <div className="flex gap-3 text-xs text-gray-500">
          <span className="flex items-center gap-1"><i className="inline-block h-0.5 w-4 bg-forest" />Saldo</span>
          <span className="flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm bg-emerald-600" />Ingresos</span>
          <span className="flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm bg-rose-500" />Gastos</span>
        </div>
      </div>
      <svg viewBox={`0 0 ${W} 232`} className="h-auto w-full" role="img" aria-label="Flujo de caja diario">
        <line x1={0} x2={W} y1={100} y2={100} stroke="#eceee9" />
        <text x={W - 2} y={Math.max(12, yB(s.closing) - 6)} textAnchor="end" fontSize="11" fontWeight="600" fill="#1B4332">{money(s.closing)}</text>
        <path d={line} fill="none" stroke="#1B4332" strokeWidth={2.4} strokeLinejoin="round" />
        <line x1={0} x2={W} y1={yD(0)} y2={yD(0)} stroke="#d6d9d2" />
        {s.daily.map((d, i) => {
          const x = i * step;
          return (
            <g key={d.date}>
              <title>{`${dayLabel(d.date)} · ingresos ${formatCRC(d.income)} · gastos ${formatCRC(d.expenses)} · saldo ${money(d.balance)}`}</title>
              <rect x={x} y={0} width={step} height={232} fill="transparent" />
              {d.income > 0 && <rect x={x + 1} y={yD(d.income)} width={bw} height={yD(0) - yD(d.income)} rx={1.5} fill="#059669" />}
              {d.expenses > 0 && <rect x={x + 1 + bw} y={yD(d.expenses)} width={bw} height={yD(0) - yD(d.expenses)} rx={1.5} fill="#f43f5e" />}
              {(i === 0 || (i + 1) % 5 === 0) && <text x={x + step / 2} y={228} textAnchor="middle" fontSize="10" fill="#52796f">{i + 1}</text>}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

function LastMonths({ entries, month, settings }: { entries: FinanceEntry[]; month: string; settings: FinanceSettings }) {
  const months = Array.from({ length: 6 }, (_, i) => shiftMonth(month, i - 5));
  const rows = months.map((m) => monthSummary(entries, m, settings));
  const max = Math.max(1, ...rows.flatMap((r) => [r.income, r.expenses]));
  return (
    <div className={card}>
      <h3 className="mb-3 font-heading font-semibold text-forest">Últimos 6 meses</h3>
      <div className="flex h-44 items-end gap-2 sm:gap-4">
        {rows.map((r) => (
          <div key={r.month} className="flex flex-1 flex-col items-center gap-1" title={`${monthLabel(r.month)}: ingresos ${formatCRC(r.income)}, gastos ${formatCRC(r.expenses)}, ganancia ${money(r.net)}`}>
            <div className="flex h-32 w-full items-end justify-center gap-0.5">
              <div className="w-1/2 max-w-5 rounded-t bg-emerald-600" style={{ height: `${(r.income / max) * 100}%` }} />
              <div className="w-1/2 max-w-5 rounded-t bg-rose-500" style={{ height: `${(r.expenses / max) * 100}%` }} />
            </div>
            <span className={cn('text-[10px] font-semibold', r.net >= 0 ? 'text-emerald-700' : 'text-rose-700')}>{r.income || r.expenses ? `${r.net >= 0 ? '+' : '−'}${Math.round(Math.abs(r.net) / 1000)}k` : ''}</span>
            <span className="text-[10px] text-forest-muted">{monthLabel(r.month).slice(0, 3)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function EntryRow({ e, balance, onOpen }: { e: FinanceEntry; balance?: number; onOpen: (e: FinanceEntry) => void }) {
  const inc = e.type === 'ingreso';
  return (
    <button type="button" onClick={() => onOpen(e)} className="flex w-full items-center gap-3 border-t border-forest/5 px-4 py-3 text-left first:border-t-0 hover:bg-cream">
      <span className={cn('flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-lg font-bold', inc ? 'bg-emerald-100 text-emerald-700' : 'bg-rose-100 text-rose-700')}>{inc ? '+' : '−'}</span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-forest-dark">{e.description || e.category}</span>
        <span className="block truncate text-xs text-gray-500">
          {dayLabel(e.date)} · {e.category}{e.partner ? ` · ${e.partner}` : ''}{e.vehicle ? ` · ${vName(e.vehicle)}` : ''}{e.source === 'claude' ? ' · desde Claude' : ''}
        </span>
      </span>
      <span className="shrink-0 text-right">
        <span className={cn('block text-sm font-semibold', inc ? 'text-emerald-700' : 'text-rose-700')}>{inc ? '+' : '−'}{formatCRC(e.amount)}</span>
        {balance !== undefined && <span className="block text-[11px] text-gray-400">Saldo {money(balance)}</span>}
      </span>
    </button>
  );
}

/* ------------------------------------------------------------------ */
/* Period cut: several months or whole years                           */
/* ------------------------------------------------------------------ */
type Preset = '3' | '6' | '12' | 'año' | 'año-1' | 'libre';

function PeriodView({ data, busy, run }: { data: Data; busy: string; run: (key: string, fn: () => Promise<string | SheetLink | void>) => void }) {
  const now = todayCR().slice(0, 7);
  const year = Number(now.slice(0, 4));
  const [preset, setPreset] = useState<Preset>('6');
  const [custom, setCustom] = useState({ from: `${year}-01`, to: now });
  const range =
    preset === 'libre'
      ? custom
      : preset === 'año'
        ? { from: `${year}-01`, to: now }
        : preset === 'año-1'
          ? { from: `${year - 1}-01`, to: `${year - 1}-12` }
          : { from: shiftMonth(now, -Number(preset) + 1), to: now };
  const valid = /^\d{4}-\d{2}$/.test(range.from) && /^\d{4}-\d{2}$/.test(range.to) && range.from <= range.to;
  const p = useMemo(() => (valid ? periodSummary(data.entries, range.from, range.to, data.settings) : null), [data, range.from, range.to, valid]);
  const max = Math.max(1, ...(p?.months.flatMap((m) => [m.income, m.expenses]) ?? []));
  const btn = 'rounded-lg border border-forest/15 bg-white px-3 py-2 text-xs font-semibold text-forest hover:bg-cream disabled:opacity-50';
  const presets: [Preset, string][] = [['3', '3 meses'], ['6', '6 meses'], ['12', '12 meses'], ['año', `Año ${year}`], ['año-1', `Año ${year - 1}`], ['libre', 'Elegir']];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {presets.map(([id, label]) => (
          <button key={id} type="button" onClick={() => setPreset(id)} className={cn('rounded-full border px-3 py-1.5 text-sm', preset === id ? 'border-forest bg-forest text-white' : 'border-forest/15 bg-white text-forest')}>
            {label}
          </button>
        ))}
      </div>
      {preset === 'libre' && (
        <div className="grid grid-cols-2 gap-3 sm:max-w-md">
          <div><label className={labelCls}>Desde</label><input type="month" className={input} value={custom.from} onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} /></div>
          <div><label className={labelCls}>Hasta</label><input type="month" className={input} value={custom.to} onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} /></div>
        </div>
      )}
      {!p ? (
        <p className="text-sm text-rose-700">Elige un periodo válido.</p>
      ) : (
        <>
          <h3 className="font-heading text-lg font-semibold text-forest">Corte {periodLabel(p.from, p.to)}</h3>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <Kpi title="Ingresos" value={formatCRC(p.income)} tone="up" />
            <Kpi title="Gastos" value={formatCRC(p.expenses)} tone="down" />
            <Kpi title="Ganancia" value={money(p.net)} tone={p.net >= 0 ? 'up' : 'down'} sub={p.income ? `Margen ${Math.round(p.margin * 100)}%` : undefined} />
            <Kpi title="Promedio por mes" value={money(p.avgNet)} sub={`Saldo final ${money(p.closing)}`} />
          </div>

          <div className={card}>
            <h3 className="mb-3 font-heading font-semibold text-forest">Mes por mes</h3>
            <div className="overflow-x-auto">
              <div className="flex h-44 items-end gap-1.5" style={{ minWidth: `${p.months.length * 34}px` }}>
                {p.months.map((m) => (
                  <div key={m.month} className="flex flex-1 flex-col items-center gap-1" title={`${monthLabel(m.month)}: ingresos ${formatCRC(m.income)}, gastos ${formatCRC(m.expenses)}, ganancia ${money(m.net)}`}>
                    <span className={cn('text-[10px] font-semibold', m.net >= 0 ? 'text-emerald-700' : 'text-rose-700')}>{m.income || m.expenses ? `${m.net >= 0 ? '+' : '−'}${Math.round(Math.abs(m.net) / 1000)}k` : ''}</span>
                    <div className="flex h-28 w-full items-end justify-center gap-0.5">
                      <div className="w-1/2 max-w-4 rounded-t bg-emerald-600" style={{ height: `${(m.income / max) * 100}%` }} />
                      <div className="w-1/2 max-w-4 rounded-t bg-rose-500" style={{ height: `${(m.expenses / max) * 100}%` }} />
                    </div>
                    <span className="text-[10px] text-forest-muted">{monthLabel(m.month).slice(0, 3)}{p.from.slice(0, 4) !== p.to.slice(0, 4) ? ` ${m.month.slice(2, 4)}` : ''}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="overflow-x-auto rounded-2xl bg-white shadow-sm">
            <table className="w-full whitespace-nowrap text-xs sm:text-sm">
              <thead className="bg-sand-light text-left text-xs text-forest-muted">
                <tr><th className="px-2 py-2.5 sm:p-3">Mes</th><th className="px-2 py-2.5 sm:p-3 text-right">Ingresos</th><th className="px-2 py-2.5 sm:p-3 text-right">Gastos</th><th className="px-2 py-2.5 sm:p-3 text-right">Ganancia</th><th className="hidden px-2 py-2.5 sm:p-3 text-right sm:table-cell">Saldo final</th></tr>
              </thead>
              <tbody>
                {p.months.map((m) => (
                  <tr key={m.month} className="border-t border-forest/5">
                    <td className="px-2 py-2.5 sm:p-3 font-medium text-forest">
                      <span className="flex items-center gap-1.5">{data.closes.some((c) => c.month === m.month) && <IconLock className="h-3.5 w-3.5 text-forest-muted" />}<span className="sm:hidden">{monthLabel(m.month).slice(0, 3)} {m.month.slice(2, 4)}</span><span className="hidden sm:inline">{monthLabel(m.month)}</span></span>
                    </td>
                    <td className="px-2 py-2.5 sm:p-3 text-right">{formatCRC(m.income)}</td>
                    <td className="px-2 py-2.5 sm:p-3 text-right">{formatCRC(m.expenses)}</td>
                    <td className={cn('px-2 py-2.5 sm:p-3 text-right font-semibold', m.net >= 0 ? 'text-emerald-700' : 'text-rose-700')}>{money(m.net)}</td>
                    <td className="hidden px-2 py-2.5 sm:p-3 text-right sm:table-cell">{money(m.closing)}</td>
                  </tr>
                ))}
                <tr className="border-t-2 border-forest/20 bg-cream font-semibold">
                  <td className="px-2 py-2.5 sm:p-3 text-forest">Total</td>
                  <td className="px-2 py-2.5 sm:p-3 text-right">{formatCRC(p.income)}</td>
                  <td className="px-2 py-2.5 sm:p-3 text-right">{formatCRC(p.expenses)}</td>
                  <td className={cn('px-2 py-2.5 sm:p-3 text-right', p.net >= 0 ? 'text-emerald-700' : 'text-rose-700')}>{money(p.net)}</td>
                  <td className="hidden px-2 py-2.5 sm:p-3 text-right sm:table-cell">{money(p.closing)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          {p.best && (
            <p className="text-sm text-forest-muted">
              Mejor mes: <b className="text-forest">{monthLabel(p.best.month)}</b> ({money(p.best.net)}){p.worst && <> · Más bajo: <b className="text-forest">{monthLabel(p.worst.month)}</b> ({money(p.worst.net)})</>}
            </p>
          )}

          <div className="grid gap-3 sm:gap-4 md:grid-cols-2">
            <Bars title="Gastos por socio" data={p.expenseByPartner} color="bg-amber" empty="Sin gastos en el periodo." />
            <Bars title="Gastos por categoría" data={p.expenseByCategory} color="bg-rose-500" empty="Sin gastos en el periodo." />
          </div>

          <div className={card}>
            <h3 className="mb-3 font-heading font-semibold text-forest">Descargar el corte</h3>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!!busy}
                onClick={() => run('pdf-periodo', async () => {
                  const { buildFinancePdf } = await import('@/lib/panel/financePdf');
                  (await buildFinancePdf('periodo', null, p)).save(`sloth-corte-${p.from}-a-${p.to}.pdf`);
                })}
                className="rounded-lg bg-forest px-3 py-2 text-xs font-semibold text-white hover:bg-forest-light disabled:opacity-50"
              >
                {busy === 'pdf-periodo' ? '…' : 'PDF con estadísticas'}
              </button>
              {data.sheets && (
                <button
                  type="button"
                  className={btn}
                  disabled={!!busy}
                  onClick={() => run('sheets-periodo', () => sheetsExport({ what: 'periodo', from: p.from, to: p.to }, false))}
                >
                  {busy === 'sheets-periodo' ? '…' : 'Google Sheets'}
                </button>
              )}
              {data.sheets && (
                <button type="button" className={btn} disabled={!!busy} onClick={() => run('excel-periodo', () => sheetsExport({ what: 'periodo', from: p.from, to: p.to }, true))}>
                  {busy === 'excel-periodo' ? '…' : 'Excel'}
                </button>
              )}
              <button
                type="button"
                className={btn}
                onClick={() => download(
                  `sloth-corte-${p.from}-a-${p.to}.csv`,
                  toCsv([['Mes', 'Ingresos', 'Gastos', 'Ganancia', 'Saldo final'], ...p.months.map((m) => [monthLabel(m.month), m.income, m.expenses, m.net, m.closing]), ['Total', p.income, p.expenses, p.net, p.closing]]),
                  'text/csv;charset=utf-8',
                )}
              >
                CSV
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Main                                                                */
/* ------------------------------------------------------------------ */
export default function FinanceTab() {
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState('');
  const [toast, setToast] = useState('');
  const [link, setLink] = useState<SheetLink | null>(null);
  const [fail, setFail] = useState('');
  const [month, setMonth] = useState(todayCR().slice(0, 7));
  const [view, setView] = useState<View>('resumen');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [filter, setFilter] = useState<'todos' | EntryType>('todos');
  const [busy, setBusy] = useState('');

  const load = useCallback(async () => {
    try {
      const res = await fetch(API, { cache: 'no-store' });
      if (res.status === 401) return window.location.replace('/panel/login');
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || `Error ${res.status}`);
      setData(d);
      setError('');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudieron cargar las finanzas.');
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch from the server
    load();
  }, [load]);

  const notify = (msg: string) => {
    setToast(msg);
    // The message shows at the top; on the phone the buttons are far below it.
    window.scrollTo({ top: 0, behavior: 'smooth' });
    setTimeout(() => setToast(''), 12000);
  };

  const s = useMemo(() => (data ? monthSummary(data.entries, month, data.settings) : null), [data, month]);
  const closed = data?.closes.find((c) => c.month === month);
  const today = todayCR();

  const newEntry = (type: EntryType, partner?: FinanceEntry['partner']) => {
    if (closed) return notify(`${monthLabel(month)} está cerrado. Reábrelo en "Cierres" para agregar movimientos.`);
    const date = monthOf(today) === month ? today : `${month}-01`;
    setDraft({ type, date, amount: 0, category: type === 'gasto' ? EXPENSE_CATEGORIES[0] : INCOME_CATEGORIES[0], description: '', partner: partner ?? '', method: '' });
  };

  const run = async (key: string, fn: () => Promise<string | SheetLink | void>) => {
    setBusy(key);
    setFail('');
    setLink(null);
    try {
      const out = await fn();
      if (typeof out === 'string') notify(out);
      else if (out) {
        setLink(out);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      }
      await load();
    } catch (e) {
      // Errors stay on screen until closed, so they can be read or screenshotted.
      setFail(e instanceof Error ? e.message : 'Error');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setBusy('');
    }
  };

  const closeMonth = () =>
    run('close', async () => {
      if (!s) return;
      if (!window.confirm(`¿Cerrar ${monthLabel(month)}?\n\nIngresos ${formatCRC(s.income)}\nGastos ${formatCRC(s.expenses)}\nGanancia ${money(s.net)}\nSaldo final ${money(s.closing)}\n\nDespués no se podrán cambiar sus movimientos (salvo que lo reabras).`)) return;
      const d = await post({ action: 'close', month });
      return `${monthLabel(month)} cerrado con saldo final ${money(d.close.closing)}.${d.sheets === 'ok' ? ' Guardado en Google Sheets.' : ''}`;
    });

  const importReservations = () =>
    run('import', async () => {
      const d = await post({ action: 'import', month });
      return d.added ? `Se agregaron ${d.added} ingreso${d.added === 1 ? '' : 's'} de reservas confirmadas de ${monthLabel(month)}.` : 'No hay reservas confirmadas nuevas para agregar en este mes.';
    });

  const toSheets = (what: 'gastos' | 'ingresos' | 'reporte', excel = false) => run(`${excel ? 'excel' : 'sheets'}-${what}`, () => sheetsExport({ month, what }, excel));

  const toPdf = (kind: 'gastos' | 'ingresos' | 'reporte') =>
    run(`pdf-${kind}`, async () => {
      if (!s) return;
      const { buildFinancePdf } = await import('@/lib/panel/financePdf');
      const doc = await buildFinancePdf(kind, s);
      doc.save(`sloth-${kind}-${month}.pdf`);
    });

  const toCsvFile = (type: EntryType) => {
    if (!s) return;
    download(`sloth-${type === 'gasto' ? 'gastos' : 'ingresos'}-${month}.csv`, toCsv(entryRows(s.entries, type, vName)), 'text/csv;charset=utf-8');
  };

  if (error) return <p className="rounded-xl bg-rose-50 p-4 text-sm text-rose-700"><IconAlert className="mr-1 inline h-4 w-4 align-[-3px]" />{error}</p>;
  if (!data || !s) return <p className="text-sm text-forest-muted">Cargando finanzas…</p>;

  const cashNow = data.entries.filter((e) => e.date <= today).reduce((a, e) => a + (e.type === 'ingreso' ? e.amount : -e.amount), data.settings.initialBalance || 0);
  const shown = s.entries.map((e, i) => ({ e, bal: s.balances[i] })).filter(({ e }) => filter === 'todos' || e.type === filter).reverse();
  const prev = monthSummary(data.entries, shiftMonth(month, -1), data.settings);
  const delta = (a: number, b: number) => (b ? `${a >= b ? '+' : '−'}${Math.abs(Math.round(((a - b) / b) * 100))}% vs mes anterior` : undefined);
  const exportBtn = 'rounded-lg border border-forest/15 bg-white px-3 py-2 text-xs font-semibold text-forest hover:bg-cream disabled:opacity-50';

  return (
    <div className="space-y-4">
      {toast && <p className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">{toast}</p>}
      {busy.startsWith('sheets') || busy.startsWith('excel') ? (
        <p className="rounded-xl bg-cream p-4 text-sm text-forest">Preparando la hoja con gráficas. Puede tardar unos 20 segundos, no cierres esta pantalla.</p>
      ) : null}
      {link && (
        <div className="flex flex-col gap-3 rounded-xl bg-emerald-50 p-4 sm:flex-row sm:items-center">
          <p className="flex-1 text-sm text-emerald-800"><IconCheck className="mr-1 inline h-4 w-4 align-[-3px]" />{link.text}</p>
          <div className="flex gap-2">
            <a href={link.href} target="_blank" rel="noopener noreferrer" className="flex-1 rounded-lg bg-forest px-4 py-2.5 text-center text-sm font-semibold text-white sm:flex-none">{link.label}</a>
            <button type="button" onClick={() => setLink(null)} aria-label="Cerrar" className="rounded-lg border border-emerald-200 bg-white px-3 text-sm text-emerald-800">×</button>
          </div>
        </div>
      )}
      {fail && (
        <div className="flex items-start gap-3 rounded-xl bg-rose-50 p-4 text-sm text-rose-700">
          <p className="flex-1"><IconAlert className="mr-1 inline h-4 w-4 align-[-3px]" />{fail}</p>
          <button type="button" onClick={() => setFail('')} aria-label="Cerrar" className="text-rose-700">×</button>
        </div>
      )}

      {/* Month + actions */}
      <div className={cn('flex flex-col gap-3 lg:flex-row lg:items-center', view === 'periodo' && 'hidden')}>
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setMonth((m) => shiftMonth(m, -1))} aria-label="Mes anterior" className="h-10 w-10 rounded-xl border border-forest/20 bg-white">‹</button>
          <div className="flex-1 text-center lg:min-w-48">
            <div className="font-heading text-lg font-semibold text-forest">{monthLabel(month)}</div>
            <div className={cn('text-xs font-medium', closed ? 'text-forest-muted' : 'text-amber-dark')}>{closed ? <><IconLock className="mr-1 inline h-3.5 w-3.5 align-[-2px]" />Cerrado el {closed.closedAt.slice(0, 10)}</> : 'Mes abierto'}</div>
          </div>
          <button type="button" onClick={() => setMonth((m) => shiftMonth(m, 1))} aria-label="Mes siguiente" className="h-10 w-10 rounded-xl border border-forest/20 bg-white">›</button>
        </div>
        <div className="grid grid-cols-2 gap-2 lg:ml-auto lg:flex">
          <button type="button" onClick={() => newEntry('gasto')} className="rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white">− Gasto</button>
          <button type="button" onClick={() => newEntry('ingreso')} className="rounded-xl bg-emerald-600 px-4 py-2.5 text-sm font-semibold text-white">+ Ingreso</button>
          {!closed && month <= today.slice(0, 7) && (
            <button type="button" onClick={closeMonth} disabled={busy === 'close'} className="col-span-2 rounded-xl bg-forest-dark px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50">
              {busy === 'close' ? 'Cerrando…' : 'Cerrar mes'}
            </button>
          )}
        </div>
      </div>

      {/* Sub tabs */}
      <div className="grid grid-cols-5 rounded-xl bg-white p-1 shadow-sm sm:inline-grid">
        {([['resumen', 'Mes', 'Resumen'], ['movimientos', 'Lista', 'Movimientos'], ['socios', 'Socios', 'Socios'], ['cierres', 'Cierres', 'Cierres'], ['periodo', 'Corte', 'Corte de periodo']] as const).map(([id, short, label]) => (
          <button key={id} type="button" onClick={() => setView(id)} className={cn('rounded-lg px-1 py-2 text-xs font-medium sm:px-4 sm:text-sm', view === id ? 'bg-forest text-white' : 'text-forest')}>
            <span className="sm:hidden">{short}</span><span className="hidden sm:inline">{label}</span>
          </button>
        ))}
      </div>

      {view === 'resumen' && (
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            <Kpi title="Ingresos" value={formatCRC(s.income)} tone="up" sub={delta(s.income, prev.income)} />
            <Kpi title="Gastos" value={formatCRC(s.expenses)} tone="down" sub={delta(s.expenses, prev.expenses)} />
            <Kpi title="Ganancia" value={money(s.net)} tone={s.net >= 0 ? 'up' : 'down'} sub={s.income ? `Margen ${Math.round(s.margin * 100)}%` : undefined} />
            <Kpi title="Saldo de caja" value={money(s.closing)} sub={`Inició el mes con ${money(s.opening)}`} />
          </div>
          <FlowChart s={s} />
          <div className="grid gap-3 sm:gap-4 md:grid-cols-2">
            <Bars title="Gastos por categoría" data={s.expenseByCategory} color="bg-rose-500" empty="Sin gastos este mes." />
            <Bars title="Gastos por socio" data={s.expenseByPartner} color="bg-amber" empty="Sin gastos este mes." />
            <Bars title="Ingresos por categoría" data={s.incomeByCategory} color="bg-emerald-600" empty="Sin ingresos este mes." />
            <LastMonths entries={data.entries} month={month} settings={data.settings} />
          </div>
          {Object.keys(s.expenseByVehicle).length > 0 && (
            <Bars title="Gastos por vehículo" data={Object.fromEntries(Object.entries(s.expenseByVehicle).map(([k, v]) => [vName(k), v]))} color="bg-forest" empty="" />
          )}

          {/* Exports */}
          <div className={card}>
            <h3 className="mb-1 font-heading font-semibold text-forest">Descargar y exportar</h3>
            <p className="mb-3 text-xs text-forest-muted">
              {data.sheets ? 'Google Sheets conectado: cada cambio se guarda en la hoja "Movimientos". Excel y Google Sheets salen con gráficas.' : 'Google Sheets aún no está conectado; mientras tanto el CSV abre directo en Google Sheets o Excel.'}
            </p>
            <div className="space-y-3">
              {([['gastos', 'Solo gastos', 'gasto'], ['ingresos', 'Solo ingresos', 'ingreso']] as const).map(([k, label, type]) => (
                <div key={k} className="flex flex-wrap items-center gap-2">
                  <span className="w-full text-sm font-medium sm:w-32">{label}</span>
                  <button type="button" className={exportBtn} disabled={!!busy} onClick={() => toPdf(k)}>{busy === `pdf-${k}` ? '…' : 'PDF'}</button>
                  {data.sheets && <button type="button" className={exportBtn} disabled={!!busy} onClick={() => toSheets(k, true)}>{busy === `excel-${k}` ? '…' : 'Excel'}</button>}
                  {data.sheets && <button type="button" className={exportBtn} disabled={!!busy} onClick={() => toSheets(k)}>{busy === `sheets-${k}` ? '…' : 'Google Sheets'}</button>}
                  <button type="button" className={exportBtn} onClick={() => toCsvFile(type)}>CSV</button>
                </div>
              ))}
              <div className="flex flex-wrap items-center gap-2">
                <span className="w-full text-sm font-medium sm:w-32">Reporte completo</span>
                <button type="button" className="rounded-lg bg-forest px-3 py-2 text-xs font-semibold text-white hover:bg-forest-light disabled:opacity-50" disabled={!!busy} onClick={() => toPdf('reporte')}>{busy === 'pdf-reporte' ? '…' : 'PDF con estadísticas'}</button>
                {data.sheets && <button type="button" className={exportBtn} disabled={!!busy} onClick={() => toSheets('reporte', true)}>{busy === 'excel-reporte' ? '…' : 'Excel con gráficas'}</button>}
                {data.sheets && <button type="button" className={exportBtn} disabled={!!busy} onClick={() => toSheets('reporte')}>{busy === 'sheets-reporte' ? '…' : 'Google Sheets'}</button>}
              </div>
            </div>
          </div>
          <p className="text-xs text-forest-muted">Saldo de caja hoy: <b>{money(cashNow)}</b>. Los gastos de cada socio se rebajan del saldo.</p>
        </>
      )}

      {view === 'periodo' && <PeriodView data={data} busy={busy} run={run} />}

      {view === 'movimientos' && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <div className="grid grid-cols-3 rounded-xl bg-white p-1 shadow-sm">
              {(['todos', 'ingreso', 'gasto'] as const).map((t) => (
                <button key={t} type="button" onClick={() => setFilter(t)} className={cn('rounded-lg px-3 py-1.5 text-sm', filter === t ? 'bg-forest text-white' : 'text-forest')}>
                  {t === 'todos' ? 'Todos' : t === 'ingreso' ? 'Ingresos' : 'Gastos'}
                </button>
              ))}
            </div>
            {!closed && (
              <button type="button" onClick={importReservations} disabled={busy === 'import'} className="rounded-xl border border-forest/20 bg-white px-3 py-2 text-sm font-medium text-forest disabled:opacity-50">
                {busy === 'import' ? 'Agregando…' : 'Agregar ingresos de reservas'}
              </button>
            )}
          </div>
          <div className="overflow-hidden rounded-2xl bg-white shadow-sm">
            {shown.length ? shown.map(({ e, bal }) => <EntryRow key={e.id} e={e} balance={filter === 'todos' ? bal : undefined} onOpen={(x) => (closed ? notify('Este mes está cerrado.') : setDraft(x))} />) : <p className="p-6 text-center text-sm text-gray-500">No hay movimientos en {monthLabel(month)}.</p>}
          </div>
          <div className="flex justify-between rounded-2xl bg-sand-light px-4 py-3 text-sm">
            <span>Saldo inicial <b>{money(s.opening)}</b></span>
            <span>Saldo final <b>{money(s.closing)}</b></span>
          </div>
        </div>
      )}

      {view === 'socios' && (
        <div className="grid gap-3 sm:gap-4 md:grid-cols-2">
          {PARTNERS.map((p) => {
            const list = s.entries.filter((e) => e.partner === p);
            const spent = list.filter((e) => e.type === 'gasto').reduce((a, e) => a + e.amount, 0);
            const put = list.filter((e) => e.type === 'ingreso').reduce((a, e) => a + e.amount, 0);
            const year = data.entries.filter((e) => e.partner === p && e.type === 'gasto' && e.date.startsWith(month.slice(0, 4))).reduce((a, e) => a + e.amount, 0);
            return (
              <div key={p} className="overflow-hidden rounded-2xl bg-white shadow-sm">
                <div className="flex items-center gap-3 p-4">
                  <span className="flex h-11 w-11 items-center justify-center rounded-full bg-forest font-heading text-lg font-bold text-white">{p.slice(0, 1)}</span>
                  <div className="min-w-0 flex-1">
                    <div className="font-heading font-semibold text-forest">{p}</div>
                    <div className="text-xs text-gray-500">Gastos {monthLabel(month)}: <b className="text-rose-700">{formatCRC(spent)}</b>{put ? <> · Aportes: <b className="text-emerald-700">{formatCRC(put)}</b></> : null}</div>
                    <div className="text-xs text-gray-400">En {month.slice(0, 4)}: {formatCRC(year)}</div>
                  </div>
                  <button type="button" onClick={() => newEntry('gasto', p)} className="shrink-0 rounded-xl bg-rose-600 px-3 py-2 text-sm font-semibold text-white">− Gasto</button>
                </div>
                {list.length > 0 && (
                  <div className="border-t border-forest/5">
                    {[...list].reverse().slice(0, 6).map((e) => <EntryRow key={e.id} e={e} onOpen={(x) => (closed ? notify('Este mes está cerrado.') : setDraft(x))} />)}
                    {list.length > 6 && <p className="px-4 py-2 text-xs text-gray-400">y {list.length - 6} más en Movimientos</p>}
                  </div>
                )}
              </div>
            );
          })}
          <p className="text-xs text-forest-muted md:col-span-2">Cada socio también puede registrar gastos desde su Claude con el conector Sloth Panel: &quot;Registra un gasto de ₡25.000 de gasolina, lo pagó Carlos&quot;.</p>
        </div>
      )}

      {view === 'cierres' && (
        <div className="space-y-3">
          <div className="overflow-hidden rounded-2xl bg-white shadow-sm">
            {[...data.closes].sort((a, b) => b.month.localeCompare(a.month)).map((c, i) => (
              <div key={c.month} className="flex flex-wrap items-center gap-3 border-t border-forest/5 px-4 py-3 first:border-t-0">
                <button type="button" onClick={() => { setMonth(c.month); setView('resumen'); }} className="min-w-0 flex-1 text-left">
                  <div className="flex items-center gap-1.5 font-medium text-forest"><IconLock className="h-4 w-4" />{monthLabel(c.month)}</div>
                  <div className="text-xs text-gray-500">
                    Ingresos {formatCRC(c.income)} · Gastos {formatCRC(c.expenses)} · Ganancia <b className={c.net >= 0 ? 'text-emerald-700' : 'text-rose-700'}>{money(c.net)}</b>
                  </div>
                </button>
                <div className="text-right">
                  <div className="text-xs text-gray-400">Saldo final</div>
                  <div className="font-semibold">{money(c.closing)}</div>
                </div>
                {i === 0 && (
                  <button
                    type="button"
                    onClick={() => run('reopen', async () => {
                      if (!window.confirm(`¿Reabrir ${monthLabel(c.month)}? Podrás cambiar sus movimientos y luego cerrarlo de nuevo.`)) return;
                      await post({ action: 'reopen', month: c.month });
                      return `${monthLabel(c.month)} reabierto.`;
                    })}
                    className="rounded-lg px-3 py-1.5 text-xs font-medium text-forest-muted hover:bg-cream"
                  >
                    Reabrir
                  </button>
                )}
              </div>
            ))}
            {!data.closes.length && <p className="p-6 text-center text-sm text-gray-500">Todavía no hay meses cerrados.</p>}
          </div>
          <div className={card}>
            <label className={labelCls}>Saldo inicial de caja (antes del primer movimiento)</label>
            <div className="flex gap-2">
              <input
                key={data.settings.initialBalance}
                className={input}
                inputMode="numeric"
                defaultValue={String(data.settings.initialBalance || '')}
                disabled={data.closes.length > 0}
                id="initial-balance"
                placeholder="0"
              />
              <button
                type="button"
                disabled={data.closes.length > 0 || busy === 'settings'}
                onClick={() => run('settings', async () => {
                  const el = document.getElementById('initial-balance') as HTMLInputElement | null;
                  await post({ action: 'settings', initialBalance: Number((el?.value ?? '').replace(/[^\d-]/g, '')) || 0 });
                  return 'Saldo inicial guardado.';
                })}
                className="shrink-0 rounded-xl bg-forest px-4 text-sm font-semibold text-white disabled:opacity-40"
              >
                Guardar
              </button>
            </div>
            <p className="mt-2 text-xs text-gray-500">Cerrar mes guarda el resumen (ingresos, gastos, ganancia y saldo) y bloquea sus movimientos. El saldo final pasa como saldo inicial del mes siguiente.</p>
          </div>
        </div>
      )}

      {draft && (
        <EntryForm
          key={draft.id ?? 'new'}
          draft={draft}
          onClose={() => setDraft(null)}
          onSaved={(msg) => {
            setDraft(null);
            notify(msg);
            load();
          }}
        />
      )}
    </div>
  );
}
