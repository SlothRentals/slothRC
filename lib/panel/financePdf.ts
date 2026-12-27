// Finance PDFs built in the browser with jsPDF: only expenses, only income, the
// full monthly report, or the cut of several months. Same brand kit as the quote.
// Nothing is ever cut: text wraps, rows grow, and amounts shrink to fit their box.
import { fleet } from './fleet';
import { todayCR } from './dates';
import { PAY_METHODS, isRental, monthLabel, periodLabel, type FinanceEntry, type MonthSummary, type PeriodSummary } from './finance';
import { FONTS, clean, loadBase64, loadFonts, thousands, type Font, type RGB } from './quotePdf';

export type FinancePdfKind = 'gastos' | 'ingresos' | 'reporte' | 'periodo';

const forest: RGB = [27, 67, 50];
const dark: RGB = [15, 42, 31];
const leaf: RGB = [122, 182, 72];
const lime: RGB = [190, 224, 130];
const ink: RGB = [28, 36, 32];
const muted: RGB = [96, 112, 104];
const line: RGB = [222, 229, 224];
const mist: RGB = [244, 248, 243];
const white: RGB = [255, 255, 255];
const amber: RGB = [212, 160, 23];
const rose: RGB = [184, 58, 68];
const green: RGB = [38, 128, 82];

const TITLES: Record<FinancePdfKind, string> = { gastos: 'Reporte de gastos', ingresos: 'Reporte de ingresos', reporte: 'Reporte mensual', periodo: 'Corte de periodo' };
const vName = (slug?: string) => (slug ? fleet.find((v) => v.slug === slug)?.name ?? slug : '');
const method = (m: string) => PAY_METHODS.find((x) => x.id === m)?.label ?? '';
const fmtDate = (iso: string, o: Intl.DateTimeFormatOptions) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('es-CR', { ...o, timeZone: 'UTC' }).replace(/\./g, '');
const shortDate = (iso: string) => fmtDate(iso, { day: 'numeric', month: 'short' });
const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;
const pct = (n: number, d: number) => (d ? `${Math.round((n / d) * 100)}%` : '');

/** A table cell: main text with an optional smaller line below. */
type Cell = { t: string; sub?: string; color?: RGB };
type Col = { h: string; w: number; right?: boolean };

