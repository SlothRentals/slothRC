// Finance PDFs built in the browser with jsPDF: only expenses, only income,
// or the full monthly report with statistics and charts.
// jsPDF's built-in fonts can't draw "₡", so amounts use "CRC".
import type { jsPDF as JsPDF } from 'jspdf';
import { fleet } from './fleet';
import { PAY_METHODS, monthLabel, periodLabel, type FinanceEntry, type MonthSummary, type PeriodSummary } from './finance';

export type FinancePdfKind = 'gastos' | 'ingresos' | 'reporte' | 'periodo';

type RGB = [number, number, number];
const forest: RGB = [27, 67, 50];
const dark: RGB = [15, 42, 31];
const amber: RGB = [212, 160, 23];
const sand: RGB = [245, 230, 200];
const muted: RGB = [82, 121, 111];
const rose: RGB = [190, 60, 70];
const green: RGB = [45, 140, 90];

const crc = (n: number) => `${n < 0 ? '-' : ''}CRC ${Math.abs(Math.round(n)).toLocaleString('es-CR')}`;
const vName = (slug?: string) => (slug ? fleet.find((v) => v.slug === slug)?.name ?? slug : '');
const method = (m: string) => PAY_METHODS.find((x) => x.id === m)?.label ?? '';
const shortDate = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('es-CR', { day: '2-digit', month: 'short', timeZone: 'UTC' });

