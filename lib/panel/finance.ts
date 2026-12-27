// Finances of the business (cash ledger): income and expenses, partner
// expenses, monthly close and the numbers for the monthly report.
// Pure helpers shared by the panel (browser), the API and the Claude connector.
import { MONTHS, rentalDays } from './dates';
import type { Reservation } from './types';

export const PARTNERS = ['Manuel', 'Carlos', 'Diego', 'MDC Capital'] as const;
export type Partner = (typeof PARTNERS)[number];

export type EntryType = 'ingreso' | 'gasto';
export type PayMethod = '' | 'efectivo' | 'sinpe' | 'transferencia' | 'tarjeta';

export const EXPENSE_CATEGORIES = [
  'Combustible',
  'Mantenimiento y taller',
  'Repuestos y llantas',
  'Lavado y limpieza',
  'Seguro y marchamo',
  'Cuota de vehículo',
  'Publicidad',
  'Comisiones',
  'Salarios y servicios profesionales',
  'Local y servicios',
  'Entrega y transporte',
  'Impuestos',
  'Otros',
] as const;

/** Rental income comes from the reservations on its own (see buildLedger). */
export const RENTAL_CATEGORY = 'Alquiler';

/** Income the partners add by hand, apart from the rentals. */
export const OTHER_INCOME_CATEGORIES = [
  'Entrega y transporte',
  'Cero deducible',
  'Cargos extra (daños, limpieza, combustible)',
  'Comisiones',
  'Aporte de socio',
  'Otros',
] as const;

export const INCOME_CATEGORIES = [RENTAL_CATEGORY, ...OTHER_INCOME_CATEGORIES] as const;

export const PAY_METHODS: { id: PayMethod; label: string }[] = [
  { id: 'efectivo', label: 'Efectivo' },
  { id: 'sinpe', label: 'SINPE' },
  { id: 'transferencia', label: 'Transferencia' },
  { id: 'tarjeta', label: 'Tarjeta' },
];

export interface FinanceEntry {
  id: string;
  type: EntryType;
  date: string; // YYYY-MM-DD
  amount: number; // CRC, always positive
  category: string;
  description: string;
  partner: '' | Partner; // who paid (expense) or contributed / received (income)
  method: PayMethod;
  vehicle?: string; // fleet slug, optional
  reservationId?: string; // rental income that comes from this reservation
  source?: 'panel' | 'claude' | 'reservas';
  createdBy?: string;
  createdAt: string;
  updatedAt: string;
}

export const isRental = (e: FinanceEntry) => e.type === 'ingreso' && (Boolean(e.reservationId) || e.category === RENTAL_CATEGORY);

export interface MonthClose {
  month: string; // YYYY-MM
  closedAt: string;
  closedBy?: string;
  opening: number;
  income: number;
  expenses: number;
  net: number;
  closing: number;
  entries: number;
  byPartner: Record<string, number>; // expenses per partner
  byCategory: Record<string, number>; // expenses per category
  note?: string;
}

export interface FinanceSettings {
  initialBalance: number; // cash on hand before the first recorded movement
}

export const monthOf = (date: string) => date.slice(0, 7);
export const monthLabel = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
export function shiftMonth(m: string, n: number): string {
  const d = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}
export const signed = (e: FinanceEntry) => (e.type === 'ingreso' ? e.amount : -e.amount);
export const byDate = (a: FinanceEntry, b: FinanceEntry) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt);

/* ------------------------ rentals inside the ledger ------------------------ */
export interface UnpricedRental {
  id: string; // reservation id
  customer: string;
  vehicle: string;
  start: string;
}

export interface Ledger {
  entries: FinanceEntry[]; // manual movements plus the rentals already picked up
  upcoming: FinanceEntry[]; // confirmed rentals not picked up yet: not in the cash balance
  unpriced: UnpricedRental[]; // confirmed rentals without a total in colones
  late: FinanceEntry[]; // rentals of a closed month that its close did not include
}

// Words that name each car in a description ("Lavado Santa Fe"). Tami goes
// first because "Vitara Tami" also says "Vitara".
const CAR_WORDS: [RegExp, string][] = [
  [/\btami\b/i, 'suzuki-vitara-tami'],
  [/\bvitara\b/i, 'suzuki-vitara-2024'],
  [/\bswift\b/i, 'suzuki-swift-2024'],
  [/\bagya\b/i, 'toyota-agya-2021'],
  [/\bvenue\b/i, 'hyundai-venue-2021'],
  [/\brush\b/i, 'toyota-rush-2023'],
  [/\bsanta\s?fe\b/i, 'hyundai-santa-fe-2018'],
];

