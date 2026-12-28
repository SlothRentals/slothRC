export type ReservationKind = 'reserva' | 'bloqueo';
export type ReservationStatus = 'pendiente' | 'confirmada' | 'cancelada';

export interface Reservation {
  id: string;
  vehicle: string; // fleet slug
  kind: ReservationKind; // bloqueo = taller / uso propio / no disponible
  status: ReservationStatus;
  start: string; // YYYY-MM-DD (pickup)
  end: string; // YYYY-MM-DD (return)
  pickupTime?: string; // HH:MM
  returnTime?: string; // HH:MM
  lang?: 'es' | 'en'; // guest email language
  customer: string;
  phone: string;
  email: string;
  place: string;
  total: number; // CRC
  advance: number; // CRC
  guarantee: '' | 'tarjeta' | 'efectivo';
  notes: string;
  createdAt: string;
  updatedAt: string;
  // Guest registration form (server-owned fields)
  formToken?: string;
  formSentAt?: string;
  checkin?: GuestCheckin;
  guestFiles?: GuestFiles;
  source?: 'web'; // created by the guest from the general form link
}

export interface GuestCheckin {
  fullName: string;
  docType: 'cedula' | 'pasaporte' | 'dimex';
  docNumber: string;
  nationality: string;
  birthDate: string; // YYYY-MM-DD
  phone: string;
  email: string;
  address: string; // hotel / dirección en Costa Rica
  licenseNumber: string;
  licenseCountry: string;
  licenseExpiry: string; // YYYY-MM-DD
  flight: string;
  comments: string;
  signature: string; // typed full name
  acceptedAt: string; // ISO
  submittedAt: string; // ISO
  lang: 'es' | 'en';
}

export type GuestFiles = { doc?: string; license?: string; receipt?: string }; // private blob pathnames

/** A notice for the owners: shown under the bell and pushed to their devices. */
export interface Notice {
  id: string;
  at: string; // ISO
  kind: 'formulario' | 'gasto' | 'ingreso' | 'reserva' | 'caja';
  title: string;
  body: string;
  url: string; // where the panel opens when tapped
}
