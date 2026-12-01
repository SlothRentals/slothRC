export const CR_TIME_ZONE = 'America/Costa_Rica';

const MONTHS_ES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

function crParts(epoch: number) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: CR_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(new Date(epoch));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
  return { y: get('year'), m: get('month'), d: get('day'), h: get('hour'), min: get('minute') };
}

export function crLocalToEpoch(value: string): number {
  const [date, time = '00:00'] = value.split('T');
  const [y, m, d] = date.split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  const asUtc = Date.UTC(y, m - 1, d, h, min);
  const p = crParts(asUtc);
  const crAsUtc = Date.UTC(+p.y, +p.m - 1, +p.d, +p.h, +p.min);
  return asUtc - (crAsUtc - asUtc);
}

export function epochToCrLocal(epoch: number): string {
  const p = crParts(epoch);
  return `${p.y}-${p.m}-${p.d}T${p.h}:${p.min}`;
}

export function crLocalNowPlusHours(hours: number): string {
  return epochToCrLocal(Date.now() + hours * 3_600_000);
}

export function meetsMinNotice(value: string, hours: number): boolean {
  if (!value) return false;
  return crLocalToEpoch(value) >= Date.now() + hours * 3_600_000;
}

export function formatCrLocalEs(value: string): { date: string; time: string } {
  if (!value) return { date: '—', time: '—' };
  const [date, time = ''] = value.split('T');
  const [y, m, d] = date.split('-');
  return {
    date: `${parseInt(d)} ${MONTHS_ES[parseInt(m) - 1]} ${y}`,
    time: formatTimeEs(time),
  };
}

export function formatTimeEs(time: string): string {
  if (!time) return '—';
  const [hStr, min] = time.split(':');
  const h = parseInt(hStr);
  const suffix = h < 12 ? 'a. m.' : 'p. m.';
  return `${h % 12 === 0 ? 12 : h % 12}:${min} ${suffix}`;
}
