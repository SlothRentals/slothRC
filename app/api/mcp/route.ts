// Remote MCP server so the owners can ask the Claude app (web or phone) about
// availability and reservations. Add it in Claude: Customize > Connectors >
// Add custom connector, URL https://<site>/api/mcp, sign-in "API key" sent in
// the Authorization header as "Bearer <MCP_SECRET>".
// Stateless Streamable HTTP: every request is a JSON-RPC POST answered with JSON.
// Tools: availability, listing and stats (read-only), plus crear_reserva and
// confirmar_reserva and cancelar_reserva so owners can book trusted customers
// from Claude (every write is read back to verify it was saved),
// enviar_correo_reserva (same guest email the panel sends; crear_reserva sends
// it automatically when a correo is given), and the finance tools (registrar_gasto, registrar_ingreso, resumen_finanzas,
// eliminar_movimiento, borrar_finanzas).
import { timingSafeEqual } from 'crypto';
import { after } from 'next/server';
import { getReservation, listReservations, saveReservation } from '@/lib/panel/store';
import type { Reservation } from '@/lib/panel/types';
import { fleet } from '@/lib/panel/fleet';
import { addDays, overlapDays, rentalDays, todayCR } from '@/lib/panel/dates';
import { PARTNERS, PAY_METHODS, monthLabel, monthOf, monthSummary, periodLabel, periodSummary, resolveCategory, resolvePartner, RENTAL_CATEGORY, type FinanceEntry } from '@/lib/panel/finance';
import { deleteCloses, deleteEntries, listCloses, saveEntries, saveSettings } from '@/lib/panel/financeStore';
import { loadLedger, syncSheets } from '@/lib/panel/ledger';
import { sheetsConfigured } from '@/lib/panel/sheets';
import { entryNotice, financeNotice, notify, reservationNotice } from '@/lib/panel/notify';
import { emailConfigured, reservationEmail, sendEmail } from '@/lib/panel/email';
import { formUrl, newFormToken } from '@/lib/panel/registro';

export const dynamic = 'force-dynamic';
// Google Sheets is updated after answering and can take a while.
export const maxDuration = 60;

const SERVER_INFO = { name: 'sloth-rent-a-car', version: '1.0.0' };
const SUPPORTED_VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];
const DATE = /^\d{4}-\d{2}-\d{2}$/;