/** The car a description talks about, only when it names exactly one. */
export function carInText(text: string): string | undefined {
  const rest = text.replace(/vitara\s+tami/gi, 'tami');
  const hits = CAR_WORDS.filter(([re]) => re.test(rest));
  return hits.length === 1 ? hits[0][1] : undefined;
}

const shortDay = (iso: string) => `${Number(iso.slice(8))} ${MONTHS[Number(iso.slice(5, 7)) - 1].slice(0, 3).toLowerCase()}`;

/**
 * Joins the recorded movements with the income of the confirmed reservations.
 * Rentals are read from the reservation every time, so changing or cancelling
 * one corrects the cash by itself and nothing is counted twice. Each counts in
 * full on its pickup date. A recorded movement with a reservationId only adds
 * who received the money and how, except in closed months, where it is the
 * frozen copy saved by the close. Movements without a vehicle take the one their
 * description names, for the result per vehicle.
 */
export function buildLedger(stored: FinanceEntry[], reservations: Reservation[], closes: MonthClose[], today: string): Ledger {
  const closed = new Set(closes.map((c) => c.month));
  const frozen = stored.filter((e) => e.reservationId && closed.has(monthOf(e.date)));
  const done = new Set(frozen.map((e) => e.reservationId));
  const details = new Map(stored.filter((e) => e.reservationId).map((e) => [e.reservationId, e]));
  const out: Ledger = { entries: [...stored.filter((e) => !e.reservationId).map((e) => (e.vehicle ? e : { ...e, vehicle: carInText(e.description) })), ...frozen], upcoming: [], unpriced: [], late: [] };
  for (const r of reservations) {
    if (r.kind !== 'reserva' || r.status !== 'confirmada' || done.has(r.id)) continue;
    if (!(r.total > 0)) {
      out.unpriced.push({ id: r.id, customer: r.customer || 'Cliente', vehicle: r.vehicle, start: r.start });
      continue;
    }
    const extra = details.get(r.id);
    const days = rentalDays(r.start, r.end);
    const entry: FinanceEntry = {
      id: extra?.id ?? r.id,
      type: 'ingreso',
      date: r.start,
      amount: Math.round(r.total),
      category: RENTAL_CATEGORY,
      description: `${r.customer || 'Cliente'} · ${shortDay(r.start)} al ${shortDay(r.end)} (${days} ${days === 1 ? 'día' : 'días'})`,
      partner: extra?.partner ?? '',
      method: extra?.method ?? '',
      vehicle: r.vehicle,
      reservationId: r.id,
      source: 'reservas',
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    };
    if (r.start > today) out.upcoming.push(entry);
    else if (closed.has(monthOf(r.start))) out.late.push(entry);
    else out.entries.push(entry);
  }
  out.upcoming.sort(byDate);
  return out;
}

/** Cash balance at the start of a month: initial balance plus every movement before it. */
export function openingBalance(entries: FinanceEntry[], month: string, settings: FinanceSettings): number {
  const start = `${month}-01`;
  return entries.filter((e) => e.date < start).reduce((s, e) => s + signed(e), settings.initialBalance || 0);
}

const sumBy = (list: FinanceEntry[], key: (e: FinanceEntry) => string) => {
  const out: Record<string, number> = {};
  for (const e of list) {
    const k = key(e) || 'Sin asignar';
    out[k] = (out[k] || 0) + e.amount;
  }
  return out;
};

export interface MonthSummary {
  month: string;
  opening: number;
  income: number;
  rentalIncome: number;
  otherIncome: number;
  rentals: number; // how many rentals are in the income
  expenses: number;
  net: number;
  closing: number;
  margin: number; // net / income
  entries: FinanceEntry[]; // sorted by date, with running balance in `balances`
  balances: number[];
  incomeByCategory: Record<string, number>;
  expenseByCategory: Record<string, number>;
  expenseByPartner: Record<string, number>;
  incomeByPartner: Record<string, number>;
  expenseByVehicle: Record<string, number>;
  incomeByVehicle: Record<string, number>;
  rentalsByVehicle: Record<string, number>; // how many
  incomeByMethod: Record<string, number>;
  daily: { date: string; income: number; expenses: number; balance: number }[];
  biggestExpense?: FinanceEntry;
}

