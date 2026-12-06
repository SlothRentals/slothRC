import Anthropic from '@anthropic-ai/sdk';
import { isPanelAuthorized } from '@/lib/panel/auth';
import { listReservations } from '@/lib/panel/store';
import { fleet } from '@/lib/fleet';
import { addDays, todayCR } from '@/lib/panel/dates';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const noStore = { 'Cache-Control': 'no-store' };

type ChatTurn = { role: 'user' | 'assistant'; content: string };

const SYSTEM = `Eres el asistente interno de Sloth Rent a Car (alquiler de vehículos en Turrialba, Costa Rica). Hablas solo con los dueños del negocio.
Respondes preguntas sobre disponibilidad, reservas, entregas, devoluciones e ingresos usando ÚNICAMENTE los datos de la flota y las reservas que se te dan en cada mensaje. No inventes reservas ni precios.
Reglas de disponibilidad: un vehículo está ocupado desde el día de retiro hasta el día de devolución, ambos incluidos. Las reservas "cancelada" no ocupan. Los "bloqueo" (taller o uso propio) sí ocupan.
Cuando pregunten si una fecha o rango está disponible, responde primero con un "Sí" o "No" claro, y luego lista qué vehículos están libres y cuáles ocupados (con el cliente y las fechas de la reserva que lo ocupa). Si no dicen el año, asume la próxima vez que llegue esa fecha a partir de hoy.
Responde en el idioma de la pregunta, de forma corta y directa, con listas cuando ayuden. No uses tablas.`;

function dataSnapshot(reservations: Awaited<ReturnType<typeof listReservations>>) {
  const today = todayCR();
  const from = addDays(today, -60);
  const fleetLines = fleet
    .map((v) => `- ${v.slug}: ${v.name} ${v.year}, ${v.passengers} pasajeros, ${v.drive}, ₡${v.pricePerDayCRC}/día`)
    .join('\n');
  const resLines = reservations
    .filter((r) => r.end >= from)
    .sort((a, b) => a.start.localeCompare(b.start))
    .map(
      (r) =>
        `- ${r.vehicle} | ${r.start} → ${r.end} | ${r.kind}${r.kind === 'reserva' ? ` | ${r.status} | cliente: ${r.customer || '—'} | entrega: ${r.place || '—'} | total ₡${r.total || 0} | adelanto ₡${r.advance || 0}` : ''}${r.notes ? ` | notas: ${r.notes.replace(/\n/g, ' ')}` : ''}`,
    )
    .join('\n');
  return `Hoy es ${today} (hora de Costa Rica).\n\nFLOTA:\n${fleetLines}\n\nRESERVAS (desde ${from}):\n${resLines || '(ninguna)'}`;
}

export async function POST(req: Request) {
  if (!isPanelAuthorized(req.headers.get('authorization'))) {
    return Response.json({ error: 'No autorizado' }, { status: 401, headers: noStore });
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    return Response.json({ error: 'Falta configurar ANTHROPIC_API_KEY en Vercel.' }, { status: 500, headers: noStore });
  }
  const body = (await req.json().catch(() => null)) as { messages?: ChatTurn[] } | null;
  const turns = (body?.messages ?? [])
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim())
    .slice(-20)
    .map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }));
  if (!turns.length || turns[turns.length - 1].role !== 'user') {
    return Response.json({ error: 'Mensaje vacío' }, { status: 400, headers: noStore });
  }

  try {
    const reservations = await listReservations();
    // Fresh data goes as a mid-conversation system message right after the
    // latest question, so the stable system prompt stays cacheable.
    const messages: Anthropic.Beta.BetaMessageParam[] = [
      ...turns,
      { role: 'system', content: dataSnapshot(reservations) },
    ];
    const client = new Anthropic();
    const response = await client.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 4000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low' },
      system: SYSTEM,
      messages,
    });
    if (response.stop_reason === 'refusal') {
      return Response.json({ reply: 'No puedo responder esa pregunta.' }, { headers: noStore });
    }
    const reply = response.content
      .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === 'text')
      .map((b) => b.text)
      .join('\n')
      .trim();
    return Response.json({ reply: reply || 'No tengo una respuesta.' }, { headers: noStore });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) {
      return Response.json({ error: 'La clave de Anthropic no es válida.' }, { status: 500, headers: noStore });
    }
    if (e instanceof Anthropic.RateLimitError) {
      return Response.json({ error: 'Demasiadas consultas, intente en un minuto.' }, { status: 429, headers: noStore });
    }
    if (e instanceof Anthropic.APIError) {
      return Response.json({ error: `Error de la IA (${e.status})` }, { status: 502, headers: noStore });
    }
    return Response.json({ error: e instanceof Error ? e.message : 'Error' }, { status: 500, headers: noStore });
  }
}
