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
  secondaryAxis?: boolean; // combo: lines use their own scale on the right
  colors?: string[];
  anchorRow: number;
  anchorCol: number;
  offsetX?: number; // pixels from the anchor cell
  width?: number;
  height?: number;
}

export interface SheetKpi {
  label: string;
  tone?: 'up' | 'down' | 'neutral';
  format?: 'money' | 'percent' | 'text';
}

/** One tab: data rows plus everything the script needs to style it. Rows are 1-based. */
export interface SheetTab {
  name: string;
  rows: Cell[][];
  tabColor?: string;
  banner?: { title: string; subtitle: string; width: number }; // rows 1-3
  kpis?: { row: number; items: SheetKpi[] }; // label row, values on the next row
  chartRows?: { from: number; to: number }; // empty rows that hold the chart grid
  sectionRows?: number[]; // section titles
  headerRows?: number[]; // dark green table headers
  totalRows?: number[]; // bold, top border
  money?: number[]; // 1-based columns formatted as colones inside tables
  profit?: number[]; // money columns shown green / red
  percentCells?: [number, number][]; // [row, col] shown as %
  freezeRows?: number;
  colWidths?: number[]; // pixels, by column
  charts?: SheetChart[];
  /** @deprecated kept for older scripts */
  titleRows?: number[];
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
// A tab is laid out top to bottom: brand banner, KPI cards, a grid of charts
// (two per row), then the tables. Tables are built first into `body`, so the
// chart grid can be sized before the final row numbers are known.
const ROW_PX = 21;
const CHART_H = 300;

type PendingChart = Omit<SheetChart, 'anchorRow' | 'anchorCol' | 'offsetX' | 'width' | 'height'> & { wide?: boolean };

class Tab {
  private top: Cell[][] = [];
  private body: Cell[][] = [];
  private sections: number[] = [];
  private headers: number[] = [];
  private totals: number[] = [];
  private pending: PendingChart[] = [];
  private kpiRow = 0;
  private kpiItems: SheetKpi[] = [];
  private percents: [number, number][] = [];

  constructor(
    public name: string,
    private title: string,
    private subtitle: string,
    private widths: number[],
    private color = FOREST,
  ) {
    this.top.push(['SLOTH RENT A CAR'], [title], [subtitle], []);
  }

  /** KPI cards: one label row and one value row. */
  kpis(items: (SheetKpi & { value: Cell })[]) {
    this.kpiRow = this.top.length + 1;
    this.kpiItems = items.map(({ label, tone, format }) => ({ label, tone, format: format ?? 'money' }));
    this.top.push(items.map((k) => k.label), items.map((k) => k.value), []);
  }
  private add(...rows: Cell[][]): number {
    this.body.push(...rows);
    return this.body.length;
  }
  /** Section title + header + data table (+ total). Returns the table range in body rows. */
  table(section: string, header: Cell[], data: Cell[][], total?: Cell[]): SheetRange {
    if (this.body.length) this.add([]);
    this.sections.push(this.add([section]));
    const row = this.add(header);
    this.headers.push(row);
    if (data.length) this.add(...data);
    if (total) this.totals.push(this.add(total));
    return { row, col: 1, numRows: data.length + 1, numCols: header.length };
  }
  /** Marks a cell of the last table row added as a percentage (value is a fraction). */
  percentAt(bodyRow: number, colN: number) {
    this.percents.push([bodyRow, colN]);
  }
  get rowCount() {
    return this.body.length;
  }
  chart(c: PendingChart) {
    this.pending.push(c);
  }

