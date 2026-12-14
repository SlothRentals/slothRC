// Google Sheets sync through a small Google Apps Script web app that lives in
// the owners' spreadsheet (see docs/google-sheets.md). The panel POSTs each tab
// as plain rows plus styling and chart specs; the script writes the cells,
// formats them, draws the charts and answers with the spreadsheet URL.
//   GOOGLE_SHEETS_WEBHOOK_URL  the web app URL (…/macros/s/…/exec)
//   GOOGLE_SHEETS_SECRET       the same secret pasted in the script
import { fleet } from './fleet';
import {
  byDate,
  monthLabel,
  monthSummary,
  periodLabel,
  periodSummary,
  shiftMonth,
  PAY_METHODS,
  signed,
  type EntryType,
  type FinanceEntry,
  type FinanceSettings,
  type MonthClose,
} from './finance';

type Cell = string | number;

export interface SheetRange {
  row: number; // 1-based
  col: number; // 1-based
  numRows: number;
  numCols: number;
}

export interface SheetChart {
  type: 'pie' | 'column' | 'bar' | 'line' | 'combo';
  title: string;
  ranges: SheetRange[]; // the first range holds the labels; ranges include the header row
  lineSeries?: number[]; // combo: series drawn as lines
  colors?: string[];
  anchorRow: number;
  anchorCol: number;
  width?: number;
  height?: number;
}

export interface SheetTab {
  name: string;
  rows: Cell[][];
  money?: number[]; // 1-based columns formatted as colones
  headerRows?: number[]; // dark green table headers
  titleRows?: number[]; // big section titles
  totalRows?: number[]; // bold, top border
  colWidths?: Record<number, number>;
  charts?: SheetChart[];
}

const GREEN = '#059669';
const RED = '#f43f5e';
const FOREST = '#1B4332';
const AMBER = '#D4A017';
const PALETTE = [FOREST, AMBER, '#2d6a4f', '#e76f51', '#52796f', '#f4a261', '#6c8ead', '#9b5de5', '#bc4749', '#90a955', '#606c38', '#264653', '#e9c46a'];

const vName = (slug: string) => fleet.find((v) => v.slug === slug)?.name ?? slug;
const method = (m: string) => PAY_METHODS.find((x) => x.id === m)?.label ?? '';
const sorted = (o: Record<string, number>) => Object.entries(o).sort((a, b) => b[1] - a[1]);
const crc = (n: number) => `₡${Math.round(n).toLocaleString('es-CR')}`;

export function sheetsConfigured(): boolean {
  return Boolean(process.env.GOOGLE_SHEETS_WEBHOOK_URL && process.env.GOOGLE_SHEETS_SECRET);
}

/** Excel download link of the Google spreadsheet (charts included). */
export function excelUrl(url?: string): string | undefined {
  const id = url?.match(/\/spreadsheets\/d\/([\w-]+)/)?.[1];
  return id ? `https://docs.google.com/spreadsheets/d/${id}/export?format=xlsx` : undefined;
}

export async function pushTabs(tabs: SheetTab[]): Promise<{ url?: string; excel?: string }> {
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
  return { url: data.url, excel: excelUrl(data.url) };
}

/* --------------------------- small tab builder --------------------------- */
class Tab {
  rows: Cell[][] = [];
  headerRows: number[] = [];
  titleRows: number[] = [];
  totalRows: number[] = [];
  charts: SheetChart[] = [];
  private chartSlot = 0;
  constructor(
    public name: string,
    private chartCol: number,
  ) {}

  add(...rows: Cell[][]): number {
    this.rows.push(...rows);
    return this.rows.length; // 1-based index of the last row added
  }
  title(text: string) {
    this.titleRows.push(this.add([text]));
  }
  /** Adds a header + data table and returns its range (header included, total excluded). */
  table(header: Cell[], data: Cell[][], total?: Cell[]): SheetRange {
    const row = this.add(header);
    this.headerRows.push(row);
    if (data.length) this.add(...data);
    if (total) this.totalRows.push(this.add(total));
    return { row, col: 1, numRows: data.length + 1, numCols: header.length };
  }
  /** Charts stack in a gallery column to the right of the data. */
  chart(c: Omit<SheetChart, 'anchorRow' | 'anchorCol'>) {
    const height = c.height ?? 320;
    this.charts.push({ ...c, anchorRow: 2 + this.chartSlot, anchorCol: this.chartCol, height, width: c.width ?? 560 });
    this.chartSlot += Math.ceil(height / 21) + 2;
  }
  done(extra: Partial<SheetTab> = {}): SheetTab {
    return { name: this.name, rows: this.rows, headerRows: this.headerRows, titleRows: this.titleRows, totalRows: this.totalRows, charts: this.charts, ...extra };
  }
}

