export const WHATSAPP_NUMBER = '50671896080';

export const USD_CRC_FALLBACK_RATE = 500;

export const SANTAFE_AVAILABLE = true;

export function getExchangeRate(): number {
  return USD_CRC_FALLBACK_RATE;
}

export function crcToUsd(crc: number, rate?: number): number {
  return crc / (rate ?? getExchangeRate());
}

export function usdToCrc(usd: number, rate?: number): number {
  return usd * (rate ?? getExchangeRate());
}

export function formatCRC(amount: number): string {
  return `₡${Math.round(amount).toLocaleString('es-CR')}`;
}

export function formatUSD(amount: number, decimals = 0): string {
  return `$${amount.toFixed(decimals)}`;
}

export function pricePerDayUSD(pricePerDayCRC: number, rate?: number): number {
  return crcToUsd(pricePerDayCRC, rate);
}

export function formatPricePerDay(pricePerDayCRC: number): string {
  return formatUSD(pricePerDayUSD(pricePerDayCRC));
}

export function isSantaFeAvailable(): boolean {
  return SANTAFE_AVAILABLE;
}

export function getWhatsAppNumber(): string {
  return WHATSAPP_NUMBER;
}

export function buildWhatsAppUrl(message: string): string {
  const number = getWhatsAppNumber();
  return `https://wa.me/${number}?text=${encodeURIComponent(message)}`;
}

export function cn(...classes: (string | undefined | null | false)[]): string {
  return classes.filter(Boolean).join(' ');
}

export function omitKeys<T extends Record<string, unknown>>(obj: T, ...keys: string[]): T {
  const copy: Record<string, unknown> = { ...obj };
  for (const k of keys) delete copy[k];
  return copy as T;
}