  done(extra: Partial<SheetTab> = {}): SheetTab {
    const width = this.widths.reduce((a, b) => a + b, 0);
    const half = Math.floor((width - 16) / 2);
    // Lay out the chart grid: wide charts take a full row, others go two by two.
    const placed: SheetChart[] = [];
    let row = 0; // in grid rows (pixels / ROW_PX)
    let left: PendingChart | null = null;
    const per = Math.ceil(CHART_H / ROW_PX) + 1;
    const flush = () => {
      if (left) {
        placed.push({ ...left, anchorRow: row, anchorCol: 1, offsetX: 0, width: half, height: CHART_H, ranges: left.ranges });
        row += per;
        left = null;
      }
    };
    for (const c of this.pending) {
      if (c.wide) {
        flush();
        placed.push({ ...c, anchorRow: row, anchorCol: 1, offsetX: 0, width, height: CHART_H + 20, ranges: c.ranges });
        row += per + 1;
      } else if (left) {
        placed.push({ ...left, anchorRow: row, anchorCol: 1, offsetX: 0, width: half, height: CHART_H, ranges: left.ranges });
        placed.push({ ...c, anchorRow: row, anchorCol: 1, offsetX: half + 16, width: half, height: CHART_H, ranges: c.ranges });
        row += per;
        left = null;
      } else left = c;
    }
    flush();
    const topN = this.top.length;
    const gridN = placed.length ? row + 1 : 0;
    const off = topN + gridN; // body row r becomes off + r
    const shift = (r: SheetRange): SheetRange => ({ ...r, row: r.row + off });
    const charts = placed.map((c) => {
      const { wide: _wide, ...rest } = c as SheetChart & { wide?: boolean };
      void _wide;
      return { ...rest, anchorRow: topN + 1 + c.anchorRow, ranges: c.ranges.map(shift) };
    });
    return {
      name: this.name,
      rows: [...this.top, ...Array.from({ length: gridN }, () => [] as Cell[]), ...this.body],
      tabColor: this.color,
      banner: { title: this.title, subtitle: this.subtitle, width: this.widths.length },
      kpis: this.kpiRow ? { row: this.kpiRow, items: this.kpiItems } : undefined,
      chartRows: gridN ? { from: topN + 1, to: topN + gridN } : undefined,
      sectionRows: this.sections.map((r) => r + off),
      headerRows: this.headers.map((r) => r + off),
      totalRows: this.totals.map((r) => r + off),
      percentCells: this.percents.map(([r, c]) => [r + off, c] as [number, number]),
      colWidths: this.widths,
      charts,
      ...extra,
    };
  }
}

const col = (r: SheetRange, c: number, n = 1): SheetRange => ({ row: r.row, col: c, numRows: r.numRows, numCols: n });
const generated = () => `Generado el ${new Date().toLocaleString('es-CR', { timeZone: 'America/Costa_Rica', dateStyle: 'long', timeStyle: 'short' })}`;
const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : '—');

function breakdown(t: Tab, title: string, data: Record<string, number>, chart: 'pie' | 'bar' = 'pie') {
  const items = sorted(data);
  const total = items.reduce((s, i) => s + i[1], 0);
  const r = t.table(title, ['Concepto', 'Monto', '% del total'], items.map(([k, v]) => [k, v, pct(v, total)]), items.length ? ['Total', total, '100%'] : undefined);
  if (items.length) t.chart({ type: chart, title, ranges: [col(r, 1, 2)], colors: chart === 'pie' ? PALETTE : [FOREST] });
}

/* ------------------------------ tab builders ------------------------------ */
export function ledgerTab(entries: FinanceEntry[], settings: FinanceSettings): SheetTab {
  const list = [...entries].sort(byDate);
  const income = list.filter((e) => e.type === 'ingreso').reduce((a, e) => a + e.amount, 0);
  const expenses = list.filter((e) => e.type === 'gasto').reduce((a, e) => a + e.amount, 0);
  const t = new Tab('Movimientos', 'Libro de movimientos', `Todos los ingresos y gastos con el saldo de caja · ${generated()}`, [100, 85, 175, 270, 115, 105, 120, 120, 120, 130]);
  t.kpis([
    { label: 'Saldo de caja', value: (settings.initialBalance || 0) + income - expenses },
    { label: 'Ingresos totales', value: income, tone: 'up' },
    { label: 'Gastos totales', value: expenses, tone: 'down' },
    { label: 'Movimientos', value: `${list.length}`, format: 'text' },
  ]);
  let bal = settings.initialBalance || 0;
  const rows: Cell[][] = [['', '', '', 'Saldo inicial', '', '', '', '', '', bal]];
  for (const e of list) {
    bal += signed(e);
    rows.push([e.date, e.type === 'ingreso' ? 'Ingreso' : 'Gasto', e.category, e.description, e.partner, method(e.method), e.vehicle ? vName(e.vehicle) : '', e.type === 'ingreso' ? e.amount : '', e.type === 'gasto' ? e.amount : '', bal]);
  }
  const r = t.table('Detalle', ['Fecha', 'Tipo', 'Categoría', 'Descripción', 'Socio', 'Método', 'Vehículo', 'Ingreso', 'Gasto', 'Saldo'], rows, ['TOTAL', '', '', '', '', '', '', income, expenses, bal]);
  if (list.length > 1) t.chart({ type: 'line', title: 'Saldo de caja en el tiempo', ranges: [col(r, 1), col(r, 10)], colors: [FOREST], wide: true });
  return t.done({ money: [8, 9, 10], profit: [10] });
}