async function loadLogo(): Promise<string | null> {
  try {
    const blob = await (await fetch('/images/LOGOSLOTH.png')).blob();
    return await new Promise((res) => {
      const r = new FileReader();
      r.onload = () => res(r.result as string);
      r.onerror = () => res(null);
      r.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export async function buildFinancePdf(kind: FinancePdfKind, month: MonthSummary | null, p?: PeriodSummary): Promise<JsPDF> {
  if (kind === 'periodo' ? !p : !month) throw new Error('Faltan datos para el PDF');
  const s = month as MonthSummary; // only read for the monthly kinds
  const docLabel = kind === 'periodo' ? periodLabel(p!.from, p!.to) : monthLabel(s.month);
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'letter' });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 40;
  const title = kind === 'gastos' ? 'GASTOS' : kind === 'ingresos' ? 'INGRESOS' : kind === 'periodo' ? 'CORTE DEL PERIODO' : 'REPORTE MENSUAL';

  // Header band
  doc.setFillColor(...dark);
  doc.rect(0, 0, W, 96, 'F');
  const logo = await loadLogo();
  if (logo) doc.addImage(logo, 'PNG', M, 22, 140, 43);
  else {
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(20);
    doc.text('Sloth Rent a Car', M, 52);
  }
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.setTextColor(...amber);
  doc.text(title, W - M, 44, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(255, 255, 255);
  doc.text(docLabel, W - M, 62, { align: 'right' });
  doc.setTextColor(...sand);
  doc.setFontSize(8.5);
  doc.text(`Generado ${new Date().toLocaleString('es-CR', { timeZone: 'America/Costa_Rica' })}`, W - M, 78, { align: 'right' });

  let y = 120;
  const ensure = (need: number) => {
    if (y + need > H - 40) {
      doc.addPage();
      y = 48;
    }
  };
  const heading = (t: string) => {
    ensure(48);
    y += 6;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...forest);
    doc.text(t.toUpperCase(), M, y);
    y += 14;
  };

  // KPI boxes
  const kpis: [string, string, RGB][] =
    kind === 'periodo'
      ? [['Ingresos', crc(p!.income), green], ['Gastos', crc(p!.expenses), rose], ['Ganancia', crc(p!.net), p!.net >= 0 ? green : rose], ['Promedio / mes', crc(p!.avgNet), forest], ['Saldo final', crc(p!.closing), forest]]
      : kind === 'gastos'
      ? [['Total gastos', crc(s.expenses), rose], ['Movimientos', String(s.entries.filter((e) => e.type === 'gasto').length), forest], ['Mayor gasto', s.biggestExpense ? crc(s.biggestExpense.amount) : '-', forest]]
      : kind === 'ingresos'
        ? [['Total ingresos', crc(s.income), green], ['Movimientos', String(s.entries.filter((e) => e.type === 'ingreso').length), forest], ['Promedio', crc(s.income / Math.max(1, s.entries.filter((e) => e.type === 'ingreso').length)), forest]]
        : [['Saldo inicial', crc(s.opening), forest], ['Ingresos', crc(s.income), green], ['Gastos', crc(s.expenses), rose], ['Ganancia', crc(s.net), s.net >= 0 ? green : rose], ['Saldo final', crc(s.closing), forest]];
  const gap = 8;
  const bw = (W - 2 * M - gap * (kpis.length - 1)) / kpis.length;
  kpis.forEach(([label, value, color], i) => {
    const x = M + i * (bw + gap);
    doc.setFillColor(250, 250, 247);
    doc.setDrawColor(230, 230, 225);
    doc.roundedRect(x, y, bw, 52, 6, 6, 'FD');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(...muted);
    doc.text(label.toUpperCase(), x + 10, y + 17);
    doc.setFontSize(kpis.length > 3 ? 10.5 : 13);
    doc.setTextColor(...color);
    doc.text(value, x + 10, y + 38, { maxWidth: bw - 16 });
  });
  y += 72;
  if (kind === 'reporte' || kind === 'periodo') {
    const inc = kind === 'periodo' ? p!.income : s.income;
    const mg = kind === 'periodo' ? p!.margin : s.margin;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...muted);
    doc.text(`Margen de ganancia: ${inc ? Math.round(mg * 100) + '%' : '-'}`, M, y);
    y += 20;
  }

  // Horizontal bars (category / partner breakdowns)
  const bars = (t: string, data: Record<string, number>, color: RGB) => {
    const items = Object.entries(data).sort((a, b) => b[1] - a[1]);
    if (!items.length) return;
    heading(t);
    const max = Math.max(...items.map((i) => i[1]));
    const total = items.reduce((a, i) => a + i[1], 0);
    const labelW = 150;
    const barW = W - 2 * M - labelW - 120;
    for (const [k, v] of items) {
      ensure(18);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(40, 40, 40);
      doc.text(k, M, y + 9, { maxWidth: labelW - 8 });
      doc.setFillColor(238, 240, 236);
      doc.rect(M + labelW, y + 1, barW, 10, 'F');
      doc.setFillColor(...color);
      doc.rect(M + labelW, y + 1, Math.max(1, (v / max) * barW), 10, 'F');
      doc.text(`${crc(v)}  (${Math.round((v / total) * 100)}%)`, W - M, y + 9, { align: 'right' });
      y += 16;
    }
    y += 10;
  };

  // Daily cash flow: income/expense bars and the running balance line
  // Daily cash flow in two stacked panels with their own scales, so big
  // balances don't flatten the daily bars: cash balance line on top, then
  // income (green) and expense (red) bars per day.
  const flowChart = () => {
    heading('Flujo de caja del mes');
    ensure(230);
    const x0 = M + 50;
    const w = W - M - x0;
    const step = w / s.daily.length;
    const k = (v: number) => `${Math.round(v / 1000).toLocaleString('es-CR')}k`;
    const grid = (top: number, h: number, lo: number, hi: number) => {
      const yOf = (v: number) => top + ((hi - v) / (hi - lo || 1)) * h;
      doc.setDrawColor(230, 230, 225);
      doc.setLineWidth(0.5);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(7);
      doc.setTextColor(...muted);
      for (let i = 0; i <= 2; i++) {
        const v = lo + ((hi - lo) * i) / 2;
        doc.line(x0, yOf(v), x0 + w, yOf(v));
        doc.text(k(v), x0 - 4, yOf(v) + 2.5, { align: 'right' });
      }
      return yOf;
    };
    const label = (t: string, ty: number, c: RGB) => {
      doc.setFillColor(...c);
      doc.rect(M, ty - 6, 7, 7, 'F');
      doc.setFontSize(8);
      doc.setTextColor(60, 60, 60);
      doc.text(t, M + 11, ty);
    };

    // Balance panel
    label('Saldo de caja', y + 4, forest);
    let top = y + 14;
    const bal = s.daily.map((d) => d.balance);
    const bMin = Math.min(...bal, s.opening);
    const bMax = Math.max(...bal, s.opening);
    const pad = Math.max(1, (bMax - bMin) * 0.15);
    const yB = grid(top, 70, bMin - pad, bMax + pad);
    doc.setDrawColor(...forest);
    doc.setLineWidth(1.6);
    s.daily.forEach((d, i) => {
      const prev = i ? s.daily[i - 1].balance : s.opening;
      doc.line(x0 + (i - 0.5 < 0 ? 0 : i - 0.5) * step, yB(prev), x0 + (i + 0.5) * step, yB(d.balance));
    });
    doc.setLineWidth(0.5);
    doc.setFontSize(7.5);
    doc.setTextColor(...forest);
    doc.text(crc(s.closing), x0 + w, yB(s.closing) - 5, { align: 'right' });

    // Daily bars panel
    top += 96;
    label('Ingresos', top - 8, green);
    doc.setFillColor(...rose);
    doc.rect(M + 60, top - 14, 7, 7, 'F');
    doc.setTextColor(60, 60, 60);
    doc.text('Gastos', M + 71, top - 8);
    top += 2;
    const dMax = Math.max(1, ...s.daily.flatMap((d) => [d.income, d.expenses]));
    const yD = grid(top, 80, 0, dMax);
    const bwid = Math.max(1, step / 2 - 1);
    s.daily.forEach((d, i) => {
      const cx = x0 + i * step;
      if (d.income) {
        doc.setFillColor(...green);
        doc.rect(cx + 1, yD(d.income), bwid, yD(0) - yD(d.income), 'F');
      }
      if (d.expenses) {
        doc.setFillColor(...rose);
        doc.rect(cx + 1 + bwid, yD(d.expenses), bwid, yD(0) - yD(d.expenses), 'F');
      }
      doc.setFontSize(7);
      doc.setTextColor(...muted);
      if ((i + 1) % 5 === 0 || i === 0) doc.text(String(i + 1), cx + step / 2, top + 90, { align: 'center' });
    });
    y = top + 108;
  };

  // Movements table
  const table = (t: string, list: FinanceEntry[], showType: boolean) => {
    heading(t);
    const cols = showType
      ? [{ h: 'Fecha', w: 48 }, { h: 'Tipo', w: 44 }, { h: 'Categoría', w: 104 }, { h: 'Descripción', w: 150 }, { h: 'Socio', w: 66 }, { h: 'Monto', w: 0 }]
      : [{ h: 'Fecha', w: 48 }, { h: 'Categoría', w: 110 }, { h: 'Descripción', w: 170 }, { h: 'Socio', w: 66 }, { h: 'Método', w: 60 }, { h: 'Monto', w: 0 }];
    const head = () => {
      doc.setFillColor(...forest);
      doc.rect(M, y, W - 2 * M, 18, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(255, 255, 255);
      let x = M + 6;
      cols.forEach((c, i) => {
        if (i === cols.length - 1) doc.text(c.h, W - M - 6, y + 12, { align: 'right' });
        else doc.text(c.h, x, y + 12);
        x += c.w;
      });
      y += 18;
    };
    ensure(40);
    head();
    if (!list.length) {
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(120, 120, 120);
      doc.setFontSize(9);
      doc.text('Sin movimientos.', M + 6, y + 14);
      y += 24;
      return;
    }
    doc.setFont('helvetica', 'normal');
    list.forEach((e, n) => {
      const desc = [e.description, vName(e.vehicle)].filter(Boolean).join(' · ');
      const lines = doc.splitTextToSize(desc || '-', (showType ? 150 : 170) - 8) as string[];
      const rowH = Math.max(16, lines.length * 10 + 6);
      if (y + rowH > H - 40) {
        doc.addPage();
        y = 48;
        head();
        doc.setFont('helvetica', 'normal');
      }
      if (n % 2) {
        doc.setFillColor(248, 248, 244);
        doc.rect(M, y, W - 2 * M, rowH, 'F');
      }
      doc.setFontSize(8);
      doc.setTextColor(40, 40, 40);
      const cells = showType
        ? [shortDate(e.date), e.type === 'ingreso' ? 'Ingreso' : 'Gasto', e.category, lines, e.partner]
        : [shortDate(e.date), e.category, lines, e.partner, method(e.method)];
      let x = M + 6;
      cells.forEach((c, i) => {
        doc.text(c as string | string[], x, y + 11, { maxWidth: cols[i].w - 8 });
        x += cols[i].w;
      });
      const isInc = e.type === 'ingreso';
      doc.setTextColor(...(showType ? (isInc ? green : rose) : [40, 40, 40] as RGB));
      doc.text(`${showType && !isInc ? '-' : ''}${crc(e.amount)}`, W - M - 6, y + 11, { align: 'right' });
      y += rowH;
    });
    const total = list.reduce((a, e) => a + (showType && e.type === 'gasto' ? -e.amount : e.amount), 0);
    ensure(24);
    doc.setDrawColor(...forest);
    doc.line(M, y + 2, W - M, y + 2);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...forest);
    doc.text(showType ? 'NETO' : 'TOTAL', M + 6, y + 16);
    doc.text(crc(total), W - M - 6, y + 16, { align: 'right' });
    y += 34;
  };

  // Period: income vs expenses per month, with the net on top
  const monthChart = (P: PeriodSummary) => {
    heading('Ingresos y gastos por mes');
    ensure(170);
    const h = 120;
    const x0 = M + 46;
    const w = W - M - x0;
    const top = y + 10;
    const max = Math.max(1, ...P.months.flatMap((m) => [m.income, m.expenses]));
    const yOf = (v: number) => top + h - (v / max) * h;
    doc.setDrawColor(225, 225, 220);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7);
    doc.setTextColor(...muted);
    for (let i = 0; i <= 4; i++) {
      const v = (max * i) / 4;
      doc.line(x0, yOf(v), x0 + w, yOf(v));
      doc.text(`${Math.round(v / 1000).toLocaleString('es-CR')}k`, x0 - 4, yOf(v) + 2.5, { align: 'right' });
    }
    const step = w / P.months.length;
    const bwid = Math.min(18, step / 2 - 2);
    P.months.forEach((m, i) => {
      const cx = x0 + i * step + step / 2;
      if (m.income) {
        doc.setFillColor(...green);
        doc.rect(cx - bwid, yOf(m.income), bwid, yOf(0) - yOf(m.income), 'F');
      }
      if (m.expenses) {
        doc.setFillColor(...rose);
        doc.rect(cx, yOf(m.expenses), bwid, yOf(0) - yOf(m.expenses), 'F');
      }
      doc.setTextColor(...muted);
      doc.setFontSize(P.months.length > 12 ? 5.5 : 7);
      doc.text(`${monthLabel(m.month).slice(0, 3)} ${m.month.slice(2, 4)}`, cx, top + h + 10, { align: 'center' });
      if (m.income || m.expenses) {
        doc.setTextColor(...(m.net >= 0 ? green : rose));
        doc.text(`${m.net >= 0 ? '+' : '-'}${Math.round(Math.abs(m.net) / 1000)}k`, cx, top - 3, { align: 'center' });
      }
    });
    y = top + h + 28;
  };

  const monthsTable = (P: PeriodSummary) => {
    heading('Detalle por mes');
    const cols = ['Mes', 'Ingresos', 'Gastos', 'Ganancia', 'Saldo final'];
    const xs = [M + 6, M + 200, M + 290, M + 380, W - M - 6];
    const head = () => {
      doc.setFillColor(...forest);
      doc.rect(M, y, W - 2 * M, 18, 'F');
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(255, 255, 255);
      cols.forEach((c, i) => doc.text(c, xs[i], y + 12, { align: i ? 'right' : 'left' }));
      y += 18;
    };
    ensure(40);
    head();
    doc.setFont('helvetica', 'normal');
    P.months.forEach((m, n) => {
      if (y + 16 > H - 40) {
        doc.addPage();
        y = 48;
        head();
        doc.setFont('helvetica', 'normal');
      }
      if (n % 2) {
        doc.setFillColor(248, 248, 244);
        doc.rect(M, y, W - 2 * M, 16, 'F');
      }
      doc.setFontSize(8.5);
      doc.setTextColor(40, 40, 40);
      doc.text(monthLabel(m.month), xs[0], y + 11);
      doc.text(crc(m.income), xs[1], y + 11, { align: 'right' });
      doc.text(crc(m.expenses), xs[2], y + 11, { align: 'right' });
      doc.setTextColor(...(m.net >= 0 ? green : rose));
      doc.text(crc(m.net), xs[3], y + 11, { align: 'right' });
      doc.setTextColor(40, 40, 40);
      doc.text(crc(m.closing), xs[4], y + 11, { align: 'right' });
      y += 16;
    });
    ensure(24);
    doc.setDrawColor(...forest);
    doc.line(M, y + 2, W - M, y + 2);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9);
    doc.setTextColor(...forest);
    doc.text('TOTAL', xs[0], y + 16);
    doc.text(crc(P.income), xs[1], y + 16, { align: 'right' });
    doc.text(crc(P.expenses), xs[2], y + 16, { align: 'right' });
    doc.text(crc(P.net), xs[3], y + 16, { align: 'right' });
    doc.text(crc(P.closing), xs[4], y + 16, { align: 'right' });
    y += 34;
  };

  if (kind === 'periodo') {
    const P = p!;
    monthChart(P);
    monthsTable(P);
    if (P.best) {
      ensure(30);
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(...muted);
      doc.text(`Mejor mes: ${monthLabel(P.best.month)} (${crc(P.best.net)})${P.worst ? `   ·   Mes más bajo: ${monthLabel(P.worst.month)} (${crc(P.worst.net)})` : ''}`, M, y);
      y += 22;
    }
    bars('Gastos por categoría', P.expenseByCategory, rose);
    bars('Gastos por socio', P.expenseByPartner, amber);
    bars('Ingresos por categoría', P.incomeByCategory, green);
  }

  const expenses = s?.entries.filter((e) => e.type === 'gasto') ?? [];
  const income = s?.entries.filter((e) => e.type === 'ingreso') ?? [];
  if (kind === 'gastos') {
    bars('Gastos por categoría', s.expenseByCategory, rose);
    bars('Gastos por socio', s.expenseByPartner, amber);
    table('Detalle de gastos', expenses, false);
  } else if (kind === 'ingresos') {
    bars('Ingresos por categoría', s.incomeByCategory, green);
    table('Detalle de ingresos', income, false);
  } else if (kind === 'reporte') {
    flowChart();
    bars('Gastos por categoría', s.expenseByCategory, rose);
    bars('Gastos por socio', s.expenseByPartner, amber);
    bars('Ingresos por categoría', s.incomeByCategory, green);
    if (Object.keys(s.expenseByVehicle).length) {
      bars('Gastos por vehículo', Object.fromEntries(Object.entries(s.expenseByVehicle).map(([k, v]) => [vName(k), v])), forest);
    }
    table('Todos los movimientos', s.entries, true);
  }

  // Footer with page numbers
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(...muted);
    doc.text(`Sloth Rent a Car · ${title.toLowerCase()} ${docLabel} · Documento interno`, M, H - 20);
    doc.text(`${p} / ${pages}`, W - M, H - 20, { align: 'right' });
  }
  return doc;
}
