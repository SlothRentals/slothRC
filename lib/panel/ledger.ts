import { listReservations } from './store';
import { getSettings, listCloses, listEntries } from './financeStore';
import { todayCR } from './dates';
import { buildLedger } from './finance';
import { closesTab, ledgerTab, pushTabs, sheetsConfigured, type SheetTab } from './sheets';

/** Everything the finances need, with the rental income already in the ledger. */
export async function loadLedger() {
  const [stored, reservations, closes, settings] = await Promise.all([listEntries(), listReservations(), listCloses(), getSettings()]);
  return { ...buildLedger(stored, reservations, closes, todayCR()), stored, closes, settings };
}

/** Saves the whole ledger (and closes) to Google Sheets; never throws, so it can't block a save. */
export async function syncSheets(extra: SheetTab[] = []): Promise<string> {
  if (!sheetsConfigured()) return 'off';
  try {
    const { entries, closes, settings } = await loadLedger();
    await pushTabs([ledgerTab(entries, settings), closesTab(closes), ...extra]);
    return 'ok';
  } catch (e) {
    return e instanceof Error ? e.message : 'Error con Google Sheets';
  }
}