export function closesTab(closes: MonthClose[]): SheetTab {
  const list = [...closes].sort((a, b) => a.month.localeCompare(b.month));
  const income = list.reduce((s, c) => s + c.income, 0);
  const expenses = list.reduce((s, c) => s + c.expenses, 0);
  const t = new Tab('Cierres', 'Cierres de mes', `Resumen guardado de cada mes cerrado · ${generated()}`, [150, 130, 130, 130, 130, 130, 110, 110, 220], AMBER);
  t.kpis([
    { label: 'Meses cerrados', value: `${list.length}`, format: 'text' },
    { label: 'Ingresos', value: income, tone: 'up' },
    { label: 'Gastos', value: expenses, tone: 'down' },
    { label: 'Ganancia acumulada', value: income - expenses, tone: income >= expenses ? 'up' : 'down' },
  ]);
  const r = t.table(
    'Detalle por mes',
    ['Mes', 'Saldo inicial', 'Ingresos', 'Gastos', 'Ganancia', 'Saldo final', 'Movimientos', 'Cerrado el', 'Nota'],
    list.map((c) => [monthLabel(c.month), c.opening, c.income, c.expenses, c.net, c.closing, `${c.entries}`, c.closedAt.slice(0, 10), c.note ?? '']),
    list.length ? ['TOTAL', list[0].opening, income, expenses, income - expenses, list[list.length - 1].closing] : undefined,
  );
  if (list.length) {
    t.chart({ type: 'combo', title: 'Ingresos, gastos y ganancia por mes', ranges: [col(r, 1), col(r, 3, 3)], lineSeries: [2], colors: [GREEN, RED, FOREST] });
    t.chart({ type: 'line', title: 'Saldo final de cada mes', ranges: [col(r, 1), col(r, 6)], colors: [FOREST] });
  }
  return t.done({ money: [2, 3, 4, 5, 6], profit: [5] });
}

export function typeTab(entries: FinanceEntry[], month: string, type: EntryType): SheetTab {
  const isExp = type === 'gasto';
  const list = entries.filter((e) => e.date.startsWith(month) && e.type === type).sort(byDate);
  const total = list.reduce((s, e) => s + e.amount, 0);
  const biggest = [...list].sort((a, b) => b.amount - a.amount)[0];
  const t = new Tab(`${isExp ? 'Gastos' : 'Ingresos'} ${month}`, `${isExp ? 'Gastos' : 'Ingresos'} · ${monthLabel(month)}`, generated(), [105, 120, 175, 280, 120, 110, 130], isExp ? RED : GREEN);
  t.kpis([
    { label: `Total ${isExp ? 'gastos' : 'ingresos'}`, value: total, tone: isExp ? 'down' : 'up' },
    { label: 'Movimientos', value: `${list.length}`, format: 'text' },
    { label: 'Promedio', value: list.length ? Math.round(total / list.length) : 0 },
    { label: isExp ? 'Mayor gasto' : 'Mayor ingreso', value: biggest?.amount ?? 0 },
  ]);
  const byCat: Record<string, number> = {};
  const byPartner: Record<string, number> = {};
  for (const e of list) {
    byCat[e.category] = (byCat[e.category] || 0) + e.amount;
    byPartner[e.partner || 'Sin asignar'] = (byPartner[e.partner || 'Sin asignar'] || 0) + e.amount;
  }
  breakdown(t, `${isExp ? 'Gastos' : 'Ingresos'} por categoría`, byCat);
  if (isExp) breakdown(t, 'Gastos por socio', byPartner);
  t.table(
    'Detalle',
    ['Fecha', 'Monto', 'Categoría', 'Descripción', isExp ? 'Pagado por' : 'Socio', 'Método', 'Vehículo'],
    list.map((e) => [e.date, e.amount, e.category, e.description, e.partner, method(e.method), e.vehicle ? vName(e.vehicle) : '']),
    ['TOTAL', total],
  );
  return t.done({ money: [2] });
}