const col = (r: SheetRange, c: number, n = 1): SheetRange => ({ row: r.row, col: c, numRows: r.numRows, numCols: n });

function breakdown(t: Tab, title: string, data: Record<string, number>, chart: 'pie' | 'bar' = 'pie') {
  const items = sorted(data);
  const total = Math.max(1, items.reduce((s, i) => s + i[1], 0));
  t.add([]);
  const r = t.table([title, 'Monto', '%'], items.map(([k, v]) => [k, v, `${Math.round((v / total) * 100)}%`]));
  if (items.length) t.chart({ type: chart, title, ranges: [col(r, 1, 2)], colors: chart === 'pie' ? PALETTE : [FOREST] });
}

/* ------------------------------ tab builders ------------------------------ */
export function ledgerTab(entries: FinanceEntry[], settings: FinanceSettings): SheetTab {
  const t = new Tab('Movimientos', 12);
  let bal = settings.initialBalance || 0;
  const rows: Cell[][] = [['', '', '', 'Saldo inicial', '', '', '', '', '', bal]];
  for (const e of [...entries].sort(byDate)) {
    bal += signed(e);
    rows.push([e.date, e.type === 'ingreso' ? 'Ingreso' : 'Gasto', e.category, e.description, e.partner, method(e.method), e.vehicle ? vName(e.vehicle) : '', e.type === 'ingreso' ? e.amount : '', e.type === 'gasto' ? e.amount : '', bal]);
  }
  const r = t.table(['Fecha', 'Tipo', 'Categoría', 'Descripción', 'Socio', 'Método', 'Vehículo', 'Ingreso', 'Gasto', 'Saldo'], rows);
  if (entries.length > 1) t.chart({ type: 'line', title: 'Saldo de caja', ranges: [col(r, 1), col(r, 10)], colors: [FOREST], width: 640 });
  return t.done({ money: [8, 9, 10], colWidths: { 4: 260 } });
}

export function closesTab(closes: MonthClose[]): SheetTab {
  const t = new Tab('Cierres', 11);
  const list = [...closes].sort((a, b) => a.month.localeCompare(b.month));
  const r = t.table(
    ['Mes', 'Saldo inicial', 'Ingresos', 'Gastos', 'Ganancia', 'Saldo final', 'Movimientos', 'Cerrado el', 'Nota'],
    list.map((c) => [monthLabel(c.month), c.opening, c.income, c.expenses, c.net, c.closing, c.entries, c.closedAt.slice(0, 10), c.note ?? '']),
    list.length
      ? ['TOTAL', list[0].opening, list.reduce((s, c) => s + c.income, 0), list.reduce((s, c) => s + c.expenses, 0), list.reduce((s, c) => s + c.net, 0), list[list.length - 1].closing]
      : undefined,
  );
  if (list.length) {
    t.chart({ type: 'combo', title: 'Meses cerrados: ingresos, gastos y ganancia', ranges: [col(r, 1), col(r, 3, 3)], lineSeries: [2], colors: [GREEN, RED, FOREST], width: 640 });
    t.chart({ type: 'line', title: 'Saldo final por mes', ranges: [col(r, 1), col(r, 6)], colors: [FOREST] });
  }
  return t.done({ money: [2, 3, 4, 5, 6] });
}

export function typeTab(entries: FinanceEntry[], month: string, type: EntryType): SheetTab {
  const isExp = type === 'gasto';
  const t = new Tab(`${isExp ? 'Gastos' : 'Ingresos'} ${month}`, 10);
  const list = entries.filter((e) => e.date.startsWith(month) && e.type === type).sort(byDate);
  const total = list.reduce((s, e) => s + e.amount, 0);
  t.title(`${isExp ? 'Gastos' : 'Ingresos'} · ${monthLabel(month)}`);
  t.table(['Resumen', 'Valor'], [['Total', total], ['Cantidad', `${list.length} movimientos`], ['Promedio por movimiento', list.length ? Math.round(total / list.length) : 0]]);
  t.add([]);
  t.table(
    ['Fecha', 'Monto', 'Categoría', 'Descripción', isExp ? 'Pagado por' : 'Socio', 'Método', 'Vehículo'],
    list.map((e) => [e.date, e.amount, e.category, e.description, e.partner, method(e.method), e.vehicle ? vName(e.vehicle) : '']),
    ['TOTAL', total],
  );
  const byCat: Record<string, number> = {};
  const byPartner: Record<string, number> = {};
  for (const e of list) {
    byCat[e.category] = (byCat[e.category] || 0) + e.amount;
    byPartner[e.partner || 'Sin asignar'] = (byPartner[e.partner || 'Sin asignar'] || 0) + e.amount;
  }
  breakdown(t, `${isExp ? 'Gastos' : 'Ingresos'} por categoría`, byCat);
  if (isExp) breakdown(t, 'Gastos por socio', byPartner);
  return t.done({ money: [2], colWidths: { 1: 190, 4: 260 } });
}

