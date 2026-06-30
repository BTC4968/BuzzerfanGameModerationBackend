import crypto from 'crypto';
import { Payment } from '../../common/types';
import { NotFoundError, ValidationError } from '../../common/errors';
import { toIsoUtc } from '../../common/datetime';
import { requireEnum, requireNonNegativeInt, requireString } from '../../common/validation';
import * as studentRepo from './student.repository';
import * as paymentRepo from './payment.repository';
import { getSettingsRow } from './payment-settings.service';
import {
  PAYMENT_STATUSES,
  PaymentHistoryEntry,
  PaymentHistoryResponse,
  PaymentResponse,
  PaymentStatus,
  PERIOD_REGEX,
  RecordPaymentInput,
  RevenueBreakdownReport,
  RevenueReport,
  StudentPaymentReport,
  currentPeriod,
  listPeriods,
  periodFromTimestamp,
  periodToIndex,
} from './payment.model';

function toResponse(payment: Payment): PaymentResponse {
  return {
    id: payment.id,
    studentId: payment.student_id,
    period: payment.period,
    amountCents: payment.amount_cents,
    currency: payment.currency,
    status: payment.status,
    paidAt: toIsoUtc(payment.paid_at),
    stripePaymentIntentId: payment.stripe_payment_intent_id,
    createdBy: payment.created_by,
    createdAt: toIsoUtc(payment.created_at) as string,
    updatedAt: toIsoUtc(payment.updated_at) as string,
  };
}

function requirePeriod(value: unknown): string {
  if (typeof value !== 'string' || !PERIOD_REGEX.test(value)) {
    throw new ValidationError('period must be a calendar month in YYYY-MM format.');
  }
  return value;
}

// Records (or updates) a student's payment for a month. Upserts on student+period
// so there is at most one row per student per month. The student reference is
// validated here rather than relying on the database, since remote Turso may not
// enforce foreign keys. created_by comes from the authenticated admin.
export async function recordPayment(
  input: RecordPaymentInput,
  createdBy: string,
): Promise<{ payment: PaymentResponse; created: boolean }> {
  const studentId = requireString(input.studentId, 'studentId');
  const period = requirePeriod(input.period);

  const student = await studentRepo.findById(studentId);
  if (!student) {
    throw new NotFoundError('Student');
  }

  const settings = await getSettingsRow();
  const status: PaymentStatus = input.status === undefined
    ? 'paid'
    : requireEnum(input.status, PAYMENT_STATUSES, 'status');
  const amountCents = input.amountCents === undefined
    ? settings.monthly_fee_cents
    : requireNonNegativeInt(input.amountCents, 'amountCents');
  const paidAt = status === 'paid'
    ? (typeof input.paidAt === 'string' && input.paidAt ? input.paidAt : new Date().toISOString())
    : null;
  const stripePaymentIntentId = typeof input.stripePaymentIntentId === 'string'
    ? input.stripePaymentIntentId
    : null;

  const existing = await paymentRepo.findByStudentAndPeriod(studentId, period);
  if (existing) {
    const updated = await paymentRepo.update(existing.id, {
      amount_cents: amountCents,
      currency: settings.currency,
      status,
      paid_at: paidAt,
      stripe_payment_intent_id: stripePaymentIntentId,
    });
    return { payment: toResponse(updated), created: false };
  }

  const created = await paymentRepo.create({
    id: crypto.randomUUID(),
    student_id: studentId,
    period,
    amount_cents: amountCents,
    currency: settings.currency,
    status,
    paid_at: paidAt,
    stripe_payment_intent_id: stripePaymentIntentId,
    created_by: createdBy,
  });

  return { payment: toResponse(created), created: true };
}

// A student's payment history: every billable month (the student's created-at
// month through the current month) plus any recorded periods, each flagged
// paid / pending / unpaid.
export async function getStudentHistory(studentId: string): Promise<PaymentHistoryResponse> {
  const student = await studentRepo.findById(studentId);
  if (!student) {
    throw new NotFoundError('Student');
  }

  const payments = await paymentRepo.findByStudent(studentId);
  const byPeriod = new Map(payments.map((p) => [p.period, p]));

  const billable = listPeriods(periodFromTimestamp(student.created_at), currentPeriod());
  const allPeriods = Array.from(new Set([...billable, ...byPeriod.keys()])).sort();

  const periods: PaymentHistoryEntry[] = allPeriods.map((period) => {
    const payment = byPeriod.get(period);
    return {
      period,
      status: payment ? payment.status : 'unpaid',
      amountCents: payment ? payment.amount_cents : null,
      paidAt: payment ? toIsoUtc(payment.paid_at) : null,
    };
  });

  return { studentId, periods };
}

export async function getRevenueReport(period?: string): Promise<RevenueReport | RevenueBreakdownReport> {
  const settings = await getSettingsRow();

  if (period !== undefined) {
    const validPeriod = requirePeriod(period);
    const { total, count } = await paymentRepo.sumPaidForPeriod(validPeriod);
    return { period: validPeriod, totalCents: total, count, currency: settings.currency };
  }

  const rows = await paymentRepo.sumPaidByPeriod();
  const months = rows.map((r) => ({ period: r.period, totalCents: r.total, count: r.count }));
  const totalCents = months.reduce((sum, m) => sum + m.totalCents, 0);
  return { currency: settings.currency, totalCents, months };
}

// Per student: total paid cents and the share of billable months that are paid,
// where billable months run from the student's created-at month to this month.
export async function getStudentsReport(): Promise<StudentPaymentReport[]> {
  const students = await studentRepo.findAll();
  const cursor = periodToIndex(currentPeriod());

  const reports: StudentPaymentReport[] = [];
  for (const student of students) {
    const payments = await paymentRepo.findByStudent(student.id);
    const paid = payments.filter((p) => p.status === 'paid');
    const totalPaidCents = paid.reduce((sum, p) => sum + p.amount_cents, 0);

    const startIndex = periodToIndex(periodFromTimestamp(student.created_at));
    const billableMonths = Math.max(0, cursor - startIndex + 1);
    const paidMonths = paid.filter((p) => {
      const idx = periodToIndex(p.period);
      return idx >= startIndex && idx <= cursor;
    }).length;
    const paidPercentage = billableMonths > 0
      ? Math.round((paidMonths / billableMonths) * 100)
      : 0;

    reports.push({
      studentId: student.id,
      name: student.name,
      totalPaidCents,
      paidMonths,
      billableMonths,
      paidPercentage,
    });
  }

  return reports;
}