export function monthSummary(all: FinanceEntry[], month: string, settings: FinanceSettings): MonthSummary {
  const opening = openingBalance(all, month, settings);
  const entries = all.filter((e) => monthOf(e.date) === month).sort(byDate);
  const inc = entries.filter((e) => e.type === 'ingreso');
  const exp = entries.filter((e) => e.type === 'gasto');
  const income = inc.reduce((s, e) => s + e.amount, 0);
  const expenses = exp.reduce((s, e) => s + e.amount, 0);
  const rentals = inc.filter(isRental);
  const rentalIncome = rentals.reduce((s, e) => s + e.amount, 0);
  const rentalsByVehicle: Record<string, number> = {};
  for (const e of rentals) if (e.vehicle) rentalsByVehicle[e.vehicle] = (rentalsByVehicle[e.vehicle] || 0) + 1;
  let bal = opening;
  const balances = entries.map((e) => (bal += signed(e)));

  const y = Number(month.slice(0, 4));
  const mi = Number(month.slice(5, 7)) - 1;
  const nDays = new Date(Date.UTC(y, mi + 1, 0)).getUTCDate();
  let running = opening;
  const daily = Array.from({ length: nDays }, (_, i) => {
    const date = `${month}-${String(i + 1).padStart(2, '0')}`;
    const di = inc.filter((e) => e.date === date).reduce((s, e) => s + e.amount, 0);
    const de = exp.filter((e) => e.date === date).reduce((s, e) => s + e.amount, 0);
    running += di - de;
    return { date, income: di, expenses: de, balance: running };
  });

  return {
    month,
    opening,
    income,
    rentalIncome,
    otherIncome: income - rentalIncome,
    rentals: rentals.length,
    expenses,
    net: income - expenses,
    closing: opening + income - expenses,
    margin: income ? (income - expenses) / income : 0,
    entries,
    balances,
    incomeByCategory: sumBy(inc, (e) => e.category),
    expenseByCategory: sumBy(exp, (e) => e.category),
    expenseByPartner: sumBy(exp, (e) => e.partner),
    incomeByPartner: sumBy(inc, (e) => e.partner),
    expenseByVehicle: sumBy(exp.filter((e) => e.vehicle), (e) => e.vehicle!),
    incomeByVehicle: sumBy(inc.filter((e) => e.vehicle), (e) => e.vehicle!),
    rentalsByVehicle,
    incomeByMethod: sumBy(inc, (e) => e.method),
    daily,
    biggestExpense: [...exp].sort((a, b) => b.amount - a.amount)[0],
  };
}

export function buildClose(s: MonthSummary, closedBy?: string, note?: string): MonthClose {
  return {
    month: s.month,
    closedAt: new Date().toISOString(),
    closedBy,
    opening: s.opening,
    income: s.income,
    expenses: s.expenses,
    net: s.net,
    closing: s.closing,
    entries: s.entries.length,
    byPartner: s.expenseByPartner,
    byCategory: s.expenseByCategory,
    note,
  };
}

/** Matches a partner name loosely ("mdc", "manu", "carlos"). */
export function resolvePartner(q: unknown): Partner | '' {
  const t = String(q ?? '').toLowerCase().trim();
  if (!t) return '';
  return PARTNERS.find((p) => p.toLowerCase() === t) ?? PARTNERS.find((p) => p.toLowerCase().startsWith(t) || t.includes(p.toLowerCase().split(' ')[0])) ?? '';
}

export function resolveCategory(q: unknown, type: EntryType): string {
  const list: readonly string[] = type === 'gasto' ? EXPENSE_CATEGORIES : INCOME_CATEGORIES;
  const t = String(q ?? '').toLowerCase().trim();
  if (!t) return 'Otros';
  return list.find((c) => c.toLowerCase() === t) ?? list.find((c) => c.toLowerCase().includes(t) || t.includes(c.toLowerCase().split(' ')[0])) ?? 'Otros';
}

/* ------------------------- table rows for export ------------------------- */
export const crcPlain = (n: number) => `₡${Math.round(n).toLocaleString('es-CR')}`;
const methodLabel = (m: PayMethod) => PAY_METHODS.find((x) => x.id === m)?.label ?? '';

