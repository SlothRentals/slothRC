import { fleet as publicFleet, type Vehicle } from '@/lib/fleet';

/**
 * Fleet as the owners' panel sees it. It adds vehicles that only exist in the
 * panel (never on the public site), such as a second unit of the same model.
 */
export type PanelVehicle = Vehicle & { publicName?: string; twinOf?: string };

const vitara = publicFleet.find((v) => v.slug === 'suzuki-vitara-2024')!;

export const fleet: PanelVehicle[] = [
  ...publicFleet,
  // Second Suzuki Vitara 4x4: same data and price, its own calendar.
  { ...vitara, slug: 'suzuki-vitara-tami', name: 'Vitara Tami', publicName: vitara.name, twinOf: vitara.slug },
];

/** Name shown to guests (emails, registration form): never the internal unit name. */
export const guestName = (v: PanelVehicle) => v.publicName ?? v.name;

/** All panel units a public vehicle slug stands for (the model plus its twins). */
export const unitsOf = (slug: string) => fleet.filter((v) => v.slug === slug || v.twinOf === slug).map((v) => v.slug);
