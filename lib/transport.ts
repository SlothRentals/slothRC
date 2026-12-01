export type TransportRouteId =
  | 'airport-turrialba'
  | 'turrialba-airport'
  | 'turrialba-puertoviejo'
  | 'other';

export interface TransportRoute {
  id: TransportRouteId;
  from: string | null;
  to: string | null;
  priceCRC: number | null;
  oneWay?: boolean;
}

export const AIRPORT = 'Aeropuerto';

export const transportRoutes: TransportRoute[] = [
  { id: 'airport-turrialba',   from: AIRPORT,     to: 'Turrialba',    priceCRC: 60000 },
  { id: 'turrialba-airport',   from: 'Turrialba', to: AIRPORT,        priceCRC: 60000 },
  { id: 'turrialba-puertoviejo', from: 'Turrialba', to: 'Puerto Viejo', priceCRC: 100000, oneWay: true },
  { id: 'other',               from: null,        to: null,           priceCRC: null },
];

export const transportRules = {
  pricing: 'por viaje (no por persona)',
  sameRate24h: true,
  maxPassengers: 4,
  maxLuggage: { large: 2, medium: 2 },
  flightDelayFeeUSD: 10,
  minNoticeHours: 7,
  rentalAddonPriceCRC: 60000,
};

export const rentalRequirements: { es: string; en: string; short: string }[] = [
  { es: 'Edad mínima: 25 años', en: 'Minimum age: 25', short: '25+ años' },
  {
    es: 'Licencia de conducir vigente y válida en Costa Rica',
    en: "A current driver's license that's valid in Costa Rica",
    short: 'licencia válida en CR',
  },
  { es: 'Pasaporte o cédula', en: 'Passport or national ID', short: 'pasaporte/cédula' },
  {
    es: 'Tarjeta de crédito para el depósito de garantía',
    en: 'A credit card for the security deposit',
    short: 'tarjeta de crédito',
  },
];

export type RouteDirection = 'fromAirport' | 'toAirport' | 'other';

export function getTransportRoute(id: string): TransportRoute | undefined {
  return transportRoutes.find((r) => r.id === id);
}

export function routeDirection(route: TransportRoute | undefined): RouteDirection {
  if (route?.from === AIRPORT) return 'fromAirport';
  if (route?.to === AIRPORT) return 'toAirport';
  return 'other';
}

export function minTransportPriceCRC(): number {
  return Math.min(...transportRoutes.flatMap((r) => (r.priceCRC ? [r.priceCRC] : [])));
}