export function reportTab(entries: FinanceEntry[], month: string, settings: FinanceSettings): SheetTab {
  const s = monthSummary(entries, month, settings);
  const prev = monthSummary(entries, shiftMonth(month, -1), settings);
  const pct = (x: typeof s) => (x.income ? `${Math.round(x.margin * 100)}%` : '—');
  const t = new Tab(`Reporte ${month}`, 7);
  t.title(`Reporte ${monthLabel(month)}`);
  t.table(['Indicador', 'Este mes', 'Mes anterior'], [
    ['Saldo inicial', s.opening, prev.opening],
    ['Ingresos', s.income, prev.income],
    ['Gastos', s.expenses, prev.expenses],
    ['Ganancia', s.net, prev.net],
    ['Margen', pct(s), pct(prev)],
    ['Saldo final', s.closing, prev.closing],
    ['Cantidad', `${s.entries.length} movimientos`, `${prev.entries.length} movimientos`],
    ['Mayor gasto', s.biggestExpense ? `${s.biggestExpense.description || s.biggestExpense.category} (${crc(s.biggestExpense.amount)})` : '—', ''],
  ]);
  t.add([]);
  const flow = t.table(['Día', 'Ingresos', 'Gastos', 'Saldo'], s.daily.map((d) => [Number(d.date.slice(8)), d.income, d.expenses, d.balance]));
  t.chart({ type: 'combo', title: 'Flujo de caja diario', ranges: [col(flow, 1), col(flow, 2, 3)], lineSeries: [2], colors: [GREEN, RED, FOREST], width: 680, height: 340 });
  breakdown(t, 'Gastos por categoría', s.expenseByCategory);
  breakdown(t, 'Gastos por socio', s.expenseByPartner);
  breakdown(t, 'Ingresos por categoría', s.incomeByCategory);
  if (Object.keys(s.expenseByVehicle).length) {
    breakdown(t, 'Gastos por vehículo', Object.fromEntries(Object.entries(s.expenseByVehicle).map(([k, v]) => [vName(k), v])), 'bar');
  }
  return t.done({ money: [2, 3, 4], colWidths: { 1: 210 } });
}

export function periodTab(entries: FinanceEntry[], from: string, to: string, settings: FinanceSettings): SheetTab {
  const p = periodSummary(entries, from, to, settings);
  const t = new Tab(from === to ? `Corte ${from}` : `Corte ${from} a ${to}`, 8);
  t.title(`Corte ${periodLabel(from, to)}`);
  t.table(['Indicador', 'Valor'], [
    ['Ingresos', p.income],
    ['Gastos', p.expenses],
    ['Ganancia', p.net],
    ['Margen', p.income ? `${Math.round(p.margin * 100)}%` : '—'],
    ['Promedio de ganancia por mes', Math.round(p.avgNet)],
    ['Saldo inicial', p.opening],
    ['Saldo final', p.closing],
    ['Mejor mes', p.best ? `${monthLabel(p.best.month)} (${crc(p.best.net)})` : '—'],
    ['Mes más bajo', p.worst ? `${monthLabel(p.worst.month)} (${crc(p.worst.net)})` : '—'],
  ]);
  t.add([]);
  const m = t.table(
    ['Mes', 'Ingresos', 'Gastos', 'Ganancia', 'Saldo final', 'Saldo inicial'],
    p.months.map((x) => [monthLabel(x.month), x.income, x.expenses, x.net, x.closing, x.opening]),
    ['TOTAL', p.income, p.expenses, p.net, p.closing, p.opening],
  );
  t.chart({ type: 'combo', title: 'Ingresos, gastos y ganancia por mes', ranges: [col(m, 1), col(m, 2, 3)], lineSeries: [2], colors: [GREEN, RED, FOREST], width: 680, height: 340 });
  t.chart({ type: 'line', title: 'Saldo de caja al cierre de cada mes', ranges: [col(m, 1), col(m, 5)], colors: [FOREST] });
  breakdown(t, 'Gastos por socio', p.expenseByPartner);
  breakdown(t, 'Gastos por categoría', p.expenseByCategory);
  breakdown(t, 'Ingresos por categoría', p.incomeByCategory);
  return t.done({ money: [2, 3, 4, 5, 6], colWidths: { 1: 230 } });
}
