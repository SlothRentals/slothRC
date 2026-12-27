// Builds the branded quote PDF in the browser with jsPDF.
// Fonts (with the "₡" glyph) and photos are served from /public, so the PDF
// stays small enough to email and works under the site's CSP.
import type { jsPDF as JsPDF } from 'jspdf';
import type { Vehicle } from '@/lib/fleet';

type QuoteVehicle = Vehicle & { twinOf?: string };

export interface QuoteInput {
  number: string;
  date: string; // YYYY-MM-DD
  validDays: number;
  customer: string;
  phone: string;
  email: string;
  vehicle: QuoteVehicle;
  pricePerDay: number; // CRC
  /** Extra vehicles for the same dates. */
  more?: { vehicle: QuoteVehicle; pricePerDay: number }[];
  /** The vehicles are alternatives to choose from: each has its own total and nothing is added up. */
  options?: boolean;
  /** Leaves the 50% advance out of the PDF. */
  hideAdvance?: boolean;
  start: string;
  end: string;
  startNote?: string; // e.g. "6:00 a.m."
  endNote?: string;
  days: number;
  zeroDeductible: boolean;
  zeroDeductibleUSDPerDay: number; // per vehicle
  rate: number | null; // CRC per USD
  deliveryPlace: string;
  deliveryFee: number; // CRC
  discount: number; // CRC
  notes: string;
  /** "bi" (default) prints Spanish with English underneath. */
  lang?: 'bi' | 'es' | 'en';
}

const quoteVehicles = (q: QuoteInput) => [{ vehicle: q.vehicle, pricePerDay: q.pricePerDay }, ...(q.more ?? [])];

export function quoteTotals(q: QuoteInput) {
  const vehicles = quoteVehicles(q);
  const rental = vehicles.reduce((sum, v) => sum + v.pricePerDay * q.days, 0);
  const zdUSD = q.zeroDeductible ? q.zeroDeductibleUSDPerDay * q.days * vehicles.length : 0;
  const zdCRC = q.zeroDeductible && q.rate ? Math.round(q.zeroDeductibleUSDPerDay * q.rate) * q.days * vehicles.length : 0;
  const total = Math.max(0, rental + zdCRC + q.deliveryFee - q.discount);
  return { rental, zdUSD, zdCRC, total, advance: Math.round(total / 2), pendingUSD: q.zeroDeductible && !q.rate ? zdUSD : 0 };
}

export type RGB = [number, number, number];
const forest: RGB = [27, 67, 50];
const dark: RGB = [15, 42, 31];
const leaf: RGB = [122, 182, 72];
const lime: RGB = [190, 224, 130];
const ink: RGB = [28, 36, 32];
const muted: RGB = [106, 122, 114];
const line: RGB = [222, 229, 224];
const mist: RGB = [244, 248, 243];
const white: RGB = [255, 255, 255];

