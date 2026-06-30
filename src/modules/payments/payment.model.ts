// Football school payment tracking. All money is integer cents; euros are only a
// presentation concern at the client. Periods are calendar months 'YYYY-MM'.

// Fixed id for the single settings row, so it is deterministic across instances
// (same rationale as the other seeded singletons). Real v4-format UUID, frozen.
export const PAYMENT_SETTINGS_ID = '8f0d2c1a-6b4e-4a2d-9c3f-1e7a5b9d0c42';
export const DEFAULT_MONTHLY_FEE_CENTS = 5000; // EUR 50.00
export const DEFAULT_CURRENCY = 'EUR';

export const PERIOD_REGEX = /^\d{4}-(0[1-9]|1[0-2])$/;

export const PAYMENT_STATUSES = ['paid', 'pending'] as const;
export type PaymentStatus = (typeof PAYMENT_STATUSES)[number];

export interface CreateStudentInput {
  name: string;
  active?: boolean;
  userId?: string | null;
}

export interface UpdateStudentInput {
  name?: string;
  active?: boolean;
}

export interface StudentResponse {
  id: string;
  name: string;
  active: boolean;
  userId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UpdatePaymentSettingsInput {
  monthlyFeeCents?: number;
  currency?: string;
}

export interface PaymentSettingsResponse {
  id: string;
  monthlyFeeCents: number;
  currency: string;
  createdAt: string;
  updatedAt: string;
}

export interface RecordPaymentInput {
  studentId: string;
  period: string;
  amountCents?: number;
  status?: string;
  paidAt?: string | null;
  stripePaymentIntentId?: string | null;
}

export interface PaymentResponse {
  id: string;
  studentId: string;
  period: string;
  amountCents: number;
  currency: string;
  status: PaymentStatus;
  paidAt: string | null;
  stripePaymentIntentId: string | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface PaymentHistoryEntry {
  period: string;
  status: PaymentStatus | 'unpaid';
  amountCents: number | null;
  paidAt: string | null;
}

export interface PaymentHistoryResponse {
  studentId: string;
  periods: PaymentHistoryEntry[];
}

export interface RevenuePeriodReport {
  period: string;
  totalCents: number;
  count: number;
}

export interface RevenueReport {
  period: string;
  totalCents: number;
  count: number;
  currency: string;
}

export interface RevenueBreakdownReport {
  currency: string;
  totalCents: number;
  months: RevenuePeriodReport[];
}

export interface StudentPaymentReport {
  studentId: string;
  name: string;
  totalPaidCents: number;
  paidMonths: number;
  billableMonths: number;
  paidPercentage: number;
}

// Current calendar month as 'YYYY-MM' in UTC.
export function currentPeriod(now: Date = new Date()): string {
  const year = now.getUTCFullYear();
  const month = String(now.getUTCMonth() + 1).padStart(2, '0');
  return `${year}-${month}`;
}

// A monotonic month index for a 'YYYY-MM' period, used for span maths.
export function periodToIndex(period: string): number {
  const [year, month] = period.split('-').map(Number);
  return year * 12 + (month - 1);
}

// 'YYYY-MM' from a stored timestamp ('YYYY-MM-DD HH:MM:SS' or ISO).
export function periodFromTimestamp(timestamp: string): string {
  return timestamp.slice(0, 7);
}

// Inclusive list of 'YYYY-MM' periods from start to end. Returns [] if end < start.
export function listPeriods(startPeriod: string, endPeriod: string): string[] {
  const start = periodToIndex(startPeriod);
  const end = periodToIndex(endPeriod);
  const periods: string[] = [];
  for (let i = start; i <= end; i += 1) {
    const year = Math.floor(i / 12);
    const month = String((i % 12) + 1).padStart(2, '0');
    periods.push(`${year}-${month}`);
  }
  return periods;
}
