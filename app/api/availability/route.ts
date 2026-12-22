import { addDays, todayCR } from '@/lib/panel/dates';
import { freeModels, isStaleDraft } from '@/lib/panel/registro';
import { listReservations } from '@/lib/panel/store';

export const dynamic = 'force-dynamic';
const headers = { 'Cache-Control': 'no-store' };

const isDate = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(`${s}T00:00:00Z`));

/**
 * Public, live availability for the website, read from the owners' panel.
 * Only says which models are free: never customers, bookings or unit names.
 */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const from = q.get('from') ?? '';
  const to = q.get('to') ?? '';
  const today = todayCR();
  if (!isDate(from) || !isDate(to) || from < today || to <= from || to > addDays(today, 500)) {
    return Response.json({ error: 'bad_dates' }, { status: 400, headers });
  }
  try {
    const all = (await listReservations()).filter((r) => !isStaleDraft(r));
    return Response.json({ free: freeModels(all, from, to) }, { headers });
  } catch (e) {
    console.error('availability', e);
    return Response.json({ error: 'unavailable' }, { status: 503, headers });
  }
}
