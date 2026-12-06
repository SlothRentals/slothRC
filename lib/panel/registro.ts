import { randomBytes } from 'crypto';
import { siteUrl } from './email';
import { addDays, todayCR } from './dates';
import { deleteDocs, uploadsAvailable } from './files';
import { fleet } from '@/lib/fleet';
import { saveReservation } from './store';
import type { Reservation } from './types';

export const newFormToken = () => randomBytes(24).toString('base64url');
export const formUrl = (token: string) => `${siteUrl()}/registro/${token}`;

// Guest documents are deleted 30 days after the vehicle is returned.
export const KEEP_DOCS_DAYS = 30;

export async function cleanupOldDocs(all: Reservation[]): Promise<void> {
  const cutoff = addDays(todayCR(), -KEEP_DOCS_DAYS);
  for (const r of all) {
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
}

/** What the guest form needs to show (no internal data). */
export function publicSummary(r: Reservation) {
  const v = fleet.find((f) => f.slug === r.vehicle);
  return {
    customer: r.customer,
    email: r.email,
    phone: r.phone,
    lang: r.lang === 'en' ? 'en' : 'es',
    vehicle: v ? { name: v.name, year: v.year, image: v.image, passengers: v.passengers } : { name: r.vehicle, year: 0, image: '', passengers: 0 },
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
    pickupTime: '09:00', returnTime: '15:00', customer: 'Laura Méndez', phone: '', email: '',
    place: 'Turrialba, Plaza Nuri', total: 0, advance: 0, guarantee: '', notes: '', createdAt: now, updatedAt: now,
  };
  return { ...publicSummary(r), uploads: true };
}