export function entryRows(entries: FinanceEntry[], type: EntryType | 'todos', vehicleName: (slug: string) => string = (s) => s): (string | number)[][] {
  const list = entries.filter((e) => type === 'todos' || e.type === type).sort(byDate);
  const head = ['Fecha', ...(type === 'todos' ? ['Tipo'] : []), 'Categoría', 'Descripción', type === 'ingreso' ? 'Socio' : 'Pagado por', 'Método', 'Vehículo', 'Monto (CRC)'];
  return [
    head,
    ...list.map((e) => [
      e.date,
      ...(type === 'todos' ? [e.type === 'ingreso' ? 'Ingreso' : 'Gasto'] : []),
      e.category,
      e.description,
      e.partner,
      methodLabel(e.method),
      e.vehicle ? vehicleName(e.vehicle) : '',
      type === 'todos' ? signed(e) : e.amount,
    ]),
  ];
}

export function toCsv(rows: (string | number)[][]): string {
  const cell = (v: string | number) => {
    const s = String(v);
    return /[",\n;]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  // BOM so Excel opens accents correctly; Google Sheets ignores it.
  return '﻿' + rows.map((r) => r.map(cell).join(',')).join('\n');
}

/* ------------------------- multi-month period cut ------------------------- */
export interface PeriodSummary {
  from: string; // YYYY-MM
  to: string; // YYYY-MM
  months: MonthSummary[];
  opening: number;
  closing: number;
  income: number;
  rentalIncome: number;
  otherIncome: number;
  rentals: number;
  expenses: number;
  net: number;
  margin: number;
  avgNet: number; // per month
  best?: MonthSummary;
  worst?: MonthSummary;
  expenseByCategory: Record<string, number>;
  expenseByPartner: Record<string, number>;
  incomeByCategory: Record<string, number>;
  expenseByVehicle: Record<string, number>;
  incomeByVehicle: Record<string, number>;
  rentalsByVehicle: Record<string, number>;
}

export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let m = from; m <= to && out.length < 240; m = shiftMonth(m, 1)) out.push(m);
  return out;
}

export function periodLabel(from: string, to: string): string {
  if (from === to) return monthLabel(from);
  if (from.endsWith('-01') && to.endsWith('-12') && from.slice(0, 4) === to.slice(0, 4)) return `Año ${from.slice(0, 4)}`;
  return `${monthLabel(from)} – ${monthLabel(to)}`;
}

export function periodSummary(all: FinanceEntry[], from: string, to: string, settings: FinanceSettings): PeriodSummary {
  const months = monthsBetween(from, to).map((m) => monthSummary(all, m, settings));
  const add = (key: 'expenseByCategory' | 'expenseByPartner' | 'incomeByCategory' | 'expenseByVehicle' | 'incomeByVehicle' | 'rentalsByVehicle') => {
    const out: Record<string, number> = {};
    for (const m of months) for (const [k, v] of Object.entries(m[key])) out[k] = (out[k] || 0) + v;
    return out;
  };
  const income = months.reduce((s, m) => s + m.income, 0);
  const expenses = months.reduce((s, m) => s + m.expenses, 0);
  const rentalIncome = months.reduce((s, m) => s + m.rentalIncome, 0);
  const active = months.filter((m) => m.income || m.expenses);
  const byNet = [...active].sort((a, b) => b.net - a.net);
  return {
    from,
    to,
    months,
    opening: months[0]?.opening ?? 0,
    closing: months[months.length - 1]?.closing ?? 0,
    income,
    rentalIncome,
    otherIncome: income - rentalIncome,
    rentals: months.reduce((s, m) => s + m.rentals, 0),
    expenses,
    net: income - expenses,
    margin: income ? (income - expenses) / income : 0,
    avgNet: months.length ? (income - expenses) / months.length : 0,
    best: byNet[0],
    worst: byNet.length > 1 ? byNet[byNet.length - 1] : undefined,
    expenseByCategory: add('expenseByCategory'),
    expenseByPartner: add('expenseByPartner'),
    incomeByCategory: add('incomeByCategory'),
    expenseByVehicle: add('expenseByVehicle'),
    incomeByVehicle: add('incomeByVehicle'),
    rentalsByVehicle: add('rentalsByVehicle'),
  };
}
