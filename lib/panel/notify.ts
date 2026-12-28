import { createHmac, randomUUID } from 'crypto';
import { after } from 'next/server';
import { generateVAPIDKeys, sendNotification } from 'web-push';
import { siteUrl } from './email';
import { fleet } from './fleet';
import { crcPlain, monthOf, type FinanceEntry } from './finance';
import { addNotice, deleteDevice, listDevices, pushKeys, type Device } from './notifyStore';
import type { Notice, Reservation } from './types';

// Notices for the owners: each one is kept in the panel (bell) and pushed to
// every phone or computer that turned notifications on.

export type NewNotice = Omit<Notice, 'id' | 'at'>;

/** Changes with PANEL_PASSWORD, so a new password also silences the devices that used the old one. */
export const accessFingerprint = () => createHmac('sha256', process.env.PANEL_PASSWORD ?? '').update('sloth-panel-push').digest('hex').slice(0, 24);

const keys = () => pushKeys(() => generateVAPIDKeys());
export const publicPushKey = async () => (await keys()).publicKey;

/** Sends to the given devices and forgets the ones that no longer exist. Returns how many received it. */
export async function push(devices: Device[], notice: Notice): Promise<number> {
  if (!devices.length) return 0;
  const { publicKey, privateKey } = await keys();
  const sent = await Promise.all(
    devices.map(async (d) => {
      try {
        await sendNotification({ endpoint: d.endpoint, keys: d.keys }, JSON.stringify(notice), {
          vapidDetails: { subject: siteUrl(), publicKey, privateKey },
          TTL: 24 * 3600,
          urgency: 'high',
          timeout: 10_000,
        });
        return true;
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode;
        if (status === 404 || status === 410) await deleteDevice(d.endpoint).catch(() => {});
        else console.error('No se pudo enviar un aviso', status ?? (e instanceof Error ? e.message : e));
        return false;
      }
    }),
  );
  return sent.filter(Boolean).length;
}

export const makeNotice = (n: NewNotice): Notice => ({ ...n, id: randomUUID(), at: new Date().toISOString() });

async function deliver(n: NewNotice) {
  const notice = makeNotice(n);
  // The history and the push don't depend on each other.
  const results = await Promise.allSettled([
    addNotice(notice),
    listDevices().then((all) => push(all.filter((d) => d.access === accessFingerprint()), notice)),
  ]);
  for (const r of results) if (r.status === 'rejected') console.error('Aviso no entregado', r.reason);
}

/** Runs after the response, so it never delays or breaks what the person was doing. */
export function notify(n: NewNotice | null) {
  if (n) after(() => deliver(n));
}

/* ------------------------------- wording ------------------------------- */
const vehicleName = (slug?: string) => fleet.find((v) => v.slug === slug)?.name ?? slug ?? '';
const day = (iso: string) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('es-CR', { day: 'numeric', month: 'short', timeZone: 'UTC' });
const range = (r: Reservation) => `${day(r.start)} al ${day(r.end)}`;
const join = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' · ');
const reservationUrl = (r: Reservation) => `/panel?reserva=${encodeURIComponent(r.id)}`;

export const formStartedNotice = (r: Reservation): NewNotice => ({
  kind: 'formulario',
  title: 'Solicitud nueva desde la página',
  body: join(vehicleName(r.vehicle), range(r), 'el cliente está llenando sus datos'),
  url: reservationUrl(r),
});

export const formNotice = (r: Reservation, first: boolean): NewNotice => ({
  kind: 'formulario',
  title: first ? 'Formulario recibido' : 'Formulario corregido por el cliente',
  body: join(r.checkin?.fullName || r.customer, vehicleName(r.vehicle), range(r)),
  url: reservationUrl(r),
});

export function entryNotice(e: FinanceEntry, what: 'nuevo' | 'cambiado' | 'borrado'): NewNotice {
  const type = e.type === 'gasto' ? 'Gasto' : 'Ingreso';
  return {
    kind: e.type,
    title: `${type} ${what}: ${crcPlain(e.amount)}`,
    body: join(
      e.description || e.category,
      Boolean(e.description) && e.category,
      Boolean(e.partner) && `${e.type === 'gasto' ? 'pagó' : 'socio'} ${e.partner}`,
      Boolean(e.vehicle) && vehicleName(e.vehicle),
      day(e.date),
    ),
    url: `/panel?tab=finanzas&mes=${monthOf(e.date)}`,
  };
}

export const financeNotice = (title: string, body: string): NewNotice => ({ kind: 'caja', title, body, url: '/panel?tab=finanzas' });

/** Compares a reservation before and after; null when nothing important changed. */
export function reservationNotice(prev: Reservation | null, r: Reservation | null): NewNotice | null {
  const x = r ?? prev;
  if (!x) return null;
  const block = x.kind === 'bloqueo';
  const noun = block ? 'Bloqueo' : 'Reserva';
  const f = block ? 'o' : 'a';
  const title = !r
    ? `${noun} borrad${f}`
    : !prev
      ? block ? 'Bloqueo nuevo' : `Reserva nueva${r.status === 'pendiente' ? ' (pendiente)' : ''}`
      : prev.status !== r.status
        ? r.status === 'pendiente' ? `${noun} pasó a pendiente` : `${noun} ${r.status === 'cancelada' ? `cancelad${f}` : `confirmad${f}`}`
        : prev.vehicle !== r.vehicle || prev.start !== r.start || prev.end !== r.end
          ? `${noun} con carro o fechas nuevas`
          : prev.total !== r.total || prev.advance !== r.advance
            ? 'Reserva con montos nuevos'
            : '';
  if (!title) return null;
  return {
    kind: 'reserva',
    title,
    body: join(block ? x.notes.slice(0, 80) : x.customer || 'Sin nombre', vehicleName(x.vehicle), range(x), !block && x.total > 0 && crcPlain(x.total)),
    url: r ? reservationUrl(r) : '/panel',
  };
}