export function reportTab(entries: FinanceEntry[], month: string, settings: FinanceSettings): SheetTab {
  const s = monthSummary(entries, month, settings);
  const prev = monthSummary(entries, shiftMonth(month, -1), settings);
  const t = new Tab(`Reporte ${month}`, `Reporte mensual · ${monthLabel(month)}`, generated(), [220, 150, 150, 150, 150, 150]);
  t.kpis([
    { label: 'Ingresos', value: s.income, tone: 'up' },
    { label: 'Gastos', value: s.expenses, tone: 'down' },
    { label: 'Ganancia', value: s.net, tone: s.net >= 0 ? 'up' : 'down' },
    { label: 'Margen', value: s.income ? s.margin : 0, format: 'percent' },
    { label: 'Saldo inicial', value: s.opening },
    { label: 'Saldo final', value: s.closing },
  ]);
  const diff = (a: number, b: number) => (b ? (a - b) / b : 0);
  t.table('Comparación con el mes anterior', ['Indicador', 'Este mes', 'Mes anterior', 'Cambio'], [
    ['Ingresos', s.income, prev.income, diff(s.income, prev.income)],
    ['Gastos', s.expenses, prev.expenses, diff(s.expenses, prev.expenses)],
    ['Ganancia', s.net, prev.net, diff(s.net, prev.net)],
    ['Saldo final', s.closing, prev.closing, diff(s.closing, prev.closing)],
  ]);
  for (let i = 0; i < 4; i++) t.percentAt(t.rowCount - i, 4);
  const flow = t.table('Flujo de caja diario', ['Día', 'Ingresos', 'Gastos', 'Saldo'], s.daily.map((d) => [Number(d.date.slice(8)), d.income, d.expenses, d.balance]));
  t.chart({ type: 'combo', title: 'Flujo de caja diario', ranges: [col(flow, 1), col(flow, 2, 3)], lineSeries: [2], secondaryAxis: true, colors: [GREEN, RED, FOREST], wide: true });
  breakdown(t, 'Gastos por categoría', s.expenseByCategory);
  breakdown(t, 'Gastos por socio', s.expenseByPartner);
  breakdown(t, 'Ingresos por categoría', s.incomeByCategory);
  const names = (o: Record<string, number>) => Object.fromEntries(Object.entries(o).map(([k, v]) => [vName(k), v]));
  if (s.rentals) breakdown(t, 'Ingresos por vehículo', names(s.incomeByVehicle), 'bar');
  if (Object.keys(s.expenseByVehicle).length) {
    breakdown(t, 'Gastos por vehículo', names(s.expenseByVehicle), 'bar');
  }
  return t.done({ money: [2, 3, 4], profit: [] });
}

export function periodTab(entries: FinanceEntry[], from: string, to: string, settings: FinanceSettings): SheetTab {
  const p = periodSummary(entries, from, to, settings);
  const t = new Tab(from === to ? `Corte ${from}` : `Corte ${from} a ${to}`, `Corte · ${periodLabel(from, to)}`, `${p.best ? `Mejor mes: ${monthLabel(p.best.month)} (${crc(p.best.net)}) · ` : ''}${generated()}`, [200, 145, 145, 145, 145, 145], AMBER);
  t.kpis([
    { label: 'Ingresos', value: p.income, tone: 'up' },
    { label: 'Gastos', value: p.expenses, tone: 'down' },
    { label: 'Ganancia', value: p.net, tone: p.net >= 0 ? 'up' : 'down' },
    { label: 'Margen', value: p.income ? p.margin : 0, format: 'percent' },
    { label: 'Promedio por mes', value: Math.round(p.avgNet) },
    { label: 'Saldo final', value: p.closing },
  ]);
  const m = t.table(
    'Mes por mes',
    ['Mes', 'Ingresos', 'Gastos', 'Ganancia', 'Saldo final', 'Saldo inicial'],
    p.months.map((x) => [monthLabel(x.month), x.income, x.expenses, x.net, x.closing, x.opening]),
    ['TOTAL', p.income, p.expenses, p.net, p.closing, p.opening],
  );
  t.chart({ type: 'combo', title: 'Ingresos, gastos y ganancia por mes', ranges: [col(m, 1), col(m, 2, 3)], lineSeries: [2], colors: [GREEN, RED, FOREST], wide: true });
  t.chart({ type: 'line', title: 'Saldo de caja al cierre de cada mes', ranges: [col(m, 1), col(m, 5)], colors: [FOREST] });
  breakdown(t, 'Gastos por socio', p.expenseByPartner);
  breakdown(t, 'Gastos por categoría', p.expenseByCategory);
  breakdown(t, 'Ingresos por categoría', p.incomeByCategory);
  return t.done({ money: [2, 3, 4, 5, 6], profit: [4] });
}
