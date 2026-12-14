// Google Sheets sync through a small Google Apps Script web app that lives in
// the owners' spreadsheet (see docs/google-sheets.md). The panel POSTs tabs as
// plain rows; the script writes them and answers with the spreadsheet URL.
//   GOOGLE_SHEETS_WEBHOOK_URL  the web app URL (…/macros/s/…/exec)
//   GOOGLE_SHEETS_SECRET       the same secret pasted in the script
import { fleet } from './fleet';
import {
  byDate,
  entryRows,
  monthLabel,
  monthSummary,
  periodLabel,
  periodSummary,
  signed,
  type EntryType,
  type FinanceEntry,
  type FinanceSettings,
  type MonthClose,
} from './finance';

export interface SheetTab {
  name: string;
  rows: (string | number)[][];
  money?: number[]; // 1-based columns formatted as colones
}

const vName = (slug: string) => fleet.find((v) => v.slug === slug)?.name ?? slug;

export function sheetsConfigured(): boolean {
  return Boolean(process.env.GOOGLE_SHEETS_WEBHOOK_URL && process.env.GOOGLE_SHEETS_SECRET);
}

export async function pushTabs(tabs: SheetTab[]): Promise<{ url?: string }> {
  if (!sheetsConfigured()) throw new Error('Google Sheets no está conectado todavía (faltan GOOGLE_SHEETS_WEBHOOK_URL y GOOGLE_SHEETS_SECRET).');
  // Every row must have the same width for the Sheets API.
  const norm = tabs.map((t) => {
    const w = Math.max(1, ...t.rows.map((r) => r.length));
    return { ...t, rows: t.rows.map((r) => [...r, ...Array(w - r.length).fill('')]) };
  });
  const res = await fetch(process.env.GOOGLE_SHEETS_WEBHOOK_URL!, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ secret: process.env.GOOGLE_SHEETS_SECRET, sheets: norm }),
    redirect: 'follow',
    cache: 'no-store',
  });
  const text = await res.text();
  let data: { ok?: boolean; url?: string; error?: string } = {};
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error(`Google Sheets respondió algo inesperado (HTTP ${res.status}). Revisa que el script esté publicado con acceso "Cualquier usuario".`);
  }
  if (!data.ok) throw new Error(data.error || 'Google Sheets rechazó los datos.');
  return { url: data.url };
}

/* ------------------------------ tab builders ------------------------------ */
export function ledgerTab(entries: FinanceEntry[], settings: FinanceSettings): SheetTab {
  let bal = settings.initialBalance || 0;
  const rows: (string | number)[][] = [['Fecha', 'Tipo', 'Categoría', 'Descripción', 'Socio', 'Método', 'Vehículo', 'Ingreso', 'Gasto', 'Saldo']];
  rows.push(['', '', '', 'Saldo inicial', '', '', '', '', '', bal]);
  for (const e of [...entries].sort(byDate)) {
    bal += signed(e);
    rows.push([
      e.date,
      e.type === 'ingreso' ? 'Ingreso' : 'Gasto',
      e.category,
      e.description,
      e.partner,
      e.method,
      e.vehicle ? vName(e.vehicle) : '',
      e.type === 'ingreso' ? e.amount : '',
      e.type === 'gasto' ? e.amount : '',
      bal,
    ]);
  }
  return { name: 'Movimientos', rows, money: [8, 9, 10] };
}

export function closesTab(closes: MonthClose[]): SheetTab {
  const rows: (string | number)[][] = [['Mes', 'Saldo inicial', 'Ingresos', 'Gastos', 'Ganancia', 'Saldo final', 'Movimientos', 'Cerrado el', 'Nota']];
  for (const c of [...closes].sort((a, b) => a.month.localeCompare(b.month))) {
    rows.push([monthLabel(c.month), c.opening, c.income, c.expenses, c.net, c.closing, c.entries, c.closedAt.slice(0, 10), c.note ?? '']);
  }
  return { name: 'Cierres', rows, money: [2, 3, 4, 5, 6] };
}

export function typeTab(entries: FinanceEntry[], month: string, type: EntryType): SheetTab {
  const list = entries.filter((e) => e.date.startsWith(month));
  const rows = entryRows(list, type, vName);
  const total = list.filter((e) => e.type === type).reduce((s, e) => s + e.amount, 0);
  rows.push([], ['', '', '', '', '', 'TOTAL', total]);
  return { name: `${type === 'gasto' ? 'Gastos' : 'Ingresos'} ${month}`, rows, money: [7] };
}

export function reportTab(entries: FinanceEntry[], month: string, settings: FinanceSettings): SheetTab {
  const s = monthSummary(entries, month, settings);
  const rows: (string | number)[][] = [
    [`Reporte ${monthLabel(month)}`, ''],
    ['Saldo inicial', s.opening],
    ['Ingresos', s.income],
    ['Gastos', s.expenses],
    ['Ganancia del mes', s.net],
    ['Margen', s.income ? `${Math.round(s.margin * 100)}%` : '—'],
    ['Saldo final', s.closing],
    [],
    ['Gastos por socio', ''],
    ...Object.entries(s.expenseByPartner).sort((a, b) => b[1] - a[1]),
    [],
    ['Gastos por categoría', ''],
    ...Object.entries(s.expenseByCategory).sort((a, b) => b[1] - a[1]),
    [],
    ['Ingresos por categoría', ''],
    ...Object.entries(s.incomeByCategory).sort((a, b) => b[1] - a[1]),
    [],
    ['Flujo diario', 'Ingresos', 'Gastos', 'Saldo'],
    ...s.daily.filter((d) => d.income || d.expenses).map((d) => [d.date, d.income, d.expenses, d.balance]),
  ];
  return { name: `Reporte ${month}`, rows, money: [2, 3, 4] };
}

export function periodTab(entries: FinanceEntry[], from: string, to: string, settings: FinanceSettings): SheetTab {
  const p = periodSummary(entries, from, to, settings);
  const rows: (string | number)[][] = [
    ['Mes', 'Saldo inicial', 'Ingresos', 'Gastos', 'Ganancia', 'Saldo final'],
    ...p.months.map((m) => [monthLabel(m.month), m.opening, m.income, m.expenses, m.net, m.closing]),
    ['TOTAL', p.opening, p.income, p.expenses, p.net, p.closing],
    [],
    [`Corte ${periodLabel(from, to)}`, ''],
    ['Promedio de ganancia por mes', p.avgNet],
    ['Margen', p.income ? `${Math.round(p.margin * 100)}%` : '—'],
    [],
    ['Gastos por socio', ''],
    ...Object.entries(p.expenseByPartner).sort((a, b) => b[1] - a[1]),
    [],
    ['Gastos por categoría', ''],
    ...Object.entries(p.expenseByCategory).sort((a, b) => b[1] - a[1]),
    [],
    ['Ingresos por categoría', ''],
    ...Object.entries(p.incomeByCategory).sort((a, b) => b[1] - a[1]),
  ];
  return { name: from === to ? `Corte ${from}` : `Corte ${from} a ${to}`, rows, money: [2, 3, 4, 5, 6] };
}