function authorized(req: Request): boolean {
  const secret = process.env.MCP_SECRET;
  if (!secret || secret.length < 16) return false;
  const auth = req.headers.get('authorization') ?? '';
  const given = auth.startsWith('Bearer ') ? auth.slice(7).trim() : (req.headers.get('x-api-key') ?? '').trim();
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

/* ------------------------------ helpers ------------------------------ */
const active = (r: Reservation) => r.status !== 'cancelada';
const overlaps = (r: Reservation, from: string, to: string) => active(r) && r.start <= to && from <= r.end;
const vName = (slug: string) => fleet.find((v) => v.slug === slug)?.name ?? slug;
const crc = (n: number) => `₡${Math.round(n).toLocaleString('es-CR')}`;
const who = (r: Reservation) => (r.kind === 'bloqueo' ? `bloqueo${r.notes ? ` (${r.notes})` : ''}` : `${r.customer || 'sin nombre'} [${r.status}]`);

const code = (r: Reservation) => r.id.slice(0, 8);
const nowCR = () => new Date().toLocaleTimeString('es-CR', { timeZone: 'America/Costa_Rica', hour: '2-digit', minute: '2-digit', hour12: false });
const liveStamp = (today: string) => `🔎 Consultado EN VIVO en el panel: ${today} a las ${nowCR()} (hora de Costa Rica).`;
const PENDING_ALERT = '⚠️⚠️⚠️ ATENCIÓN: QUEDÓ COMO PENDIENTE, NO ESTÁ CONFIRMADA ⚠️⚠️⚠️';

// Reads the reservation back from the database after saving, so Claude only
// says "hecho" when the panel really has it.
async function verifySaved(r: Reservation): Promise<Reservation> {
  const back = await getReservation(r.id).catch(() => null);
  if (!back || back.vehicle !== r.vehicle || back.start !== r.start || back.end !== r.end || back.status !== r.status) {
    throw new Error(
      `❌❌ NO SE GUARDÓ EN EL PANEL ❌❌ (no se pudo verificar la reserva ${code(r)}). Dile al dueño en grande que NO quedó hecha y que lo intente de nuevo o la cree desde el panel. No digas que está reservada.`,
    );
  }
  return back;
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

// Sends the guest the same reservation email the panel sends (same template,
// same Resend account, EMAIL_BCC copy included). Never throws: the booking is
// already saved, so a mail problem is reported as a line for the owner.
async function sendGuestEmail(r: Reservation, withForm: boolean): Promise<string> {
  if (r.kind !== 'reserva' || r.status === 'cancelada') return '📧 No se envió correo (no es una reserva activa).';
  if (!EMAIL.test(r.email)) return `⚠️ No se envió el correo: "${r.email}" no parece un correo válido.`;
  if (!emailConfigured()) return '⚠️ No se envió el correo: el envío de correos no está configurado en el panel (faltan RESEND_API_KEY y EMAIL_FROM en Vercel).';
  try {
    if (withForm && !r.formToken && !r.checkin) {
      r.formToken = newFormToken();
      await saveReservation(r);
    }
    const link = withForm && r.formToken && !r.checkin ? formUrl(r.formToken) : undefined;
    const { subject, html } = reservationEmail(r, link);
    await sendEmail({ to: r.email, subject, html });
    if (link) {
      r.formSentAt = new Date().toISOString();
      await saveReservation(r).catch(() => {});
    }
    return `📧 Correo de reserva enviado a ${r.email} (${r.lang === 'en' ? 'en inglés' : 'en español'}${link ? ', con el enlace del formulario de registro' : ''}).`;
  } catch (e) {
    return `⚠️ La reserva sí quedó guardada, pero NO se pudo enviar el correo a ${r.email}: ${e instanceof Error ? e.message : 'error desconocido'}. Se puede reenviar con enviar_correo_reserva o desde el panel.`;
  }
}

const langOf = (v: unknown): 'es' | 'en' | undefined => {
  const s = String(v ?? '').trim().toLowerCase();
  if (['en', 'ingles', 'inglés', 'english'].includes(s)) return 'en';
  if (['es', 'espanol', 'español', 'spanish'].includes(s)) return 'es';
  return undefined;
};

function pendingBlock(rows: Reservation[]): string {
  const p = rows.filter((r) => r.kind === 'reserva' && r.status === 'pendiente');
  if (!p.length) return '';
  return `⚠️⚠️⚠️ ATENCIÓN: HAY RESERVAS PENDIENTES, NO CONFIRMADAS ⚠️⚠️⚠️\n${p.length} reserva${p.length === 1 ? '' : 's'} PENDIENTE${p.length === 1 ? '' : 'S'} (sin confirmar): ${p
    .map((r) => `[${code(r)}] ${vName(r.vehicle)} ${r.start}→${r.end} ${r.customer || 'sin nombre'}`)
    .join('; ')}. Avísale al dueño en grande y ofrécele confirmarlas con confirmar_reserva.\n`;
}
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

function resolveVehicle(q?: string) {
  if (!q) return undefined;
  const t = q.toLowerCase().trim();
  // Best match wins, so "vitara tami" picks Vitara Tami and plain "vitara" picks the Suzuki Vitara.
  const score = (v: (typeof fleet)[number]) => {
    const n = v.name.toLowerCase();
    if (v.slug === t || n === t) return 3;
    if (n.includes(t)) return 2;
    return t.includes(n.split(' ').slice(1).join(' ')) ? 1 : 0;
  };
  const exact = fleet.map((v) => ({ v, s: score(v) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s)[0]?.v;
  if (exact) return exact;
  // tolerate typos like "Agia" or "Vitarra"
  const scored = fleet
    .map((v) => ({ v, d: Math.min(...t.split(/\s+/).map((w) => editDistance(w, v.name.toLowerCase().split(' ').slice(1).join(' ')))) }))
    .sort((a, b) => a.d - b.d);
  return scored[0] && scored[0].d <= 2 && (!scored[1] || scored[1].d > scored[0].d) ? scored[0].v : undefined;
}

function checkDate(v: unknown, field: string): string {
  if (typeof v !== 'string' || !DATE.test(v)) throw new Error(`"${field}" debe ser una fecha YYYY-MM-DD`);
  return v;
}

/* ------------------------------- tools ------------------------------- */
const TOOLS = [
  {
    name: 'consultar_disponibilidad',
    title: 'Consultar disponibilidad',
    description:
      'Dice qué vehículos de Sloth Rent a Car están libres u ocupados en una fecha o rango de fechas (retiro y devolución incluidos), leyendo el panel EN VIVO. OBLIGATORIO: llámalo SIEMPRE que mencionen una fecha o pregunten "¿está disponible...?", "¿qué hay libre...?", o antes de cotizar o reservar, AUNQUE ya lo hayas consultado antes en la conversación (las reservas cambian en cualquier momento). Nunca respondas sobre disponibilidad de memoria ni con datos de un mensaje anterior. Fechas en formato YYYY-MM-DD; si no dicen el año, usa la próxima vez que llegue esa fecha.',
    inputSchema: {
      type: 'object',
      properties: {
        desde: { type: 'string', description: 'Primer día, YYYY-MM-DD' },
        hasta: { type: 'string', description: 'Último día, YYYY-MM-DD. Si es un solo día, igual a "desde".' },
        vehiculo: { type: 'string', description: 'Opcional: nombre del vehículo (Agya, Swift, Venue, Vitara, Rush, Santa Fe)' },
        pasajeros_minimo: { type: 'number', description: 'Opcional: solo vehículos con al menos esta cantidad de pasajeros' },
      },
      required: ['desde'],
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'listar_reservas',
    title: 'Listar reservas',
    description: 'Lista las reservas y bloqueos que tocan un rango de fechas, con cliente, vehículo, fechas, lugar de entrega, total, adelanto y estado, leyendo el panel EN VIVO. Llámalo de nuevo cada vez que pregunten por reservas; no uses resultados viejos. Si hay reservas PENDIENTES, avísalo en grande.',
    inputSchema: {
      type: 'object',
      properties: {
        desde: { type: 'string', description: 'YYYY-MM-DD. Por defecto hoy.' },
        hasta: { type: 'string', description: 'YYYY-MM-DD. Por defecto 30 días después de "desde".' },
        vehiculo: { type: 'string', description: 'Opcional: filtrar por vehículo' },
        incluir_canceladas: { type: 'boolean', description: 'Por defecto false' },
      },
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'resumen_periodo',
    title: 'Resumen de un periodo',
    description: 'Estadísticas de un periodo: cantidad de alquileres, días alquilados, ocupación e ingresos, total y por vehículo. Ingresos y alquileres se cuentan por fecha de retiro.',
    inputSchema: {
      type: 'object',
      properties: {
        desde: { type: 'string', description: 'YYYY-MM-DD' },
        hasta: { type: 'string', description: 'YYYY-MM-DD' },
      },
      required: ['desde', 'hasta'],
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'crear_reserva',
    title: 'Crear reserva',
    description:
      'Crea una reserva (o un bloqueo de fechas) directamente en el calendario del panel, CONFIRMADA. Úsalo cuando un dueño pida reservar: si ya tienes vehículo, fechas y nombre del cliente, LLÁMALO DE INMEDIATO, sin pedir confirmación extra. Nunca digas "queda pendiente", "lo dejo anotado" ni "ya está reservada" sin haber llamado esta herramienta y recibido "✅ RESERVACIÓN HECHA". La herramienta revisa la disponibilidad en vivo y vuelve a leer el panel para verificar que quedó guardada. Si choca con otra reserva no se crea, salvo que el dueño confirme con forzar=true. Si falta el nombre del cliente, pregúntalo. NO uses estado "pendiente" salvo que el dueño lo pida con esas palabras. Al terminar, copia al dueño el mensaje de la herramienta tal cual, empezando con el titular en grande.',
    inputSchema: {
      type: 'object',
      properties: {
        vehiculo: { type: 'string', description: 'Agya, Swift, Venue, Vitara, Rush o Santa Fe' },
        desde: { type: 'string', description: 'Día de retiro, YYYY-MM-DD' },
        hasta: { type: 'string', description: 'Día de devolución, YYYY-MM-DD' },
        cliente: { type: 'string', description: 'Nombre del cliente (obligatorio para reservas)' },
        telefono: { type: 'string', description: 'Opcional: teléfono o WhatsApp' },
        correo: { type: 'string', description: 'Opcional: correo del cliente. Si se da, al crear la reserva se le envía automáticamente el correo de reserva (el mismo que manda el panel).' },
        idioma: { type: 'string', enum: ['es', 'en'], description: 'Idioma del correo al cliente: es (por defecto) o en. Usa en si el cliente escribe en inglés o el dueño lo pide.' },
        enviar_correo: { type: 'boolean', description: 'Por defecto true: si hay correo, se envía. false solo si el dueño dice que no le mande correo.' },
        incluir_formulario: { type: 'boolean', description: 'Opcional, por defecto false: incluir en el correo el enlace del formulario de registro (documentos). Solo si el dueño lo pide.' },
        lugar: { type: 'string', description: 'Opcional: lugar de entrega (por defecto Turrialba)' },
        hora_retiro: { type: 'string', description: 'Opcional: HH:MM' },
        hora_devolucion: { type: 'string', description: 'Opcional: HH:MM' },
        total: { type: 'number', description: 'Opcional: total en colones. Si no lo dicen, se calcula con la tarifa por día × días.' },
        adelanto: { type: 'number', description: 'Opcional: adelanto recibido en colones (por defecto 0)' },
        estado: { type: 'string', enum: ['confirmada', 'pendiente'], description: 'Siempre confirmada. "pendiente" SOLO si el dueño dijo explícitamente que la deje pendiente.' },
        tipo: { type: 'string', enum: ['reserva', 'bloqueo'], description: 'bloqueo = taller, uso propio o no disponible. Por defecto reserva.' },
        notas: { type: 'string', description: 'Opcional' },
        forzar: { type: 'boolean', description: 'true solo si el dueño confirmó crearla aunque choque con otra reserva' },
      },
      required: ['vehiculo', 'desde', 'hasta'],
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  },
  {
    name: 'enviar_correo_reserva',
    title: 'Enviar correo de reserva al cliente',
    description: 'Envía (o reenvía) al cliente el correo de reserva del panel para una reserva que ya existe, usando su código. Si das un correo, se guarda en la reserva y se envía ahí. Úsalo cuando el dueño dé el correo de un cliente después de reservar, o pida reenviar el correo.',
    inputSchema: {
      type: 'object',
      properties: {
        codigo: { type: 'string', description: 'Código de la reserva (los primeros 8 caracteres bastan)' },
        correo: { type: 'string', description: 'Opcional: correo del cliente (si no, usa el que ya tiene la reserva)' },
        idioma: { type: 'string', enum: ['es', 'en'], description: 'Opcional: idioma del correo (es o en). Si no, usa el de la reserva.' },
        incluir_formulario: { type: 'boolean', description: 'Opcional, por defecto false: incluir el enlace del formulario de registro' },
      },
      required: ['codigo'],
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  },
  {
    name: 'confirmar_reserva',
    title: 'Confirmar reserva pendiente',
    description: 'Pasa una reserva PENDIENTE a CONFIRMADA en el panel y verifica que quedó guardada. Usa el código que muestra listar_reservas o crear_reserva. Úsalo cuando el dueño diga que confirme una reserva o cuando aparezca una reserva pendiente que el dueño quiere confirmar.',
    inputSchema: {
      type: 'object',
      properties: { codigo: { type: 'string', description: 'Código de la reserva (los primeros 8 caracteres bastan)' } },
      required: ['codigo'],
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
  },
  {
    name: 'cancelar_reserva',
    title: 'Cancelar reserva',
    description: 'Marca una reserva como cancelada (libera las fechas; no la borra). Usa el código que muestra listar_reservas o crear_reserva. Confirma con el dueño antes de cancelar.',
    inputSchema: {
      type: 'object',
      properties: { codigo: { type: 'string', description: 'Código de la reserva (los primeros 8 caracteres bastan)' } },
      required: ['codigo'],
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
  },
  {
    name: 'registrar_gasto',
    title: 'Registrar gasto',
    description:
      `Registra un gasto del negocio en las finanzas del panel (se rebaja del saldo de caja). Úsalo cuando un socio diga que pagó algo: gasolina, taller, lavado, repuestos, marchamo, publicidad, etc. Socios: ${PARTNERS.join(', ')}. Si no dicen quién lo pagó, pregúntalo. Montos en colones; si lo dan en dólares, pregunta el tipo de cambio o conviértelo y dilo. Confirma el resumen al terminar.`,
    inputSchema: {
      type: 'object',
      properties: {
        monto: { type: 'number', description: 'Monto en colones (CRC), positivo' },
        socio: { type: 'string', enum: [...PARTNERS], description: 'Quién lo pagó' },
        descripcion: { type: 'string', description: 'Qué se pagó, ej. "Cambio de aceite Rush"' },
        categoria: { type: 'string', description: 'Combustible, Mantenimiento y taller, Repuestos y llantas, Lavado y limpieza, Seguro y marchamo, Cuota de vehículo, Publicidad, Comisiones, Salarios y servicios profesionales, Local y servicios, Entrega y transporte, Impuestos u Otros' },
        fecha: { type: 'string', description: 'YYYY-MM-DD. Por defecto hoy.' },
        metodo: { type: 'string', enum: PAY_METHODS.map((m) => m.id), description: 'Opcional' },
        vehiculo: { type: 'string', description: 'Opcional: vehículo al que corresponde el gasto' },
      },
      required: ['monto', 'socio', 'descripcion'],
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  },
  {
    name: 'registrar_ingreso',
    title: 'Registrar ingreso',
    description:
      'Registra un ingreso APARTE de las rentas (suma al saldo de caja): entrega, cero deducible, cargo extra, comisión o aporte de un socio. Las rentas NO se registran aquí: el total de cada reserva confirmada entra solo a la caja el día del retiro. Si el monto de una renta está mal, se corrige en la reserva. Montos en colones.',
    inputSchema: {
      type: 'object',
      properties: {
        monto: { type: 'number', description: 'Monto en colones (CRC), positivo' },
        descripcion: { type: 'string', description: 'Ej. "Limpieza extra Agya, Juan Pérez"' },
        categoria: { type: 'string', description: 'Entrega y transporte, Cero deducible, Cargos extra, Comisiones, Aporte de socio u Otros' },
        socio: { type: 'string', enum: [...PARTNERS], description: 'Opcional: socio que recibió el dinero o hizo el aporte' },
        fecha: { type: 'string', description: 'YYYY-MM-DD. Por defecto hoy.' },
        metodo: { type: 'string', enum: PAY_METHODS.map((m) => m.id), description: 'Opcional' },
        vehiculo: { type: 'string', description: 'Opcional' },
      },
      required: ['monto', 'descripcion'],
    },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
  },
  {
    name: 'resumen_finanzas',
    title: 'Resumen de finanzas del mes',
    description: 'Ingresos (rentas de las reservas confirmadas, que entran solas, y otros ingresos), gastos, ganancia, saldo de caja, gastos por socio y por categoría de un mes, y si el mes ya está cerrado. Puede listar los movimientos. Con desde_mes y hasta_mes da el corte de varios meses o de un año.',
    inputSchema: {
      type: 'object',
      properties: {
        mes: { type: 'string', description: 'YYYY-MM. Por defecto el mes actual.' },
        socio: { type: 'string', enum: [...PARTNERS], description: 'Opcional: solo los movimientos de este socio' },
        listar: { type: 'boolean', description: 'true para incluir cada movimiento' },
        desde_mes: { type: 'string', description: 'Opcional, YYYY-MM: con hasta_mes da el corte de varios meses o de un año (totales, mes por mes, por socio y categoría)' },
        hasta_mes: { type: 'string', description: 'Opcional, YYYY-MM' },
      },
    },
    annotations: { readOnlyHint: true },
  },
  {
    name: 'eliminar_movimiento',
    title: 'Eliminar un movimiento',
    description:
      'Borra un gasto o ingreso de las finanzas. Primero usa resumen_finanzas con listar: true para ver los movimientos y su código entre corchetes. Si el usuario no dio el código, búscalo por fecha, monto o descripción y confirma cuál es antes de borrar.',
    inputSchema: {
      type: 'object',
      properties: { codigo: { type: 'string', description: 'Código del movimiento (al menos 6 caracteres), el que aparece entre corchetes en resumen_finanzas' } },
      required: ['codigo'],
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
  },
  {
    name: 'borrar_finanzas',
    title: 'Borrar finanzas (un mes o todo)',
    description:
      'Borra en bloque los movimientos de finanzas: de un mes (alcance "mes") o todo (alcance "todo": movimientos, cierres de mes y saldo inicial). No toca las reservas, y las rentas de las reservas confirmadas siguen contando en la caja. Llámalo primero SIN confirmar para ver qué se borraría, muéstraselo al usuario y pide que confirme con sus palabras; solo entonces vuelve a llamarlo con confirmar: true. No se puede deshacer.',
    inputSchema: {
      type: 'object',
      properties: {
        alcance: { type: 'string', enum: ['mes', 'todo'], description: '"mes" = solo un mes; "todo" = todas las finanzas' },
        mes: { type: 'string', description: 'YYYY-MM, obligatorio si alcance es "mes"' },
        confirmar: { type: 'boolean', description: 'true solo después de que el usuario confirmó el borrado' },
      },
      required: ['alcance'],
    },
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true },
  },
  {
    name: 'hoy',
    title: 'Resumen de hoy',
    description: 'Fecha de hoy en Costa Rica, vehículos disponibles y ocupados hoy, y entregas y devoluciones de los próximos 7 días.',
    inputSchema: { type: 'object', properties: {} },
    annotations: { readOnlyHint: true },
  },
];

async function callTool(name: string, args: Record<string, unknown>): Promise<string> {
  const all = await listReservations();
  const today = todayCR();

  if (name === 'consultar_disponibilidad') {
    const from = checkDate(args.desde, 'desde');
    const to = args.hasta ? checkDate(args.hasta, 'hasta') : from;
    if (to < from) throw new Error('"hasta" es antes de "desde"');
    let cars = fleet;
    if (args.vehiculo) {
      const v = resolveVehicle(String(args.vehiculo));
      if (!v) throw new Error(`No conozco el vehículo "${args.vehiculo}". Flota: ${fleet.map((f) => f.name).join(', ')}`);
      // Asking for a model also shows its other units (e.g. both Vitaras), unless a specific unit was named.
      cars = fleet.filter((f) => f.slug === v.slug || (!v.twinOf && f.twinOf === v.slug));
    }
    if (typeof args.pasajeros_minimo === 'number') cars = cars.filter((v) => v.passengers >= Number(args.pasajeros_minimo));
    const lines = cars.map((v) => {
      const hits = all.filter((r) => r.vehicle === v.slug && overlaps(r, from, to));
      return hits.length
        ? `❌ ${v.name} (${v.passengers} pas.): OCUPADO — ${hits.map((r) => `${who(r)} ${r.start}→${r.end}`).join('; ')}`
        : `✅ ${v.name} (${v.passengers} pas., ${crc(v.pricePerDayCRC)}/día): DISPONIBLE`;
    });
    const free = lines.filter((l) => l.startsWith('✅')).length;
    const pend = all.filter((r) => cars.some((v) => v.slug === r.vehicle) && overlaps(r, from, to));
    return `${liveStamp(today)}\nDisponibilidad del ${from} al ${to} (retiro y devolución incluidos):\n${free} de ${cars.length} libres.\n${lines.join('\n')}${pend.some((r) => r.status === 'pendiente') ? `\n${pendingBlock(pend)}` : ''}`;
  }

  if (name === 'listar_reservas') {
    const from = args.desde ? checkDate(args.desde, 'desde') : today;
    const to = args.hasta ? checkDate(args.hasta, 'hasta') : addDays(from, 30);
    const v = args.vehiculo ? resolveVehicle(String(args.vehiculo)) : undefined;
    const rows = all
      .filter((r) => r.start <= to && from <= r.end)
      .filter((r) => args.incluir_canceladas || active(r))
      .filter((r) => !v || r.vehicle === v.slug)
      .sort((a, b) => a.start.localeCompare(b.start));
    if (!rows.length) return `${liveStamp(today)}\nNo hay reservas entre ${from} y ${to}.`;
    return `${liveStamp(today)}\n${pendingBlock(rows)}Reservas entre ${from} y ${to} (${rows.length}):\n` + rows
      .map((r) =>
        r.kind === 'bloqueo'
          ? `• [${code(r)}] ${r.start}→${r.end} · ${vName(r.vehicle)} · BLOQUEO${r.notes ? ` (${r.notes})` : ''}`
          : `• [${code(r)}] ${r.start}→${r.end} (${rentalDays(r.start, r.end)} d) · ${vName(r.vehicle)} · ${r.customer || 'sin nombre'}${r.phone ? ` ${r.phone}` : ''} · ${r.status === 'pendiente' ? '⚠️ PENDIENTE (sin confirmar)' : r.status}${r.place ? ` · entrega: ${r.place}` : ''}${r.total ? ` · total ${crc(r.total)}, adelanto ${crc(r.advance || 0)}` : ''}${r.notes ? ` · notas: ${r.notes}` : ''}`,
      )
      .join('\n');
  }

  if (name === 'resumen_periodo') {
    const from = checkDate(args.desde, 'desde');
    const to = checkDate(args.hasta, 'hasta');
    const totalDays = rentalDays(from, to) + 1;
    const rentals = all.filter((r) => r.kind === 'reserva' && active(r));
    const started = rentals.filter((r) => r.start >= from && r.start <= to);
    const income = started.reduce((s, r) => s + (r.total || 0), 0);
    const days = rentals.reduce((s, r) => s + overlapDays(r.start, r.end, from, to), 0);
    const per = fleet.map((v) => {
      const vr = rentals.filter((r) => r.vehicle === v.slug);
      const d = vr.reduce((s, r) => s + overlapDays(r.start, r.end, from, to), 0);
      const st = vr.filter((r) => r.start >= from && r.start <= to);
      return `• ${v.name}: ${st.length} alquileres, ${d} días (${Math.round((d / totalDays) * 100)}%), ${crc(st.reduce((s, r) => s + (r.total || 0), 0))}`;
    });
    return `Resumen del ${from} al ${to}:\nAlquileres: ${started.length} (${started.filter((r) => r.status === 'confirmada').length} confirmados)\nDías alquilados: ${days} de ${fleet.length * totalDays} (${Math.round((days / (fleet.length * totalDays)) * 100)}% de ocupación)\nIngresos: ${crc(income)}\n${per.join('\n')}`;
  }

  if (name === 'crear_reserva') {
    const v = resolveVehicle(String(args.vehiculo ?? ''));
    if (!v) throw new Error(`No conozco el vehículo "${args.vehiculo}". Flota: ${fleet.map((f) => f.name).join(', ')}`);
    const from = checkDate(args.desde, 'desde');
    const to = checkDate(args.hasta, 'hasta');
    if (to < from) throw new Error('La devolución ("hasta") es antes del retiro ("desde").');
    if (to < today) throw new Error('Esas fechas ya pasaron.');
    const kind = args.tipo === 'bloqueo' ? 'bloqueo' : 'reserva';
    const customer = String(args.cliente ?? '').trim().slice(0, 200);
    if (kind === 'reserva' && !customer) throw new Error('Falta el nombre del cliente. Pregúntaselo al dueño.');
    // Re-read the panel right before saving, in case someone booked in the meantime.
    const fresh = await listReservations();
    const hits = fresh.filter((r) => r.vehicle === v.slug && overlaps(r, from, to));
    if (hits.length && args.forzar !== true) {
      return `❌ NO SE CREÓ LA RESERVA: el ${v.name} ya está ocupado en esas fechas — ${hits.map((r) => `${who(r)} ${r.start}→${r.end}`).join('; ')}. Pregunta al dueño si quiere otro vehículo, otras fechas, o crearla igual (forzar=true).`;
    }
    const days = rentalDays(from, to);
    const total = kind === 'reserva' ? Math.max(0, Number(args.total ?? v.pricePerDayCRC * days) || 0) : 0;
    const advance = kind === 'reserva' ? Math.max(0, Number(args.adelanto ?? 0) || 0) : 0;
    const hours = [
      TIME.test(String(args.hora_retiro ?? '')) ? `Hora de retiro: ${args.hora_retiro}` : '',
      TIME.test(String(args.hora_devolucion ?? '')) ? `Hora de devolución: ${args.hora_devolucion}` : '',
    ].filter(Boolean);
    const now = new Date().toISOString();
    const r: Reservation = {
      id: crypto.randomUUID(),
      vehicle: v.slug,
      kind,
      status: kind === 'bloqueo' ? 'confirmada' : args.estado === 'pendiente' ? 'pendiente' : 'confirmada',
      start: from,
      end: to,
      lang: langOf(args.idioma) ?? 'es',
      customer: kind === 'reserva' ? customer : '',
      phone: String(args.telefono ?? '').slice(0, 50),
      email: String(args.correo ?? '').trim().slice(0, 200),
      place: String(args.lugar ?? '').slice(0, 200),
      total,
      advance,
      guarantee: '',
      notes: [String(args.notas ?? '').trim(), ...hours, 'Creada desde Claude'].filter(Boolean).join(' · ').slice(0, 2000),
      createdAt: now,
      updatedAt: now,
    };
    if (args.hora_retiro && TIME.test(String(args.hora_retiro))) (r as Reservation & { pickupTime?: string }).pickupTime = String(args.hora_retiro);
    if (args.hora_devolucion && TIME.test(String(args.hora_devolucion))) (r as Reservation & { returnTime?: string }).returnTime = String(args.hora_devolucion);
    await saveReservation(r);
    await verifySaved(r);
    notify(reservationNotice(null, r));
    if (kind === 'reserva') after(() => syncSheets());
    if (kind === 'bloqueo') return `✅ BLOQUEO HECHO Y VERIFICADO EN EL PANEL [${code(r)}]: ${v.name} del ${from} al ${to}.`;
    const mail = r.email
      ? args.enviar_correo === false
        ? '📧 No se envió correo (el dueño pidió no enviarlo).'
        : await sendGuestEmail(r, args.incluir_formulario === true)
      : '📧 Sin correo del cliente: no se envió correo. Si el dueño lo da después, usa enviar_correo_reserva con el código.';
    const head = r.status === 'pendiente'
      ? `${PENDING_ALERT}\nLa reserva [${code(r)}] se guardó en el panel pero como PENDIENTE porque así se pidió. Para confirmarla usa confirmar_reserva con el código ${code(r)}.`
      : `✅✅ RESERVACIÓN HECHA Y CONFIRMADA ✅✅\nVerificada en el panel: ya aparece en el calendario.`;
    return `${head}\n• Código: ${code(r)}\n• Vehículo: ${v.name}\n• Cliente: ${customer}\n• Retiro: ${from}${r.pickupTime ? ` ${r.pickupTime}` : ''}\n• Devolución: ${to}${r.returnTime ? ` ${r.returnTime}` : ''} (${days} ${days === 1 ? 'día' : 'días'})\n• Total: ${crc(total)}${advance ? ` · Adelanto: ${crc(advance)}` : ''}${r.place ? `\n• Entrega: ${r.place}` : ''}${hits.length ? '\n⚠️ Se creó aunque choca con otra reserva (forzada).' : ''}\n${mail}\nCopia este mensaje al dueño empezando con el titular en grande.`;
  }

  if (name === 'enviar_correo_reserva') {
    const c = String(args.codigo ?? '').trim().replace(/[[\]]/g, '').toLowerCase();
    if (c.length < 6) throw new Error('El código debe tener al menos 6 caracteres.');
    const matches = all.filter((r) => r.id.toLowerCase().startsWith(c));
    if (!matches.length) return `❌ No encontré ninguna reserva con el código ${c}. No se envió nada.`;
    if (matches.length > 1) return `❌ Hay varias reservas con ese código; usa más caracteres. No se envió nada.`;
    const r = matches[0];
    if (r.kind !== 'reserva' || r.status === 'cancelada') return `❌ La reserva [${code(r)}] es un bloqueo o está cancelada; no se envió correo.`;
    const email = String(args.correo ?? '').trim().slice(0, 200);
    const lang = langOf(args.idioma);
    if (email && !EMAIL.test(email)) return `❌ "${email}" no parece un correo válido. No se envió nada.`;
    if (!email && !r.email) return `❌ La reserva [${code(r)}] no tiene correo. Pídele al dueño el correo del cliente.`;
    if ((email && email !== r.email) || (lang && lang !== r.lang)) {
      if (email) r.email = email;
      if (lang) r.lang = lang;
      r.updatedAt = new Date().toISOString();
      await saveReservation(r);
      await verifySaved(r);
    }
    const mail = await sendGuestEmail(r, args.incluir_formulario === true);
    return `[${code(r)}] ${vName(r.vehicle)} · ${r.customer} · ${r.start}→${r.end}\n${mail}`;
  }

  if (name === 'confirmar_reserva') {
    const c = String(args.codigo ?? '').trim().replace(/[[\]]/g, '').toLowerCase();
    if (c.length < 6) throw new Error('El código debe tener al menos 6 caracteres.');
    const matches = all.filter((r) => r.id.toLowerCase().startsWith(c));
    if (!matches.length) return `❌ No encontré ninguna reserva con el código ${c}. No se confirmó nada.`;
    if (matches.length > 1) return `❌ Hay varias reservas con ese código; usa más caracteres. No se confirmó nada.`;
    const r = matches[0];
    if (r.status === 'cancelada') return `❌ La reserva [${code(r)}] está CANCELADA; no se puede confirmar. Si la quieren de nuevo, crea una reserva nueva.`;
    if (r.status === 'confirmada') return `✅ La reserva [${code(r)}] YA ESTABA CONFIRMADA: ${vName(r.vehicle)} · ${r.customer} · ${r.start}→${r.end}.`;
    const prev = { ...r };
    r.status = 'confirmada';
    r.updatedAt = new Date().toISOString();
    r.notes = [r.notes, 'Confirmada desde Claude'].filter(Boolean).join(' · ').slice(0, 2000);
    await saveReservation(r);
    await verifySaved(r);
    notify(reservationNotice(prev, r));
    after(() => syncSheets());
    return `✅✅ RESERVACIÓN CONFIRMADA ✅✅\nVerificada en el panel: [${code(r)}] ${vName(r.vehicle)} · ${r.customer} · ${r.start}→${r.end}.`;
  }

  if (name === 'cancelar_reserva') {
    const c = String(args.codigo ?? '').trim().replace(/[[\]]/g, '').toLowerCase();
    if (c.length < 6) throw new Error('El código debe tener al menos 6 caracteres.');
    const matches = all.filter((r) => r.id.toLowerCase().startsWith(c));
    if (!matches.length) return `No encontré ninguna reserva con el código ${c}.`;
    if (matches.length > 1) return `Hay varias reservas con ese código; usa más caracteres.`;
    const r = matches[0];
    if (r.status === 'cancelada') return `La reserva [${code(r)}] ya estaba cancelada.`;
    const prev = { ...r };
    r.status = 'cancelada';
    r.updatedAt = new Date().toISOString();
    r.notes = [r.notes, 'Cancelada desde Claude'].filter(Boolean).join(' · ');
    await saveReservation(r);
    await verifySaved(r);
    notify(reservationNotice(prev, r));
    after(() => syncSheets());
    return `✅ Reserva [${code(r)}] cancelada: ${vName(r.vehicle)} · ${r.customer || 'bloqueo'} · ${r.start}→${r.end}. Las fechas quedaron libres.`;
  }

  if (name === 'registrar_gasto' || name === 'registrar_ingreso') {
    const type = name === 'registrar_gasto' ? 'gasto' : 'ingreso';
    const amount = Math.round(Number(args.monto));
    if (!(amount > 0)) throw new Error('El monto debe ser un número mayor que cero, en colones.');
    const partner = resolvePartner(args.socio);
    if (type === 'gasto' && !partner) throw new Error(`¿Quién pagó el gasto? Socios: ${PARTNERS.join(', ')}.`);
    const category = resolveCategory(args.categoria, type);
    if (type === 'ingreso' && category === RENTAL_CATEGORY) {
      throw new Error('❌ NO SE REGISTRÓ: las rentas entran solas a la caja con el total de la reserva confirmada, el día del retiro. Si esta renta no está en el panel, hay que crear la reserva; si el monto está mal, se corrige en la reserva. Para otro tipo de ingreso, indica la categoría.');
    }
    const date = args.fecha ? checkDate(args.fecha, 'fecha') : today;
    const closes = await listCloses();
    if (closes.some((c) => c.month === monthOf(date))) throw new Error(`${monthLabel(monthOf(date))} ya está cerrado. Hay que reabrirlo en el panel (Finanzas → Cierres) para agregar movimientos.`);
    const v = args.vehiculo ? resolveVehicle(String(args.vehiculo)) : undefined;
    const now = new Date().toISOString();
    const entry: FinanceEntry = {
      id: crypto.randomUUID(),
      type,
      date,
      amount,
      category,
      description: String(args.descripcion ?? '').trim().slice(0, 300),
      partner,
      method: PAY_METHODS.some((m) => m.id === args.metodo) ? (args.metodo as FinanceEntry['method']) : '',
      vehicle: v?.slug,
      source: 'claude',
      createdAt: now,
      updatedAt: now,
    };
    await saveEntries([entry]);
    notify(entryNotice(entry, 'nuevo'));
    const { entries, settings } = await loadLedger();
    after(() => syncSheets());
    const s = monthSummary(entries, monthOf(date), settings);
    return `✅ ${type === 'gasto' ? 'Gasto' : 'Ingreso'} registrado: ${crc(amount)} · ${entry.category} · ${entry.description}${partner ? ` · ${type === 'gasto' ? 'pagó' : 'socio'} ${partner}` : ''}${v ? ` · ${v.name}` : ''} · ${date}.\n${monthLabel(s.month)}: ingresos ${crc(s.income)}, gastos ${crc(s.expenses)}, ganancia ${crc(s.net)}, saldo de caja ${crc(s.closing)}.`;
  }

  if (name === 'resumen_finanzas' && args.desde_mes) {
    const MONTH = /^\d{4}-\d{2}$/;
    const from = String(args.desde_mes);
    const to = String(args.hasta_mes ?? today.slice(0, 7));
    if (!MONTH.test(from) || !MONTH.test(to) || to < from) throw new Error('desde_mes y hasta_mes deben ser YYYY-MM, en orden.');
    const { entries, settings } = await loadLedger();
    const p = periodSummary(entries, from, to, settings);
    const fmt = (o: Record<string, number>) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${crc(n)}`).join('; ') || 'ninguno';
    return [
      `Corte ${periodLabel(from, to)}:`,
      `Ingresos ${crc(p.income)} · Gastos ${crc(p.expenses)} · Ganancia ${crc(p.net)}${p.income ? ` (margen ${Math.round(p.margin * 100)}%)` : ''} · Promedio por mes ${crc(p.avgNet)} · Saldo final ${crc(p.closing)}`,
      p.best ? `Mejor mes: ${monthLabel(p.best.month)} (${crc(p.best.net)})${p.worst ? ` · Más bajo: ${monthLabel(p.worst.month)} (${crc(p.worst.net)})` : ''}` : '',
      `Rentas: ${p.rentals}, ${crc(p.rentalIncome)} · Otros ingresos: ${crc(p.otherIncome)}`,
      `Gastos por socio: ${fmt(p.expenseByPartner)}`,
      `Gastos por categoría: ${fmt(p.expenseByCategory)}`,
      'Mes por mes:',
      ...p.months.map((m) => `• ${monthLabel(m.month)}: ingresos ${crc(m.income)}, gastos ${crc(m.expenses)}, ganancia ${crc(m.net)}`),
    ].filter(Boolean).join('\n');
  }

  if (name === 'resumen_finanzas') {
    const month = typeof args.mes === 'string' && /^\d{4}-\d{2}$/.test(args.mes) ? args.mes : today.slice(0, 7);
    const { entries, upcoming, unpriced, settings, closes } = await loadLedger();
    const s = monthSummary(entries, month, settings);
    const coming = upcoming.filter((e) => monthOf(e.date) === month);
    const noPrice = unpriced.filter((u) => monthOf(u.start) === month);
    const partner = resolvePartner(args.socio);
    const fmt = (o: Record<string, number>) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${crc(n)}`).join('; ') || 'ninguno';
    const list = s.entries.filter((e) => !partner || e.partner === partner);
    const lines = [
      `${monthLabel(month)}${closes.some((c) => c.month === month) ? ' (CERRADO)' : ' (abierto)'}:`,
      `Saldo inicial ${crc(s.opening)} · Ingresos ${crc(s.income)} · Gastos ${crc(s.expenses)} · Ganancia ${crc(s.net)}${s.income ? ` (margen ${Math.round(s.margin * 100)}%)` : ''} · Saldo final ${crc(s.closing)}`,
      `Rentas (de las reservas): ${s.rentals}, ${crc(s.rentalIncome)} · Otros ingresos: ${crc(s.otherIncome)}`,
      ...(coming.length ? [`Por entregar este mes, todavía sin contar: ${coming.length} rentas, ${crc(coming.reduce((a, e) => a + e.amount, 0))}`] : []),
      ...(noPrice.length ? [`⚠️ Rentas sin monto en colones (no suman): ${noPrice.map((u) => `[${u.id.slice(0, 8)}] ${u.customer}, ${vName(u.vehicle)}, ${u.start}`).join('; ')}`] : []),
      `Gastos por socio: ${fmt(s.expenseByPartner)}`,
      `Gastos por categoría: ${fmt(s.expenseByCategory)}`,
      `Ingresos por categoría: ${fmt(s.incomeByCategory)}`,
    ];
    if (partner) lines.push(`${partner}: gastos ${crc(list.filter((e) => e.type === 'gasto').reduce((a, e) => a + e.amount, 0))} en ${list.length} movimientos.`);
    if (args.listar || partner) {
      lines.push(...list.map((e) => `• [${e.id.slice(0, 8)}] ${e.date} ${e.type === 'gasto' ? '−' : '+'}${crc(e.amount)} · ${e.category} · ${e.description}${e.partner ? ` · ${e.partner}` : ''}`));
    }
    return lines.join('\n');
  }

  if (name === 'eliminar_movimiento') {
    const c = String(args.codigo ?? '').trim().replace(/[[\]]/g, '').toLowerCase();
    if (c.length < 6) throw new Error('El código debe tener al menos 6 caracteres. Usa resumen_finanzas con listar: true para verlo.');
    const { entries, closes } = await loadLedger();
    const matches = entries.filter((e) => e.id.toLowerCase().startsWith(c));
    if (!matches.length) return `No encontré ningún movimiento con el código ${c}.`;
    if (matches.length > 1) return 'Hay varios movimientos con ese código; usa más caracteres.';
    const e = matches[0];
    if (e.reservationId) return `❌ No se borró: [${c}] es una renta que viene de la reserva [${e.reservationId.slice(0, 8)}] (${e.description}). Para quitarla de la caja hay que cancelar la reserva o corregir su total.`;
    if (closes.some((x) => x.month === monthOf(e.date))) throw new Error(`${monthLabel(monthOf(e.date))} está cerrado. Reábrelo en el panel (Caja → Cierres) o usa borrar_finanzas para ese mes.`);
    await deleteEntries([e.id]);
    notify(entryNotice(e, 'borrado'));
    after(() => syncSheets());
    const { entries: left, settings } = await loadLedger();
    const s = monthSummary(left, monthOf(e.date), settings);
    return `✅ Borrado: ${e.type === 'gasto' ? 'gasto' : 'ingreso'} de ${crc(e.amount)} · ${e.category} · ${e.description} · ${e.date}.\n${monthLabel(s.month)}: ingresos ${crc(s.income)}, gastos ${crc(s.expenses)}, saldo de caja ${crc(s.closing)}.`;
  }

  if (name === 'borrar_finanzas') {
    const all = args.alcance === 'todo';
    const month = String(args.mes ?? '');
    if (!all && !/^\d{4}-\d{2}$/.test(month)) throw new Error('Indica el mes como YYYY-MM, o usa alcance "todo".');
    const { stored, closes, settings } = await loadLedger();
    const gone = all ? stored : stored.filter((e) => monthOf(e.date) === month);
    // Later closes depend on this month's balance, so they are reopened too.
    const goneCloses = all ? closes : closes.filter((x) => x.month >= month);
    const inc = gone.filter((e) => e.type === 'ingreso').reduce((a, e) => a + e.amount, 0);
    const exp = gone.filter((e) => e.type === 'gasto').reduce((a, e) => a + e.amount, 0);
    const what = [
      `${gone.length} movimiento${gone.length === 1 ? '' : 's'} (ingresos ${crc(inc)}, gastos ${crc(exp)})`,
      goneCloses.length ? `${goneCloses.length} cierre${goneCloses.length === 1 ? '' : 's'} de mes (${goneCloses.map((x) => monthLabel(x.month)).join(', ')})` : '',
      all && settings.initialBalance ? `el saldo inicial de ${crc(settings.initialBalance)}` : '',
    ].filter(Boolean).join(', ');
    const scope = all ? 'TODAS las finanzas' : `las finanzas de ${monthLabel(month)}`;
    if (args.confirmar !== true) {
      return `Esto borraría ${scope}: ${what}. Las reservas no se tocan y sus rentas siguen contando en la caja. No se puede deshacer.\nPide al usuario que confirme y vuelve a llamar con confirmar: true.`;
    }
    await deleteEntries(gone.map((e) => e.id));
    await deleteCloses(goneCloses.map((x) => x.month));
    if (all) await saveSettings({ ...settings, initialBalance: 0 });
    notify(financeNotice(`Se borraron ${scope}`, what));
    after(() => syncSheets());
    return `✅ Listo, se borraron ${scope}: ${what}.${all ? ' En la caja quedan solo las rentas de las reservas confirmadas.' : ''}${sheetsConfigured() ? ' En Google Sheets se actualizaron las pestañas de movimientos y cierres; los reportes exportados antes quedan como estaban hasta que se vuelvan a exportar.' : ''}`;
  }

  if (name === 'hoy') {
    const week = addDays(today, 7);
    const busy = fleet.filter((v) => all.some((r) => r.vehicle === v.slug && overlaps(r, today, today)));
    const free = fleet.filter((v) => !busy.includes(v));
    const pick = all.filter((r) => r.kind === 'reserva' && active(r) && r.start >= today && r.start <= week).sort((a, b) => a.start.localeCompare(b.start));
    const ret = all.filter((r) => r.kind === 'reserva' && active(r) && r.end >= today && r.end <= week).sort((a, b) => a.end.localeCompare(b.end));
    const upcoming = all.filter((r) => active(r) && r.end >= today);
    return [
      liveStamp(today),
      pendingBlock(upcoming).trim(),
      `Disponibles hoy: ${free.map((v) => v.name).join(', ') || 'ninguno'}`,
      `Ocupados hoy: ${busy.map((v) => v.name).join(', ') || 'ninguno'}`,
      `Entregas próximos 7 días: ${pick.map((r) => `${r.start} ${vName(r.vehicle)} – ${r.customer}`).join('; ') || 'ninguna'}`,
      `Devoluciones próximos 7 días: ${ret.map((r) => `${r.end} ${vName(r.vehicle)} – ${r.customer}`).join('; ') || 'ninguna'}`,
    ].filter(Boolean).join('\n');
  }

  throw new Error(`Herramienta desconocida: ${name}`);
}

/* ----------------------------- JSON-RPC ----------------------------- */
type RpcRequest = { jsonrpc: '2.0'; id?: string | number | null; method: string; params?: Record<string, unknown> };

async function handle(msg: RpcRequest) {
  const ok = (result: unknown) => ({ jsonrpc: '2.0', id: msg.id ?? null, result });
  const err = (code: number, message: string) => ({ jsonrpc: '2.0', id: msg.id ?? null, error: { code, message } });

  if (msg.id === undefined) return null; // notification (e.g. notifications/initialized)

  switch (msg.method) {
    case 'initialize': {
      const asked = String(msg.params?.protocolVersion ?? '');
      return ok({
        protocolVersion: SUPPORTED_VERSIONS.includes(asked) ? asked : SUPPORTED_VERSIONS[0],
        capabilities: { tools: { listChanged: false } },
        serverInfo: SERVER_INFO,
        instructions:
          [
            'Datos en vivo de Sloth Rent a Car (alquiler de autos en Turrialba, Costa Rica). Usa estas herramientas para responder sobre disponibilidad, reservas, entregas e ingresos, para crear, confirmar o cancelar reservas cuando un dueño lo pida, y para las finanzas de los socios (Manuel, Carlos, Diego, MDC Capital).',
            'REGLAS OBLIGATORIAS:',
            '1) Cada vez que el dueño mencione una fecha o pregunte por disponibilidad, llama a consultar_disponibilidad EN ESE MOMENTO, aunque ya lo hayas hecho antes en la conversación. Nunca respondas de memoria ni con resultados anteriores. Empieza la respuesta con "Sí" o "No".',
            '2) Cuando pidan reservar y ya tengas vehículo, fechas y nombre del cliente, llama a crear_reserva de inmediato. No la dejes "pendiente", "anotada" ni "por confirmar", y no esperes otra confirmación.',
            '3) Solo di que la reserva está hecha si crear_reserva respondió "✅✅ RESERVACIÓN HECHA Y CONFIRMADA ✅✅". En ese caso empieza tu respuesta con ese titular en grande (# ✅ RESERVACIÓN HECHA) y el resumen con el código.',
            '4) Si una herramienta responde con ❌ o con error, di en grande que NO quedó hecha y por qué. Nunca inventes una reserva ni un código.',
            '5) Si algo queda PENDIENTE (porque el dueño lo pidió o porque falta un dato), dilo en grande al inicio: "# ⚠️ QUEDÓ PENDIENTE, NO ESTÁ CONFIRMADA", explica qué falta y ofrece confirmarla con confirmar_reserva.',
            '6) Si listar_reservas, hoy o consultar_disponibilidad muestran reservas pendientes, avísalo en grande.',
            '7) Si el dueño da el correo del cliente, pásalo en crear_reserva (campo correo): el correo de reserva se envía solo. Si lo da después de reservar, usa enviar_correo_reserva con el código. Di siempre si el correo se envió o no (copia la línea 📧 o ⚠️ de la herramienta).',
            'Responde en español, corto y claro.',
          ].join('\n'),
      });
    }
    case 'ping':
      return ok({});
    case 'tools/list':
      return ok({ tools: TOOLS });
    case 'tools/call': {
      const name = String(msg.params?.name ?? '');
      const args = (msg.params?.arguments ?? {}) as Record<string, unknown>;
      if (!TOOLS.some((t) => t.name === name)) return err(-32602, `Herramienta desconocida: ${name}`);
      try {
        return ok({ content: [{ type: 'text', text: await callTool(name, args) }] });
      } catch (e) {
        return ok({ content: [{ type: 'text', text: e instanceof Error ? e.message : 'Error' }], isError: true });
      }
    }
    default:
      return err(-32601, `Método no soportado: ${msg.method}`);
  }
}

export async function POST(req: Request) {
  if (!authorized(req)) {
    return Response.json({ jsonrpc: '2.0', id: null, error: { code: -32001, message: 'No autorizado' } }, { status: 401 });
  }
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'JSON inválido' } }, { status: 400 });
  }
  const batch = Array.isArray(body);
  const messages = (batch ? body : [body]) as RpcRequest[];
  const results = (await Promise.all(messages.map(handle))).filter(Boolean);
  if (!results.length) return new Response(null, { status: 202 });
  return Response.json(batch ? results : results[0], { headers: { 'Cache-Control': 'no-store' } });
}

export async function GET() {
  // No server-initiated stream (stateless server).
  return new Response(null, { status: 405, headers: { Allow: 'POST' } });
}

export async function DELETE() {
  return new Response(null, { status: 405, headers: { Allow: 'POST' } });
}
