// Builds a branded, bilingual quote PDF in the browser with jsPDF.
// Note: jsPDF's built-in fonts can't draw "₡", so amounts use "CRC".
import type { Vehicle } from '@/lib/fleet';

export interface QuoteInput {
  number: string;
  date: string; // YYYY-MM-DD
  validDays: number;
  customer: string;
  phone: string;
  email: string;
  vehicle: Vehicle;
  start: string;
  end: string;
  days: number;
  pricePerDay: number; // CRC
  zeroDeductible: boolean;
  zeroDeductibleUSDPerDay: number;
  rate: number | null; // CRC per USD
  deliveryPlace: string;
  deliveryFee: number; // CRC
  discount: number; // CRC
  notes: string;
}

export function quoteTotals(q: QuoteInput) {
  const rental = q.pricePerDay * q.days;
  const zdUSD = q.zeroDeductible ? q.zeroDeductibleUSDPerDay * q.days : 0;
  const zdCRC = q.zeroDeductible && q.rate ? Math.round(zdUSD * q.rate) : 0;
  const total = Math.max(0, rental + zdCRC + q.deliveryFee - q.discount);
  return { rental, zdUSD, zdCRC, total, advance: Math.round(total / 2), pendingUSD: q.zeroDeductible && !q.rate ? zdUSD : 0 };
}

const crc = (n: number) => `CRC ${Math.round(n).toLocaleString('es-CR')}`;
const d = (iso: string) =>
  new Date(`${iso}T12:00:00Z`).toLocaleDateString('es-CR', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });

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

