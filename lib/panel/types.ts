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
}
