import { randomBytes } from 'crypto';
import { siteUrl } from './email';
import { addDays, todayCR } from './dates';
import { deleteDocs, uploadsAvailable } from './files';
import { fleet, guestName, unitsOf } from '@/lib/panel/fleet';
import { deleteReservation, saveReservation } from './store';
import type { Reservation } from './types';

export const newFormToken = () => randomBytes(24).toString('base64url');
export const formUrl = (token: string) => `${siteUrl()}/registro/${token}`;

export const WEB_DRAFT_DAYS = 3;

// Guest documents are deleted 30 days after the vehicle is returned.
export const KEEP_DOCS_DAYS = 30;

/** Web request the guest never finished: it no longer holds the vehicle. */
export const isStaleDraft = (r: Reservation) =>
  r.source === 'web' && !r.checkin && r.status === 'pendiente' &&
  r.createdAt < new Date(Date.now() - WEB_DRAFT_DAYS * 86_400_000).toISOString();

export async function cleanupOldDocs(all: Reservation[]): Promise<Reservation[]> {
  const cutoff = addDays(todayCR(), -KEEP_DOCS_DAYS);
  // Web requests the guest never finished: removed after WEB_DRAFT_DAYS.
  const kept: Reservation[] = [];
  for (const r of all) {
    if (isStaleDraft(r)) {
      try {
        await deleteDocs(Object.values(r.guestFiles ?? {}).filter(Boolean) as string[]);
        await deleteReservation(r.id);
        continue;
      } catch {
        // try again next time
      }
    }
    kept.push(r);
  }
  for (const r of kept) {
    const files = Object.values(r.guestFiles ?? {}).filter(Boolean) as string[];
    if (!files.length || r.end >= cutoff) continue;
    try {
      await deleteDocs(files);
      r.guestFiles = {};
      await saveReservation(r);
    } catch {
      // try again next time
    }
  }
  return kept;
}

/** What the guest form needs to show (no internal data). */
export function publicSummary(r: Reservation) {
  const v = fleet.find((f) => f.slug === r.vehicle);
  return {
    customer: r.customer,
    email: r.email,
    phone: r.phone,
    lang: r.lang === 'en' ? 'en' : 'es',
    vehicle: v ? { name: guestName(v), year: v.year, image: v.image, passengers: v.passengers } : { name: r.vehicle, year: 0, image: '', passengers: 0 },
    start: r.start,
    end: r.end,
    pickupTime: r.pickupTime || '',
    returnTime: r.returnTime || '',
    place: r.place,
    status: r.status,
    submitted: Boolean(r.checkin),
    checkin: r.checkin ?? null,
    files: { doc: Boolean(r.guestFiles?.doc), license: Boolean(r.guestFiles?.license), receipt: Boolean(r.guestFiles?.receipt) },
    uploads: uploadsAvailable(),
  };
}


// Sample form for showing the design: /registro/muestra. Nothing is saved or emailed.
export const DEMO_TOKEN = 'muestra';
export function demoSummary(vehicleSlug?: string | null) {
  const v = fleet.find((f) => f.slug === vehicleSlug) ?? fleet.find((f) => f.slug === 'suzuki-vitara-2024') ?? fleet[0];
  const start = addDays(todayCR(), 14);
  const now = new Date().toISOString();
  const r: Reservation = {
    id: 'muestra', vehicle: v.slug, kind: 'reserva', status: 'confirmada', start, end: addDays(start, 4),
    pickupTime: '09:00', returnTime: '15:00', customer: '', phone: '', email: '',
    place: 'Turrialba, Plaza Nuri', total: 0, advance: 0, guarantee: '', notes: '', createdAt: now, updatedAt: now,
  };
  return { ...publicSummary(r), uploads: true };
}

// General link (/registro): the guest picks the vehicle and dates.
export const GENERAL_TOKEN = 'nuevo';
const active = (r: Reservation) => r.status !== 'cancelada';
export const clashes = (all: Reservation[], vehicle: string, start: string, end: string) =>
  all.some((r) => active(r) && r.vehicle === vehicle && r.start <= end && start <= r.end);

/** Public models with at least one free unit for the whole range (pickup and return days included). */
export const freeModels = (all: Reservation[], start: string, end: string) =>
  fleet.filter((v) => !v.twinOf && unitsOf(v.slug).some((u) => !clashes(all, u, start, end))).map((v) => v.slug);

export function generalSummary(all: Reservation[] | null, start?: string | null, end?: string | null) {
  const okDates = Boolean(start && end && /^\d{4}-\d{2}-\d{2}$/.test(start) && /^\d{4}-\d{2}-\d{2}$/.test(end) && start < end);
  const free = okDates && all ? freeModels(all, start!, end!) : null;
  return {
    general: true,
    lang: 'es' as const,
    uploads: uploadsAvailable(),
    today: todayCR(),
    fleet: fleet.filter((v) => !v.twinOf).map((v) => ({
      slug: v.slug,
      name: v.name,
      year: v.year,
      image: v.image,
      passengers: v.passengers,
      available: !free || free.includes(v.slug),
    })),
  };
}