export async function buildQuotePdf(q: QuoteInput) {
  const { jsPDF } = await import('jspdf');
  const doc = new jsPDF({ unit: 'pt', format: 'letter' });
  const W = doc.internal.pageSize.getWidth();
  const M = 42;
  const forest: [number, number, number] = [27, 67, 50];
  const dark: [number, number, number] = [15, 42, 31];
  const amber: [number, number, number] = [212, 160, 23];
  const sand: [number, number, number] = [245, 230, 200];
  const muted: [number, number, number] = [82, 121, 111];
  const t = quoteTotals(q);

  // Header band
  doc.setFillColor(...dark);
  doc.rect(0, 0, W, 110, 'F');
  // The logo is white on transparent (about 3.26:1), so it sits on the dark band.
  const logo = await loadLogo();
  if (logo) {
    doc.addImage(logo, 'PNG', M, 24, 156, 48);
  } else {
    doc.setTextColor(255, 255, 255);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(22);
    doc.text('Sloth Rent a Car', M, 56);
  }
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(...sand);
  doc.text('Turrialba · Costa Rica · slothrentacar.com', M, 90);
  doc.setTextColor(...amber);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(16);
  doc.text('COTIZACIÓN / QUOTE', W - M, 50, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(255, 255, 255);
  doc.text(`N.º ${q.number}`, W - M, 68, { align: 'right' });
  doc.text(`${d(q.date)} · Válida ${q.validDays} días / Valid ${q.validDays} days`, W - M, 84, { align: 'right' });

  // Customer + trip boxes
  let y = 140;
  const box = (x: number, w: number, title: string, lines: string[]) => {
    doc.setFillColor(250, 250, 247);
    doc.setDrawColor(230, 230, 225);
    doc.roundedRect(x, y, w, 96, 8, 8, 'FD');
    doc.setTextColor(...muted);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.text(title, x + 14, y + 20);
    doc.setTextColor(30, 30, 30);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.5);
    lines.filter(Boolean).forEach((l, i) => doc.text(l, x + 14, y + 40 + i * 16, { maxWidth: w - 28 }));
  };
  const half = (W - 2 * M - 14) / 2;
  box(M, half, 'CLIENTE / CUSTOMER', [q.customer || '—', q.phone, q.email]);
  box(M + half + 14, half, 'ALQUILER / RENTAL', [
    `${q.vehicle.name} ${q.vehicle.year} · ${q.vehicle.passengers} pas. · ${q.vehicle.drive} · Automático`,
    `Retiro / Pickup: ${d(q.start)}`,
    `Devolución / Return: ${d(q.end)}`,
    q.deliveryPlace ? `Entrega / Delivery: ${q.deliveryPlace}` : '',
  ]);

  // Line items
  y += 124;
  doc.setFillColor(...forest);
  doc.roundedRect(M, y, W - 2 * M, 26, 6, 6, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text('DESCRIPCIÓN / DESCRIPTION', M + 14, y + 17);
  doc.text('CANT. / QTY', W - M - 190, y + 17, { align: 'right' });
  doc.text('PRECIO / PRICE', W - M - 100, y + 17, { align: 'right' });
  doc.text('TOTAL', W - M - 14, y + 17, { align: 'right' });
  y += 26;
  const item = (desc: string, qty: string, price: string, total: string, shade: boolean) => {
    if (shade) {
      doc.setFillColor(253, 246, 232);
      doc.rect(M, y, W - 2 * M, 28, 'F');
    }
    doc.setTextColor(30, 30, 30);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text(desc, M + 14, y + 18, { maxWidth: W - 2 * M - 230 });
    doc.text(qty, W - M - 190, y + 18, { align: 'right' });
    doc.text(price, W - M - 100, y + 18, { align: 'right' });
    doc.text(total, W - M - 14, y + 18, { align: 'right' });
    y += 28;
  };
  let shade = false;
  item(`Alquiler ${q.vehicle.name} / Rental`, `${q.days} d`, crc(q.pricePerDay), crc(t.rental), (shade = !shade));
  if (q.zeroDeductible)
    item(
      'Deducible cero / Zero deductible',
      `${q.days} d`,
      `USD ${q.zeroDeductibleUSDPerDay}`,
      q.rate ? crc(t.zdCRC) : `USD ${t.zdUSD}`,
      (shade = !shade),
    );
  if (q.deliveryFee) item(`Entrega / Delivery${q.deliveryPlace ? `: ${q.deliveryPlace}` : ''}`, '1', crc(q.deliveryFee), crc(q.deliveryFee), (shade = !shade));
  if (q.discount) item('Descuento / Discount', '1', `- ${crc(q.discount)}`, `- ${crc(q.discount)}`, (shade = !shade));

  // Totals
  y += 10;
  const tx = W - M - 230;
  doc.setDrawColor(...amber);
  doc.setLineWidth(1.5);
  doc.line(tx, y, W - M, y);
  y += 22;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(...forest);
  doc.text('TOTAL', tx, y);
  doc.text(crc(t.total) + (t.pendingUSD ? ` + USD ${t.pendingUSD}` : ''), W - M, y, { align: 'right' });
  if (q.rate) {
    y += 15;
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...muted);
    doc.text(`≈ USD ${(t.total / q.rate).toFixed(0)} (TC ${q.rate.toFixed(2)})`, W - M, y, { align: 'right' });
  }
  y += 20;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(30, 30, 30);
  doc.text('Adelanto para reservar (50%) / Deposit to book', tx, y);
  doc.setFont('helvetica', 'bold');
  doc.text(crc(t.advance), W - M, y + 15, { align: 'right' });

  // Included + requirements
  y += 44;
  const col = (x: number, title: string, lines: string[]) => {
    doc.setTextColor(...forest);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text(title, x, y);
    doc.setTextColor(50, 50, 50);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    lines.forEach((l, i) => doc.text(`•  ${l}`, x, y + 18 + i * 15, { maxWidth: half - 10 }));
  };
  col(M, 'Incluye / Included', [
    'Seguro: robo, pérdida total y daños a terceros',
    'Insurance: theft, total loss, third-party damage',
    'Tanque lleno, se devuelve lleno / Full-to-full fuel',
    'Asistencia por WhatsApp / WhatsApp support',
  ]);
  col(M + half + 14, 'Requisitos / Requirements', [
    'Edad mínima 25 años / Minimum age 25',
    'Licencia con 3+ años / License held 3+ years',
    'Garantía: tarjeta de crédito o efectivo',
    'Guarantee: credit card or cash',
  ]);

  if (q.notes) {
    y += 92;
    doc.setTextColor(...forest);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.text('Notas / Notes', M, y);
    doc.setTextColor(50, 50, 50);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.text(q.notes, M, y + 16, { maxWidth: W - 2 * M });
  }

  // Footer
  const H = doc.internal.pageSize.getHeight();
  doc.setFillColor(...sand);
  doc.rect(0, H - 56, W, 56, 'F');
  doc.setTextColor(...forest);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text('¡Gracias por elegirnos! / Thank you for choosing us!', W / 2, H - 34, { align: 'center' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text('Turrialba, Ruta 10, frente al colegio IET, Plaza Nuri · WhatsApp +506 7189 6080 · slothrentacar.com', W / 2, H - 18, { align: 'center' });

  return doc;
}