export async function loadBase64(url: string): Promise<string | null> {
  try {
    const r = await fetch(url);
    if (!r.ok) return null;
    const blob = await r.blob();
    return await new Promise((res) => {
      const reader = new FileReader();
      reader.onload = () => res((reader.result as string).split(',')[1] ?? null);
      reader.onerror = () => res(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

export const FONTS = { regular: 'Inter-Regular', semibold: 'Inter-SemiBold', display: 'Syne-Bold' } as const;
export type Font = keyof typeof FONTS;

/** Registers the brand fonts. Returns false if any is missing (Helvetica is used then). */
export async function loadFonts(doc: JsPDF): Promise<boolean> {
  const names = Object.values(FONTS);
  const files = await Promise.all(names.map((n) => loadBase64(`/fonts/pdf/${n}.ttf`)));
  if (files.some((f) => !f)) return false;
  names.forEach((n, i) => {
    doc.addFileToVFS(`${n}.ttf`, files[i]!);
    doc.addFont(`${n}.ttf`, n, 'normal');
  });
  return true;
}

export const thousands = (n: number) => String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
const day = (iso: string, locale: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
/** Drops characters the embedded fonts can't draw, such as emojis. */
export const clean = (s: string) => s.replace(/[^\n\x20-\x7e\u00a0-\u017f\u2013\u2014\u2018\u2019\u201c\u201d\u2022\u2026\u20a1\u20ac]/g, '').trim();

export async function buildQuotePdf(q: QuoteInput) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'letter', compress: true });
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const M = 42;
  const CW = W - 2 * M;
  const FOOTER = 46;
  const vehicles = quoteVehicles(q);
  const t = quoteTotals(q);

  const [branded, header, ...photos] = await Promise.all([
    loadFonts(doc),
    loadBase64('/images/cotizacion/encabezado.jpg'),
    ...vehicles.map(({ vehicle: v }) => loadBase64(`/images/cotizacion/${v.twinOf ?? v.slug}.jpg`)),
  ]);

  const crc = (n: number) => `${branded ? '₡' : 'CRC '}${thousands(n)}`;
  const lang = q.lang ?? 'bi';
  const tr = (es: string, en: string) => (lang === 'en' ? en : es);
  /** English line under the Spanish one, only in bilingual quotes. */
  const sub = (en: string) => (lang === 'bi' ? en : '');
  const dateMain = (iso: string) => day(iso, lang === 'en' ? 'en-US' : 'es-CR');

  const style = (font: Font, size: number, color: RGB) => {
    if (branded) doc.setFont(FONTS[font], 'normal');
    else doc.setFont('helvetica', font === 'regular' ? 'normal' : 'bold');
    doc.setFontSize(size);
    doc.setTextColor(...color);
  };
  const text = (s: string, x: number, y: number, font: Font, size: number, color: RGB, align: 'left' | 'right' | 'center' = 'left') => {
    style(font, size, color);
    doc.text(s, x, y, { align });
  };
  /** Wraps to a width; keeps at most `max` lines. */
  const wrap = (s: string, w: number, font: Font, size: number, max = 99): string[] => {
    style(font, size, ink);
    const lines = doc.splitTextToSize(s, w) as string[];
    return lines.length > max ? [...lines.slice(0, max - 1), `${lines[max - 1].replace(/.{2}$/, '')}…`] : lines;
  };
  const label = (es: string, en: string, x: number, y: number) => {
    const main = tr(es, en).toUpperCase();
    text(main, x, y, 'semibold', 7.5, forest);
    if (sub(en) && en !== es) {
      const w = doc.getTextWidth(main);
      text(en, x + w + 5, y, 'regular', 7.5, muted);
    }
  };
  const hr = (x1: number, x2: number, y: number) => {
    doc.setDrawColor(...line);
    doc.setLineWidth(0.7);
    doc.line(x1, y, x2, y);
  };

  let y = 0;
  /** Starts a new page when the next block doesn't fit above the footer. */
  const ensure = (h: number) => {
    if (y + h <= H - FOOTER - 8) return;
    doc.addPage();
    doc.setFillColor(...dark);
    doc.rect(0, 0, W, 34, 'F');
    text('Sloth Rent a Car', M, 22, 'semibold', 9.5, white);
    text(q.number, W - M, 22, 'regular', 9, lime, 'right');
    y = 62;
  };

  /* Header */
  const HEAD = 138;
  doc.setFillColor(...dark);
  doc.rect(0, 0, W, HEAD, 'F');
  if (header) doc.addImage(header, 'JPEG', 0, 0, W, HEAD);
  else text('Sloth Rent a Car', M, 56, 'display', 22, white);
  const title = tr('Cotización', 'Quote');
  text(title, M, 101, 'display', 23, white);
  if (sub('Quote')) {
    const w = doc.getTextWidth(title);
    text('Quote', M + w + 9, 101, 'regular', 13, lime);
  }
  text(`${q.number}  ·  ${dateMain(q.date)}`, M, 119, 'regular', 9, white);
  doc.setFillColor(...leaf);
  doc.rect(0, HEAD, W, 3, 'F');

  /* Customer and dates */
  y = HEAD + 30;
  const gap = 18;
  const colW = (CW - 2 * gap) / 3;
  const place = clean(q.deliveryPlace);
  const cols = [
    { es: 'Cliente', en: 'Customer', main: clean(q.customer) || '—', lines: [clean(q.phone), clean(q.email)] },
    { es: 'Retiro', en: 'Pickup', main: dateMain(q.start), lines: [clean(q.startNote ?? ''), sub(day(q.start, 'en-US')), place] },
    { es: 'Devolución', en: 'Return', main: dateMain(q.end), lines: [clean(q.endNote ?? ''), sub(day(q.end, 'en-US'))] },
  ].map((c) => ({
    ...c,
    mainLines: wrap(c.main, colW, 'semibold', 11, 2),
    subLines: c.lines.filter(Boolean).flatMap((l) => wrap(l, colW, 'regular', 8.5, 2)),
  }));
  const colsH = Math.max(...cols.map((c) => c.mainLines.length * 13 + c.subLines.length * 12));
  cols.forEach((c, i) => {
    const x = M + i * (colW + gap);
    if (i) {
      doc.setDrawColor(...line);
      doc.setLineWidth(0.7);
      doc.line(x - gap / 2, y - 7, x - gap / 2, y + 8 + colsH);
    }
    label(c.es, c.en, x, y);
    c.mainLines.forEach((l, j) => text(l, x, y + 17 + j * 13, 'semibold', 11, ink));
    const y2 = y + 17 + c.mainLines.length * 13;
    c.subLines.forEach((l, j) => text(l, x, y2 + 1 + j * 12, 'regular', 8.5, muted));
  });
  y += 24 + colsH;

  /* Vehicles: one wide card, or a two-column grid */
  const photo = (i: number, x: number, top: number, w: number, h: number) => {
    const img = photos[i];
    if (!img) return;
    const p = doc.getImageProperties(img);
    const k = Math.min(w / p.width, h / p.height);
    doc.addImage(img, 'JPEG', x + (w - p.width * k) / 2, top + (h - p.height * k) / 2, p.width * k, p.height * k);
  };
  const card = (x: number, w: number, h: number) => {
    doc.setFillColor(...white);
    doc.setDrawColor(...line);
    doc.setLineWidth(0.9);
    doc.roundedRect(x, y, w, h, 10, 10, 'FD');
  };
  const specs = (v: QuoteVehicle) => ({
    main: [tr(`${v.passengers} pasajeros`, `${v.passengers} passengers`), tr('Automático', 'Automatic'), v.drive],
    en: sub(`${v.passengers} passengers · Automatic · ${v.drive}`),
  });
  if (vehicles.length === 1) {
    const h = 116;
    const v = q.vehicle;
    card(M, CW, h);
    photo(0, M + 14, y + 8, 222, h - 16);
    const x = M + 262;
    label('Su vehículo', 'Your vehicle', x, y + 25);
    text(v.name, x, y + 48, 'display', 19, forest);
    text(String(v.year), x, y + 62, 'regular', 9.5, muted);
    let cx = x;
    specs(v).main.forEach((s) => {
      style('semibold', 8.5, forest);
      const w = doc.getTextWidth(s) + 16;
      doc.setFillColor(...mist);
      doc.roundedRect(cx, y + 71, w, 19, 9.5, 9.5, 'F');
      doc.text(s, cx + 8, y + 83.7);
      cx += w + 6;
    });
    if (specs(v).en) text(specs(v).en, x, y + 103, 'regular', 8, muted);
    y += h + 24;
  } else {
    const perRow = vehicles.length === 3 ? 3 : 2;
    const w = (CW - 14 * (perRow - 1)) / perRow;
    const h = perRow === 3 ? 130 : 148;
    vehicles.forEach(({ vehicle: v }, i) => {
      if (i % perRow === 0) ensure(h);
      const x = M + (i % perRow) * (w + 14);
      card(x, w, h);
      const pad = perRow === 3 ? 12 : 16;
      photo(i, x + pad + 4, y + 10, w - 2 * pad - 8, h - 60);
      text(v.name, x + pad, y + h - 30, 'display', perRow === 3 ? 12 : 13.5, forest);
      const line2 = perRow === 3 ? specs(v).main : [String(v.year), ...specs(v).main];
      text(line2.join(' · '), x + pad, y + h - 15, 'regular', 8.5, muted);
      if (i % perRow === perRow - 1 || i === vehicles.length - 1) y += h + 14;
    });
    y += 12;
  }

  /* Price lines */
  const xQty = W - M - 190;
  const xPrice = W - M - (q.options ? 104 : 92);
  const xTotal = W - M;
  ensure(70);
  label('Detalle', 'Details', M, y);
  text(tr('DÍAS', 'DAYS'), xQty, y, 'semibold', 7.5, muted, 'right');
  text(tr('POR DÍA', 'PER DAY'), xPrice, y, 'semibold', 7.5, muted, 'right');
  text('TOTAL', xTotal, y, 'semibold', 7.5, muted, 'right');
  y += 8;
  hr(M, W - M, y);
  const item = (es: string, en: string, qty: string, price: string, total: string) => {
    const two = !!sub(en);
    const h = two ? 29 : 25;
    const mid = y + (two ? 17 : 16);
    ensure(h);
    text(wrap(tr(es, en), xQty - M - 40, 'semibold', 10, 1)[0], M, y + (two ? 13 : 16), 'semibold', 10, ink);
    if (two) text(wrap(en, xQty - M - 40, 'regular', 8, 1)[0], M, y + 23, 'regular', 8, muted);
    text(qty, xQty, mid, 'regular', 10, ink, 'right');
    text(price, xPrice, mid, 'regular', 10, ink, 'right');
    text(total, xTotal, mid, 'semibold', 10, ink, 'right');
    y += h;
    hr(M, W - M, y);
  };
  // In an options quote, delivery, discount and zero deductible belong to every option.
  const optionTotal = (pricePerDay: number) => quoteTotals({ ...q, pricePerDay, more: [], options: false });
  const money = (o: ReturnType<typeof quoteTotals>) => crc(o.total) + (o.pendingUSD ? ` + $${o.pendingUSD}` : '');
  const perDay = (price: number) => crc(price) + (q.options && q.zeroDeductible ? ` + ${q.rate ? crc(q.zeroDeductibleUSDPerDay * q.rate) : `$${q.zeroDeductibleUSDPerDay}`}` : '');
  vehicles.forEach(({ vehicle: v, pricePerDay }) =>
    item(`Alquiler ${v.name}`, `${v.name} rental`, String(q.days), perDay(pricePerDay), q.options ? money(optionTotal(pricePerDay)) : crc(pricePerDay * q.days)),
  );
  if (q.zeroDeductible && !q.options) {
    const n = vehicles.length;
    item(
      `Deducible cero ($${q.zeroDeductibleUSDPerDay} por día)${n > 1 ? ` (${n} vehículos)` : ''}`,
      `Zero deductible ($${q.zeroDeductibleUSDPerDay} per day)${n > 1 ? ` (${n} vehicles)` : ''}`,
      String(q.days),
      q.rate ? crc(Math.round(q.zeroDeductibleUSDPerDay * q.rate) * n) : `$${q.zeroDeductibleUSDPerDay * n}`,
      q.rate ? crc(t.zdCRC) : `$${t.zdUSD}`,
    );
  }
  if (q.deliveryFee) item(`Entrega${place ? `: ${place}` : ''}`, `Delivery${place ? `: ${place}` : ''}`, '', '', crc(q.deliveryFee));
  if (q.discount) item('Descuento', 'Discount', '', '', `-${crc(q.discount)}`);

  /* Total */
  y += 14;
  const TH = 66;
  ensure(TH);
  doc.setFillColor(...forest);
  doc.roundedRect(M, y, CW, TH, 10, 10, 'F');
  const pct = (es: string, en: string) => (lang === 'bi' ? `${es} / ${en}` : tr(es, en));
  const xr = W - M - 20;
  const coverage = () =>
    text(q.zeroDeductible ? pct('Con deducible cero', 'With zero deductible') : pct('Sin deducible cero', 'Without zero deductible'), xr, y + 41, 'semibold', 11, white, 'right');
  if (q.options) {
    const cheapest = Math.min(...vehicles.map((v) => v.pricePerDay));
    text(pct(`Desde, por ${q.days} días`, `From, for ${q.days} days`), M + 20, y + 23, 'regular', 9.5, lime);
    text(money(optionTotal(cheapest)), M + 20, y + 48, 'semibold', 23, white);
    text(pct('Usted elige el vehículo', 'You choose the vehicle'), xr, y + 23, 'regular', 8.5, lime, 'right');
    coverage();
  } else {
    text('Total', M + 20, y + 23, 'regular', 9.5, lime);
    text(money(t), M + 20, y + 48, 'semibold', 23, white);
    if (q.rate) {
      const w = doc.getTextWidth(crc(t.total));
      text(`≈ $${thousands(t.total / q.rate)} (${tr('TC', 'rate')} ${q.rate.toFixed(2).replace('.', ',')})`, M + 20 + w + 10, y + 48, 'regular', 10, lime);
    }
    if (q.hideAdvance) coverage();
    else {
      text(pct('Adelanto del 50%, tras la revisión', '50% advance, after review'), xr, y + 23, 'regular', 8.5, lime, 'right');
      text(crc(t.advance), xr, y + 41, 'semibold', 13, white, 'right');
    }
  }
  text(pct(`Válida ${q.validDays} días`, `Valid for ${q.validDays} days`), xr, y + 55, 'regular', 8, lime, 'right');
  y += TH + 23;

  /* Included and requirements */
  const half = (CW - 28) / 2;
  const list = (x: number, es: string, en: string, rows: [string, string][]) => {
    label(es, en, x, y);
    let ly = y + 17;
    rows.forEach(([a, b]) => {
      doc.setDrawColor(...leaf);
      doc.setLineWidth(1.4);
      doc.lines([[2.4, 2.6], [4.6, -5.6]], x, ly - 3.2);
      text(tr(a, b), x + 14, ly, 'regular', 9, ink);
      if (sub(b)) text(b, x + 14, ly + 9.5, 'regular', 7.5, muted);
      ly += sub(b) ? 23 : 15.5;
    });
    return ly;
  };
  ensure(lang === 'bi' ? 75 : 50);
  const left = list(M, 'Incluye', 'Included', [
    ['Seguro: robo, pérdida total y daños a terceros', 'Insurance: theft, total loss, third-party damage'],
    ['Tanque lleno; se devuelve lleno', 'Full tank; return it full'],
    ['Asistencia por WhatsApp', 'WhatsApp support'],
  ]);
  const right = list(M + half + 28, 'Requisitos', 'Requirements', [
    ['Edad mínima de 25 años', 'Minimum age 25'],
    ['Licencia con 3 años o más', 'License held for 3+ years'],
    ['Garantía: tarjeta de crédito o efectivo', 'Guarantee: credit card or cash'],
  ]);
  y = Math.max(left, right) + 2;

  /* Notes */
  const notes = clean(q.notes);
  if (notes) {
    const rows = wrap(notes, CW - 28, 'regular', 9);
    ensure(Math.min(rows.length, 4) * 12.5 + 5);
    label('Notas', 'Notes', M, y);
    y += 15;
    rows.forEach((r) => {
      ensure(4);
      text(r, M, y, 'regular', 9, ink);
      y += 12.5;
    });
  }

  /* Footer on every page */
  for (let p = 1; p <= doc.getNumberOfPages(); p++) {
    doc.setPage(p);
    doc.setFillColor(...mist);
    doc.rect(0, H - FOOTER, W, FOOTER, 'F');
    text('WhatsApp +506 7189 6080', M, H - 27, 'semibold', 9, forest);
    text('Turrialba, Ruta 10, frente al colegio IET, Plaza Nuri', M, H - 14.5, 'regular', 8, muted);
    text('slothrentacar.com', W - M, H - 27, 'semibold', 9, forest, 'right');
    text(pct('Gracias por elegirnos', 'Thank you for choosing us'), W - M, H - 14.5, 'regular', 8, muted, 'right');
  }

  return doc;
}
