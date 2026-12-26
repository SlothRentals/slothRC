// Genera el PDF de una cotización sin abrir el panel ni un navegador.
// Uso: node scripts/cotizar.mjs datos.json salida.pdf
//
// datos.json (mínimo): { "customer": "Karla Cordero", "slug": "toyota-rush-2023",
//   "start": "2027-01-11", "end": "2027-01-17" }
// Opcionales: phone, email, pricePerDay, zeroDeductible, rate (₡ por dólar; obligatorio
// con zeroDeductible), more: [{ slug, pricePerDay? }], options, hideAdvance (true por
// defecto), lang (es | en | bi; es por defecto), startNote, endNote, deliveryPlace,
// deliveryFee, discount, notes, number, date. Significado: QuoteInput en lib/panel/quotePdf.ts.
import { readFile, writeFile } from 'node:fs/promises';
import { fleet } from '../lib/fleet.ts';
import { buildQuotePdf, quoteTotals } from '../lib/panel/quotePdf.ts';

const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error('Uso: node scripts/cotizar.mjs datos.json salida.pdf');

// quotePdf.ts carga fuentes y fotos con fetch y FileReader: aquí salen de public/.
globalThis.fetch = async (url) => new Response(await readFile(new URL(`../public${url}`, import.meta.url)));
globalThis.FileReader = class {
  async readAsDataURL(blob) {
    this.result = `data:;base64,${Buffer.from(await blob.arrayBuffer()).toString('base64')}`;
    this.onload();
  }
};

const { slug, more = [], ...data } = JSON.parse(await readFile(input, 'utf8'));
const pick = (s, pricePerDay) => {
  const vehicle = fleet.find((v) => v.slug === s);
  if (!vehicle) throw new Error(`Vehículo desconocido: ${s}. Opciones: ${fleet.map((v) => v.slug).join(', ')}`);
  return { vehicle, pricePerDay: pricePerDay ?? vehicle.pricePerDayCRC };
};
const days = Math.round((Date.parse(data.end) - Date.parse(data.start)) / 86_400_000);
if (!(days > 0)) throw new Error('Revise las fechas: "end" debe ser posterior a "start"');
if (data.zeroDeductible && !(data.rate > 0)) throw new Error('Falta "rate": el deducible cero se cobra en colones');

const date = data.date ?? new Date().toLocaleDateString('en-CA', { timeZone: 'America/Costa_Rica' });
const quote = {
  number: `SL-${date.replace(/-/g, '').slice(2)}-${(data.customer?.trim().split(/\s+/)[0] || 'CLI').slice(0, 4).toUpperCase()}`,
  validDays: 7, customer: '', phone: '', email: '', zeroDeductible: false, zeroDeductibleUSDPerDay: 15, rate: null,
  deliveryPlace: '', deliveryFee: 0, discount: 0, notes: '', lang: 'es', hideAdvance: true,
  ...data,
  ...pick(slug, data.pricePerDay),
  more: more.map((m) => pick(m.slug, m.pricePerDay)),
  date,
  days,
};
const doc = await buildQuotePdf(quote);
await writeFile(output, Buffer.from(doc.output('arraybuffer')));
console.log(`${output}: ${days} días${quote.options ? '' : `, total ₡${quoteTotals(quote).total}`}`);
