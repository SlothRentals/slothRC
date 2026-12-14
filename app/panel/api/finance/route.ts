import { isRequestAuthorized } from '@/lib/panel/auth';
import { listReservations } from '@/lib/panel/store';
import { fleet } from '@/lib/panel/fleet';
import { todayCR } from '@/lib/panel/dates';
import {
  PARTNERS,
  PAY_METHODS,
  buildClose,
  monthLabel,
  monthOf,
  monthSummary,
  type FinanceEntry,
  type MonthClose,
} from '@/lib/panel/finance';
import { deleteClose, deleteEntry, getEntry, getSettings, listCloses, listEntries, saveClose, saveEntries, saveSettings } from '@/lib/panel/financeStore';
import { closesTab, ledgerTab, periodTab, pushTabs, reportTab, sheetsConfigured, typeTab, type SheetTab } from '@/lib/panel/sheets';

export const dynamic = 'force-dynamic';
// Writing a full report with charts in Google Sheets can take a while.
export const maxDuration = 60;

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH = /^\d{4}-\d{2}$/;
const noStore = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' };
const json = (data: unknown, status = 200) => Response.json(data, { status, headers: noStore });
const bad = (error: string, status = 400) => json({ error }, status);

/** Saves the whole ledger (and closes) to Google Sheets; never blocks the panel. */
async function syncSheets(extra: SheetTab[] = []): Promise<string> {
  if (!sheetsConfigured()) return 'off';
  try {
    const [entries, closes, settings] = await Promise.all([listEntries(), listCloses(), getSettings()]);
    await pushTabs([ledgerTab(entries, settings), closesTab(closes), ...extra]);
    return 'ok';
  } catch (e) {
    return e instanceof Error ? e.message : 'Error con Google Sheets';
  }
}

function isClosed(closes: MonthClose[], date: string) {
  return closes.some((c) => c.month === monthOf(date));
}

export async function GET(req: Request) {
  if (!(await isRequestAuthorized(req))) return bad('No autorizado', 401);
  try {
    const [entries, closes, settings] = await Promise.all([listEntries(), listCloses(), getSettings()]);
    return json({ entries, closes, settings, sheets: sheetsConfigured() });
  } catch (e) {
    return bad(e instanceof Error ? e.message : 'Error', 500);
  }
}

