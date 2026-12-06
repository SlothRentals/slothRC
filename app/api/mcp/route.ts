// Remote MCP server so the owners can ask the Claude app (web or phone) about
// availability and reservations. Add it in Claude: Customize > Connectors >
// Add custom connector, URL https://<site>/api/mcp, sign-in "API key" sent in
// the Authorization header as "Bearer <MCP_SECRET>".
// Stateless Streamable HTTP: every request is a JSON-RPC POST answered with JSON.
// Read-only: no tool changes data.
import { timingSafeEqual } from 'crypto';
import { listReservations } from '@/lib/panel/store';
import type { Reservation } from '@/lib/panel/types';
import { fleet } from '@/lib/fleet';
import { addDays, overlapDays, rentalDays, todayCR } from '@/lib/panel/dates';

export const dynamic = 'force-dynamic';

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

function resolveVehicle(q?: string) {
  if (!q) return undefined;
  const t = q.toLowerCase();
  return fleet.find((v) => v.slug === t || v.name.toLowerCase().includes(t) || t.includes(v.name.toLowerCase().split(' ').pop()!));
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
      'Dice qué vehículos de Sloth Rent a Car están libres u ocupados en una fecha o rango de fechas (retiro y devolución incluidos). Úsalo cuando pregunten "¿está disponible...?". Fechas en formato YYYY-MM-DD; si no dicen el año, usa la próxima vez que llegue esa fecha.',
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
    description: 'Lista las reservas y bloqueos que tocan un rango de fechas, con cliente, vehículo, fechas, lugar de entrega, total, adelanto y estado.',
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
      cars = [v];
    }
    if (typeof args.pasajeros_minimo === 'number') cars = cars.filter((v) => v.passengers >= Number(args.pasajeros_minimo));
    const lines = cars.map((v) => {
      const hits = all.filter((r) => r.vehicle === v.slug && overlaps(r, from, to));
      return hits.length
        ? `❌ ${v.name} (${v.passengers} pas.): OCUPADO — ${hits.map((r) => `${who(r)} ${r.start}→${r.end}`).join('; ')}`
        : `✅ ${v.name} (${v.passengers} pas., ${crc(v.pricePerDayCRC)}/día): DISPONIBLE`;
    });
    const free = lines.filter((l) => l.startsWith('✅')).length;
    return `Hoy es ${today}. Disponibilidad del ${from} al ${to} (retiro y devolución incluidos):\n${free} de ${cars.length} libres.\n${lines.join('\n')}`;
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
    if (!rows.length) return `No hay reservas entre ${from} y ${to}.`;
    return `Reservas entre ${from} y ${to} (${rows.length}):\n` + rows
      .map((r) =>
        r.kind === 'bloqueo'
          ? `• ${r.start}→${r.end} · ${vName(r.vehicle)} · BLOQUEO${r.notes ? ` (${r.notes})` : ''}`
          : `• ${r.start}→${r.end} (${rentalDays(r.start, r.end)} d) · ${vName(r.vehicle)} · ${r.customer || 'sin nombre'}${r.phone ? ` ${r.phone}` : ''} · ${r.status}${r.place ? ` · entrega: ${r.place}` : ''}${r.total ? ` · total ${crc(r.total)}, adelanto ${crc(r.advance || 0)}` : ''}${r.notes ? ` · notas: ${r.notes}` : ''}`,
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

  if (name === 'hoy') {
    const week = addDays(today, 7);
    const busy = fleet.filter((v) => all.some((r) => r.vehicle === v.slug && overlaps(r, today, today)));
    const free = fleet.filter((v) => !busy.includes(v));
    const pick = all.filter((r) => r.kind === 'reserva' && active(r) && r.start >= today && r.start <= week).sort((a, b) => a.start.localeCompare(b.start));
    const ret = all.filter((r) => r.kind === 'reserva' && active(r) && r.end >= today && r.end <= week).sort((a, b) => a.end.localeCompare(b.end));
    return [
      `Hoy es ${today} (Costa Rica).`,
      `Disponibles hoy: ${free.map((v) => v.name).join(', ') || 'ninguno'}`,
      `Ocupados hoy: ${busy.map((v) => v.name).join(', ') || 'ninguno'}`,
      `Entregas próximos 7 días: ${pick.map((r) => `${r.start} ${vName(r.vehicle)} – ${r.customer}`).join('; ') || 'ninguna'}`,
      `Devoluciones próximos 7 días: ${ret.map((r) => `${r.end} ${vName(r.vehicle)} – ${r.customer}`).join('; ') || 'ninguna'}`,
    ].join('\n');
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
          'Datos en vivo de Sloth Rent a Car (alquiler de autos en Turrialba, Costa Rica). Usa estas herramientas para responder sobre disponibilidad, reservas, entregas e ingresos. Responde en español, corto y claro, empezando con "Sí" o "No" cuando pregunten por disponibilidad.',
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