/** `note` prints a short remark under the cash summary (e.g. rentals still to come). */
export async function buildFinancePdf(kind: FinancePdfKind, month: MonthSummary | null, period?: PeriodSummary, note?: string) {
  const s = kind === 'periodo' ? period : month;
  if (!s) throw new Error('Faltan datos para el PDF');
  const docLabel = kind === 'periodo' ? periodLabel(period!.from, period!.to) : monthLabel(month!.month);
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'letter', compress: true });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 42;
  const CW = W - 2 * M;
  const BOTTOM = H - 48;
  const [branded, header] = await Promise.all([loadFonts(doc), loadBase64('/images/cotizacion/encabezado.jpg')]);

  const crc = (n: number) => `${Math.round(n) < 0 ? '-' : ''}${branded ? '₡' : 'CRC '}${thousands(Math.abs(n))}`;
  /** Short amounts for chart axes: ₡250 mil, ₡1,2 M. */
  const short = (n: number) => {
    const a = Math.abs(n);
    const t = a >= 1e6 ? `${(a / 1e6).toFixed(1).replace('.', ',').replace(',0', '')} M` : a >= 1000 ? `${Math.round(a / 1000)} mil` : String(Math.round(a));
    return `${n < 0 && a >= 1 ? '-' : ''}${t}`;
  };

  const style = (font: Font, size: number, color: RGB) => {
    if (branded) doc.setFont(FONTS[font], 'normal');
    else doc.setFont('helvetica', font === 'regular' ? 'normal' : 'bold');
    doc.setFontSize(size);
    doc.setTextColor(...color);
  };
  const text = (t: string, x: number, y: number, font: Font, size: number, color: RGB, align: 'left' | 'right' | 'center' = 'left') => {
    style(font, size, color);
    doc.text(t, x, y, { align });
  };
  /** One line that gets smaller instead of overflowing. */
  const fit = (t: string, x: number, y: number, w: number, font: Font, size: number, color: RGB, align: 'left' | 'right' = 'left') => {
    style(font, size, color);
    const tw = doc.getTextWidth(t);
    text(t, x, y, font, tw > w ? (size * w) / tw : size, color, align);
  };
  const wrap = (t: string, w: number, font: Font, size: number): string[] => {
    style(font, size, ink);
    return doc.splitTextToSize(clean(t), w) as string[];
  };
  const hr = (y: number, color: RGB = line, width = 0.7) => {
    doc.setDrawColor(...color);
    doc.setLineWidth(width);
    doc.line(M, y, W - M, y);
  };
  const box = (x: number, y: number, w: number, h: number, fill: RGB, r = 0, border?: RGB) => {
    doc.setFillColor(...fill);
    if (border) {
      doc.setDrawColor(...border);
      doc.setLineWidth(0.9);
    }
    doc.roundedRect(x, y, w, h, r, r, border ? 'FD' : 'F');
  };

  let y = 0;
  const newPage = () => {
    doc.addPage();
    box(0, 0, W, 34, dark);
    text('Sloth Rent a Car', M, 22, 'semibold', 9.5, white);
    text(`${TITLES[kind]} · ${docLabel}`, W - M, 22, 'regular', 9, lime, 'right');
    y = 64;
  };
  const ensure = (h: number) => {
    if (y + h > BOTTOM) newPage();
  };
  /** Section title; `need` keeps it together with the start of its content. */
  const heading = (t: string, need: number, right = '') => {
    ensure(26 + need);
    text(t, M, y + 4, 'semibold', 12.5, forest);
    if (right) text(right, W - M, y + 4, 'regular', 9, muted, 'right');
    y += 18;
  };

  /* ------------------------------ header ------------------------------ */
  const HEAD = 138;
  box(0, 0, W, HEAD, dark);
  if (header) doc.addImage(header, 'JPEG', 0, 0, W, HEAD);
  else text('Sloth Rent a Car', M, 52, 'display', 22, white);
  text(TITLES[kind], M, 99, 'display', 21, white);
  text(docLabel, M, 118, 'semibold', 11, lime);
  box(0, HEAD, W, 3, leaf);
  y = HEAD + 24;
  text(`Generado el ${fmtDate(todayCR(), { day: 'numeric', month: 'long', year: 'numeric' })}`, M, y, 'regular', 8.5, muted);
  text('Montos en colones · Documento interno', W - M, y, 'regular', 8.5, muted, 'right');
  y += 14;

  /* ------------------------------ blocks ------------------------------ */
  type Tile = { label: string; value: string; sub?: string; color?: RGB; solid?: boolean };
  const tiles = (items: Tile[]) => {
    const gap = 12;
    const w = (CW - gap * (items.length - 1)) / items.length;
    const subs = items.map((i) => (i.sub ? wrap(i.sub, w - 28, 'regular', 8.5) : []));
    const h = 58 + Math.max(...subs.map((l) => l.length)) * 11;
    items.forEach((i, n) => {
      const x = M + n * (w + gap);
      box(x, y, w, h, i.solid ? forest : white, 10, i.solid ? forest : line);
      text(i.label, x + 14, y + 20, 'semibold', 9, i.solid ? lime : muted);
      fit(i.value, x + 14, y + 43, w - 28, 'semibold', 19, i.solid ? white : i.color ?? ink);
      subs[n].forEach((l, j) => text(l, x + 14, y + 58 + j * 11, 'regular', 8.5, i.solid ? white : muted));
    });
    y += h + 14;
  };

  /** Opening balance + income - expenses = closing balance. */
  const cashStrip = () => {
    const h = 48;
    box(M, y, CW, h, mist, 10);
    const parts: [string, string, RGB][] = [
      ['Caja al inicio', crc(s.opening), ink],
      ['+ Ingresos', crc(s.income), green],
      ['- Gastos', crc(s.expenses), rose],
      ['= Saldo de caja', crc(s.closing), s.closing < 0 ? rose : forest],
    ];
    const w = CW / parts.length;
    parts.forEach(([l, v, c], i) => {
      text(l, M + i * w + 14, y + 18, 'regular', 8.5, muted);
      fit(v, M + i * w + 14, y + 35, w - 22, 'semibold', 12.5, c);
    });
    y += h + 14;
    if (note) {
      wrap(note, CW, 'regular', 9).forEach((l) => {
        text(l, M, y, 'regular', 9, muted);
        y += 12;
      });
      y += 8;
    } else y += 6;
  };

  /** Income statement: what came in, what went out and what is left. */
  const statement = () => {
    const other = Object.entries(s.incomeByCategory).filter(([k]) => k !== 'Alquiler').sort((a, b) => b[1] - a[1]);
    const spent = Object.entries(s.expenseByCategory).sort((a, b) => b[1] - a[1]);
    heading('Estado de resultados', 80, s.income ? '% de los ingresos' : '');
    const row = (l: string, v: number, bold = false, color: RGB = ink) => {
      ensure(20);
      const f: Font = bold ? 'semibold' : 'regular';
      text(l, M + (bold ? 0 : 12), y + 13, f, 10, bold ? forest : ink);
      text(crc(v), W - M - 52, y + 13, f, 10, color, 'right');
      text(pct(v, s.income), W - M, y + 13, 'regular', 9, muted, 'right');
      y += 19;
      hr(y);
    };
    const group = (l: string) => {
      ensure(60);
      y += 6;
      text(l, M, y + 12, 'semibold', 10, forest);
      y += 18;
      hr(y, forest, 0.9);
    };
    group('Ingresos');
    row(`Rentas de vehículos (${s.rentals})`, s.rentalIncome);
    other.forEach(([k, v]) => row(k, v));
    row('Total de ingresos', s.income, true, green);
    group('Gastos');
    spent.forEach(([k, v]) => row(k, v));
    row('Total de gastos', s.expenses, true, rose);
    ensure(44);
    y += 10;
    box(M, y, CW, 32, forest, 8);
    text(s.net >= 0 ? 'Ganancia' : 'Pérdida', M + 14, y + 20.5, 'semibold', 11.5, white);
    text(crc(s.net), W - M - 52, y + 20.5, 'semibold', 13, white, 'right');
    text(pct(s.net, s.income), W - M - 12, y + 20.5, 'regular', 9, lime, 'right');
    y += 58;
  };

  /** Horizontal bars with the amount and its share. */
  const bars = (title: string, data: Record<string, number>, color: RGB) => {
    const items = Object.entries(data).sort((a, b) => b[1] - a[1]);
    if (!items.length) return;
    const total = items.reduce((a, i) => a + i[1], 0);
    const labelW = 172;
    const barW = CW - labelW - 124;
    const rows = items.map(([k, v]) => ({ v, lines: wrap(k, labelW - 12, 'regular', 9.5) }));
    heading(title, 22);
    for (const { v, lines } of rows) {
      const h = Math.max(20, lines.length * 12 + 8);
      ensure(h);
      lines.forEach((l, i) => text(l, M, y + 12 + i * 12, 'regular', 9.5, ink));
      box(M + labelW, y + 5, barW, 9, mist, 4.5);
      box(M + labelW, y + 5, Math.max(9, (v / items[0][1]) * barW), 9, color, 4.5);
      text(crc(v), W - M - 36, y + 12.5, 'semibold', 9.5, ink, 'right');
      text(pct(v, total), W - M, y + 12.5, 'regular', 9, muted, 'right');
      y += h;
    }
    y += 22;
  };

  /** Table whose rows grow with their text and whose header repeats on every page. */
  const table = (title: string, cols: Col[], rows: Cell[][], total: Cell[] | null, count = '') => {
    const pad = 7;
    const xs = cols.map((_, i) => M + cols.slice(0, i).reduce((a, c) => a + c.w, 0));
    const head = () => {
      box(M, y, CW, 21, forest, 4);
      cols.forEach((c, i) => text(c.h, c.right ? xs[i] + c.w - pad : xs[i] + pad, y + 14, 'semibold', 8.5, white, c.right ? 'right' : 'left'));
      y += 21;
    };
    const layout = (r: Cell[], font: Font) =>
      r.map((c, i) => ({
        c,
        main: cols[i].right ? [c.t] : wrap(c.t, cols[i].w - 2 * pad, font, 9),
        sub: c.sub ? wrap(c.sub, cols[i].w - 2 * pad, 'regular', 8) : [],
      }));
    const height = (cells: ReturnType<typeof layout>) => Math.max(...cells.map((c) => c.main.length * 11.5 + c.sub.length * 10.5)) + 10;
    const draw = (cells: ReturnType<typeof layout>, font: Font, h: number) => {
      cells.forEach(({ c, main, sub }, i) => {
        const w = cols[i].w - 2 * pad;
        if (cols[i].right) fit(c.t, xs[i] + cols[i].w - pad, y + 14, w, i === cols.length - 1 ? 'semibold' : font, 9, c.color ?? ink, 'right');
        else main.forEach((l, j) => text(l, xs[i] + pad, y + 14 + j * 11.5, font, 9, c.color ?? ink));
        sub.forEach((l, j) => text(l, xs[i] + pad, y + 14 + main.length * 11.5 + j * 10.5 - 1, 'regular', 8, muted));
      });
      y += h;
    };
    // Short tables stay whole on one page; long ones at least start with a row.
    const together = rows.length <= 12 ? rows : rows.slice(0, 1);
    heading(title, 21 + (together.reduce((a, r) => a + height(layout(r, 'regular')), 0) || 26) + (total ? 26 : 0), count);
    head();
    if (!rows.length) {
      text('Sin movimientos en este periodo.', M + pad, y + 16, 'regular', 9.5, muted);
      y += 44;
      return;
    }
    rows.forEach((r, n) => {
      const cells = layout(r, 'regular');
      const h = height(cells);
      // The last row stays with the total.
      if (y + h + (n === rows.length - 1 && total ? 26 : 0) > BOTTOM) {
        newPage();
        head();
      }
      if (n % 2) box(M, y, CW, h, mist);
      draw(cells, 'regular', h);
    });
    if (total) {
      hr(y, forest, 1);
      draw(layout(total, 'semibold'), 'semibold', 22);
    }
    y += 26;
  };

  /* ------------------------------ charts ------------------------------ */
  const axis = (top: number, h: number, lo: number, hi: number, x0: number) => {
    const yOf = (v: number) => top + ((hi - v) / (hi - lo || 1)) * h;
    for (let i = 0; i <= 2; i++) {
      const v = lo + ((hi - lo) * i) / 2;
      doc.setDrawColor(...line);
      doc.setLineWidth(0.6);
      doc.line(x0, yOf(v), W - M, yOf(v));
      text(short(v), x0 - 7, yOf(v) + 2.8, 'regular', 8, muted, 'right');
    }
    return yOf;
  };
  const legend = (items: [string, RGB][], ly: number) => {
    let x = M;
    for (const [t, c] of items) {
      box(x, ly - 7, 8, 8, c, 2);
      text(t, x + 12, ly, 'regular', 9, ink);
      x += doc.getTextWidth(t) + 28;
    }
  };

  /** Daily cash: balance line on top, income and expense bars below, each with its own scale. */
  const flowChart = (ms: MonthSummary) => {
    if (!ms.entries.length) return;
    heading('Movimiento de la caja, día por día', 262);
    const x0 = M + 46;
    // An open month stops today instead of drawing a flat line to its end.
    const today = todayCR();
    const last = ms.daily.reduce((a, d, i) => (d.date <= today || d.income || d.expenses ? i : a), 0);
    const step = (W - M - x0) / ms.daily.length;
    legend([['Saldo de caja', forest]], y + 8);
    const bal = [ms.opening, ...ms.daily.map((d) => d.balance)];
    const lo = Math.min(...bal);
    const hi = Math.max(...bal);
    const room = Math.max(1, (hi - lo) * 0.12);
    const yB = axis(y + 24, 78, lo - room, hi + room, x0);
    doc.setDrawColor(...forest);
    doc.setLineWidth(1.8);
    for (let i = 0; i <= last; i++) {
      doc.line(x0 + Math.max(0, i - 0.5) * step, yB(i ? ms.daily[i - 1].balance : ms.opening), x0 + (i + 0.5) * step, yB(ms.daily[i].balance));
    }
    doc.setFillColor(...forest);
    doc.circle(x0 + (last + 0.5) * step, yB(ms.closing), 3, 'F');
    const top = y + 144;
    legend([['Ingresos', green], ['Gastos', rose]], top - 14);
    const yD = axis(top, 78, 0, Math.max(1, ...ms.daily.flatMap((d) => [d.income, d.expenses])), x0);
    const bw = step / 2 - 1.5;
    ms.daily.forEach((d, i) => {
      const x = x0 + i * step + 1.5;
      if (d.income) box(x, yD(d.income), bw, yD(0) - yD(d.income), green);
      if (d.expenses) box(x + bw, yD(d.expenses), bw, yD(0) - yD(d.expenses), rose);
      if (i === 0 || (i + 1) % 5 === 0) text(String(i + 1), x0 + (i + 0.5) * step, top + 91, 'regular', 8, muted, 'center');
    });
    y = top + 118;
  };

  const monthChart = (p: PeriodSummary) => {
    if (p.months.length < 2) return;
    heading('Ingresos y gastos por mes', 176);
    const x0 = M + 46;
    const top = y + 24;
    const h = 116;
    legend([['Ingresos', green], ['Gastos', rose]], y + 8);
    const yOf = axis(top, h, 0, Math.max(1, ...p.months.flatMap((m) => [m.income, m.expenses])), x0);
    const step = (W - M - x0) / p.months.length;
    const bw = Math.min(22, step / 2 - 2);
    const every = Math.ceil(30 / step); // labels that would collide are skipped
    p.months.forEach((m, i) => {
      const cx = x0 + (i + 0.5) * step;
      if (m.income) box(cx - bw - 0.5, yOf(m.income), bw, yOf(0) - yOf(m.income), green);
      if (m.expenses) box(cx + 0.5, yOf(m.expenses), bw, yOf(0) - yOf(m.expenses), rose);
      if (i % every === 0) text(`${monthLabel(m.month).slice(0, 3)} ${m.month.slice(2, 4)}`, cx, top + h + 14, 'regular', 8, muted, 'center');
    });
    y = top + h + 42;
  };

  /* ------------------------------ tables ------------------------------ */
  const sum = (list: FinanceEntry[]) => list.reduce((a, e) => a + e.amount, 0);
  const paid = (e: FinanceEntry): Cell => ({ t: e.partner || (method(e.method) ? method(e.method) : '-'), sub: e.partner ? method(e.method) : undefined });
  const totalRow = (n: number, list: FinanceEntry[]): Cell[] => [{ t: 'Total' }, ...Array.from({ length: n - 2 }, () => ({ t: '' })), { t: crc(sum(list)), color: forest }];

  const rentalsTable = (list: FinanceEntry[]) =>
    table(
      'Rentas de vehículos',
      [{ h: 'Retiro', w: 52 }, { h: 'Cliente', w: 200 }, { h: 'Vehículo', w: 104 }, { h: 'Recibido por', w: 84 }, { h: 'Monto', w: 88, right: true }],
      list.map((e) => {
        const [who, ...rest] = e.description.split(' · ');
        return [{ t: shortDate(e.date) }, { t: who || 'Cliente', sub: rest.join(' · ') || undefined }, { t: vName(e.vehicle) || '-' }, paid(e), { t: crc(e.amount) }];
      }),
      totalRow(5, list),
      plural(list.length, 'renta', 'rentas'),
    );
  const otherTable = (title: string, who: string, list: FinanceEntry[], one: string, many: string) =>
    table(
      title,
      [{ h: 'Fecha', w: 52 }, { h: 'Descripción', w: 180 }, { h: 'Categoría', w: 124 }, { h: who, w: 84 }, { h: 'Monto', w: 88, right: true }],
      list.map((e) => [{ t: shortDate(e.date) }, { t: e.description || e.category, sub: vName(e.vehicle) || undefined }, { t: e.category }, paid(e), { t: crc(e.amount) }]),
      totalRow(5, list),
      plural(list.length, one, many),
    );
  const expensesTable = (list: FinanceEntry[]) => otherTable('Detalle de gastos', 'Pagado por', list, 'gasto', 'gastos');
  const otherIncomeTable = (list: FinanceEntry[]) => otherTable('Otros ingresos', 'Recibido por', list, 'ingreso', 'ingresos');

  const vehiclesTable = () => {
    const slugs = fleet.map((v) => v.slug).filter((k) => s.incomeByVehicle[k] || s.expenseByVehicle[k]);
    if (!slugs.length) return;
    const add = (o: Record<string, number>) => slugs.reduce((a, k) => a + (o[k] || 0), 0);
    const inV = add(s.incomeByVehicle);
    const outV = add(s.expenseByVehicle);
    const cells = (name: string, n: string, a: number, b: number): Cell[] => [{ t: name }, { t: n }, { t: crc(a) }, { t: crc(b) }, { t: crc(a - b), color: a - b < 0 ? rose : green }];
    const rows = slugs
      .sort((a, b) => (s.incomeByVehicle[b] || 0) - (s.expenseByVehicle[b] || 0) - (s.incomeByVehicle[a] || 0) + (s.expenseByVehicle[a] || 0))
      .map((k) => cells(vName(k), String(s.rentalsByVehicle[k] || 0), s.incomeByVehicle[k] || 0, s.expenseByVehicle[k] || 0));
    if (s.income - inV || s.expenses - outV) rows.push(cells('General (sin vehículo)', '', s.income - inV, s.expenses - outV));
    table(
      'Resultado por vehículo',
      [{ h: 'Vehículo', w: 168 }, { h: 'Rentas', w: 60, right: true }, { h: 'Ingresos', w: 100, right: true }, { h: 'Gastos', w: 100, right: true }, { h: 'Resultado', w: 100, right: true }],
      rows,
      cells('Total', String(s.rentals), s.income, s.expenses),
    );
  };

  /* ------------------------------ documents ------------------------------ */
  const entries = month?.entries ?? [];
  const expenses = entries.filter((e) => e.type === 'gasto');
  const rentals = entries.filter(isRental);
  const others = entries.filter((e) => e.type === 'ingreso' && !isRental(e));
  const result: Tile = { label: s.net >= 0 ? 'Ganancia' : 'Pérdida', value: crc(s.net), solid: true, sub: s.income ? `Margen del ${pct(s.net, s.income)}` : 'Sin ingresos todavía' };
  const incomeTile: Tile = { label: 'Ingresos', value: crc(s.income), color: green, sub: `Rentas ${crc(s.rentalIncome)}\nOtros ${crc(s.otherIncome)}` };

  if (kind === 'reporte') {
    tiles([incomeTile, { label: 'Gastos', value: crc(s.expenses), color: rose, sub: plural(expenses.length, 'gasto registrado', 'gastos registrados') }, result]);
    cashStrip();
    statement();
    flowChart(month!);
    vehiclesTable();
    bars('Gastos por socio', s.expenseByPartner, amber);
    rentalsTable(rentals);
    if (others.length) otherIncomeTable(others);
    expensesTable(expenses);
  } else if (kind === 'periodo') {
    const p = period!;
    tiles([incomeTile, { label: 'Gastos', value: crc(p.expenses), color: rose, sub: `Promedio por mes ${crc(p.expenses / Math.max(1, p.months.length))}` }, result]);
    cashStrip();
    monthChart(p);
    table(
      'Mes por mes',
      [{ h: 'Mes', w: 128 }, { h: 'Ingresos', w: 100, right: true }, { h: 'Gastos', w: 100, right: true }, { h: 'Resultado', w: 100, right: true }, { h: 'Saldo de caja', w: 100, right: true }],
      p.months.map((m) => [{ t: monthLabel(m.month) }, { t: crc(m.income) }, { t: crc(m.expenses) }, { t: crc(m.net), color: m.net < 0 ? rose : m.net > 0 ? green : ink }, { t: crc(m.closing) }]),
      [{ t: 'Total' }, { t: crc(p.income) }, { t: crc(p.expenses) }, { t: crc(p.net), color: p.net < 0 ? rose : green }, { t: crc(p.closing), color: forest }],
    );
    statement();
    bars('Gastos por socio', p.expenseByPartner, amber);
    vehiclesTable();
  } else if (kind === 'gastos') {
    const big = month!.biggestExpense;
    tiles([
      { label: 'Total de gastos', value: crc(s.expenses), solid: true, sub: plural(expenses.length, 'gasto registrado', 'gastos registrados') },
      { label: 'Gasto más alto', value: big ? crc(big.amount) : '-', color: rose, sub: big ? clean(big.description || big.category) : undefined },
      { label: 'Promedio por gasto', value: crc(s.expenses / Math.max(1, expenses.length)) },
    ]);
    y += 10;
    bars('En qué se gastó', s.expenseByCategory, rose);
    bars('Quién lo pagó', s.expenseByPartner, amber);
    expensesTable(expenses);
  } else {
    tiles([
      { label: 'Total de ingresos', value: crc(s.income), solid: true, sub: plural(rentals.length + others.length, 'ingreso', 'ingresos') },
      { label: 'Rentas de vehículos', value: crc(s.rentalIncome), color: green, sub: plural(rentals.length, 'renta', 'rentas') },
      { label: 'Otros ingresos', value: crc(s.otherIncome), color: green, sub: plural(others.length, 'ingreso', 'ingresos') },
    ]);
    y += 10;
    bars('Ingresos por vehículo', Object.fromEntries(Object.entries(s.incomeByVehicle).map(([k, v]) => [vName(k), v])), green);
    rentalsTable(rentals);
    otherIncomeTable(others);
  }

  /* ------------------------------ footer ------------------------------ */
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    hr(H - 34);
    text(`Sloth Rent a Car · ${TITLES[kind]} · ${docLabel}`, M, H - 20, 'regular', 8, muted);
    text(`Página ${p} de ${pages}`, W - M, H - 20, 'regular', 8, muted, 'right');
  }
  return doc;
}