export async function POST(req: Request) {
  if (!(await isRequestAuthorized(req))) return bad('No autorizado', 401);
  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return bad('JSON inválido');
  }
  try {
    const closes = await listCloses();
    const action = String(body.action ?? '');

    if (action === 'save') {
      const e = body.entry as Partial<FinanceEntry> | undefined;
      if (!e) return bad('Falta el movimiento');
      const type = e.type === 'ingreso' ? 'ingreso' : 'gasto';
      const date = String(e.date ?? '');
      const amount = Math.round(Number(e.amount));
      if (!DATE.test(date)) return bad('Fecha inválida');
      if (!(amount > 0)) return bad('El monto debe ser mayor que cero');
      const prev = e.id ? await getEntry(e.id) : null;
      if (isClosed(closes, date) || (prev && isClosed(closes, prev.date))) {
        return bad(`${monthLabel(monthOf(prev && isClosed(closes, prev.date) ? prev.date : date))} ya está cerrado. Reábrelo para cambiar sus movimientos.`);
      }
      const now = new Date().toISOString();
      const entry: FinanceEntry = {
        id: prev?.id ?? crypto.randomUUID(),
        type,
        date,
        amount,
        category: String(e.category ?? 'Otros').slice(0, 80) || 'Otros',
        description: String(e.description ?? '').slice(0, 300),
        partner: (PARTNERS as readonly string[]).includes(String(e.partner)) ? (e.partner as FinanceEntry['partner']) : '',
        method: PAY_METHODS.some((m) => m.id === e.method) ? (e.method as FinanceEntry['method']) : '',
        vehicle: fleet.some((v) => v.slug === e.vehicle) ? e.vehicle : undefined,
        reservationId: prev?.reservationId,
        source: prev?.source ?? 'panel',
        createdBy: prev?.createdBy,
        createdAt: prev?.createdAt ?? now,
        updatedAt: now,
      };
      await saveEntries([entry]);
      return json({ entry, sheets: await syncSheets() });
    }

    if (action === 'delete') {
      const prev = await getEntry(String(body.id ?? ''));
      if (!prev) return bad('No existe ese movimiento', 404);
      if (isClosed(closes, prev.date)) return bad(`${monthLabel(monthOf(prev.date))} ya está cerrado. Reábrelo para borrar movimientos.`);
      await deleteEntry(prev.id);
      return json({ ok: true, sheets: await syncSheets() });
    }

    if (action === 'import') {
      // Adds the income of the month's rentals (confirmed, by pickup date) once each.
      const month = String(body.month ?? '');
      if (!MONTH.test(month)) return bad('Mes inválido');
      if (isClosed(closes, `${month}-01`)) return bad(`${monthLabel(month)} ya está cerrado.`);
      const [entries, reservations] = await Promise.all([listEntries(), listReservations()]);
      const done = new Set(entries.map((e) => e.reservationId).filter(Boolean));
      const now = new Date().toISOString();
      const fresh: FinanceEntry[] = reservations
        .filter((r) => r.kind === 'reserva' && r.status === 'confirmada' && r.total > 0 && monthOf(r.start) === month && !done.has(r.id))
        .map((r) => ({
          id: crypto.randomUUID(),
          type: 'ingreso',
          date: r.start,
          amount: Math.round(r.total),
          category: 'Alquiler',
          description: `${r.customer || 'Cliente'} · ${fleet.find((v) => v.slug === r.vehicle)?.name ?? r.vehicle} · ${r.start} → ${r.end}`,
          partner: '',
          method: '',
          vehicle: r.vehicle,
          reservationId: r.id,
          source: 'reservas',
          createdAt: now,
          updatedAt: now,
        }));
      await saveEntries(fresh);
      return json({ added: fresh.length, sheets: fresh.length ? await syncSheets() : 'skip' });
    }

    if (action === 'close') {
      const month = String(body.month ?? '');
      if (!MONTH.test(month)) return bad('Mes inválido');
      if (month > todayCR().slice(0, 7)) return bad('No se puede cerrar un mes que todavía no empieza.');
      if (closes.some((c) => c.month === month)) return bad(`${monthLabel(month)} ya estaba cerrado.`);
      const [entries, settings] = await Promise.all([listEntries(), getSettings()]);
      const close = buildClose(monthSummary(entries, month, settings), undefined, String(body.note ?? '').slice(0, 300) || undefined);
      await saveClose(close);
      return json({ close, sheets: await syncSheets([reportTab(entries, month, settings)]) });
    }

    if (action === 'reopen') {
      const month = String(body.month ?? '');
      if (!closes.some((c) => c.month === month)) return bad('Ese mes no está cerrado.');
      // Later closes would carry a stale balance, so they reopen too.
      for (const c of closes.filter((c) => c.month >= month)) await deleteClose(c.month);
      return json({ ok: true, sheets: await syncSheets() });
    }

    if (action === 'settings') {
      const initialBalance = Math.round(Number(body.initialBalance) || 0);
      if (closes.length) return bad('Hay meses cerrados; reabre el primero para cambiar el saldo inicial.');
      await saveSettings({ initialBalance });
      return json({ settings: { initialBalance }, sheets: await syncSheets() });
    }

    if (action === 'sheets') {
      const month = String(body.month ?? '');
      const what = String(body.what ?? 'reporte');
      const from = String(body.from ?? '');
      const to = String(body.to ?? '');
      if (what === 'periodo' ? !MONTH.test(from) || !MONTH.test(to) || to < from : !MONTH.test(month)) return bad('Mes o periodo inválido');
      const [entries, settings] = await Promise.all([listEntries(), getSettings()]);
      const tabs: SheetTab[] =
        what === 'periodo'
          ? [periodTab(entries, from, to, settings)]
          : what === 'gastos'
          ? [typeTab(entries, month, 'gasto')]
          : what === 'ingresos'
            ? [typeTab(entries, month, 'ingreso')]
            : [reportTab(entries, month, settings), typeTab(entries, month, 'ingreso'), typeTab(entries, month, 'gasto')];
      const { url, excel } = await pushTabs([ledgerTab(entries, settings), closesTab(closes), ...tabs]);
      return json({ ok: true, url, excel, tabs: tabs.map((t) => t.name) });
    }

    return bad('Acción desconocida');
  } catch (e) {
    return bad(e instanceof Error ? e.message : 'Error', 500);
  }
}
