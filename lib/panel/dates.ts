// Date helpers working on 'YYYY-MM-DD' strings (calendar dates, no time zone).
export function toISO(d: Date): string {
  return d.toISOString().slice(0, 10);
}
export function parse(s: string): Date {
  return new Date(`${s}T00:00:00Z`);
}
export function addDays(s: string, n: number): string {
  const d = parse(s);
  d.setUTCDate(d.getUTCDate() + n);
  return toISO(d);
}
export function diffDays(a: string, b: string): number {
  return Math.round((parse(b).getTime() - parse(a).getTime()) / 86_400_000);
}
/** Today in Costa Rica (UTC-6). */
export function todayCR(): string {
  return toISO(new Date(Date.now() - 6 * 3_600_000));
}
export function monthDays(year: number, month: number): string[] {
  const n = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => toISO(new Date(Date.UTC(year, month, i + 1))));
}
/** Rental days billed: nights between pickup and return, minimum 1. */
export function rentalDays(start: string, end: string): number {
  return Math.max(1, diffDays(start, end));
}
/** Number of days of [start, end) that fall within [from, to] (inclusive). */
export function overlapDays(start: string, end: string, from: string, to: string): number {
  const s = start > from ? start : from;
  const lastNight = addDays(end, -1) < start ? start : addDays(end, -1);
  const e = lastNight < to ? lastNight : to;
  return e < s ? 0 : diffDays(s, e) + 1;
}
export const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre'];
export const WEEKDAYS = ['D', 'L', 'K', 'M', 'J', 'V', 'S'];
