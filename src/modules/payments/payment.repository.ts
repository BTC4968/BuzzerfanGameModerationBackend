import { getDatabase } from '../../config/database';
import { Payment } from '../../common/types';

export async function findById(id: string): Promise<Payment | undefined> {
  const db = getDatabase();
  return db.prepare('SELECT * FROM payments WHERE id = ?').get<Payment>(id);
}

export async function findByStudentAndPeriod(
  studentId: string,
  period: string,
): Promise<Payment | undefined> {
  const db = getDatabase();
  return db.prepare(
    'SELECT * FROM payments WHERE student_id = ? AND period = ?',
  ).get<Payment>(studentId, period);
}

export async function findByStudent(studentId: string): Promise<Payment[]> {
  const db = getDatabase();
  return db.prepare(
    'SELECT * FROM payments WHERE student_id = ? ORDER BY period ASC',
  ).all<Payment>(studentId);
}

export async function create(payment: Omit<Payment, 'created_at' | 'updated_at'>): Promise<Payment> {
  const db = getDatabase();
  await db.prepare(
    `INSERT INTO payments (id, student_id, period, amount_cents, currency, status, paid_at, stripe_payment_intent_id, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    payment.id, payment.student_id, payment.period, payment.amount_cents,
    payment.currency, payment.status, payment.paid_at, payment.stripe_payment_intent_id,
    payment.created_by,
  );

  return (await findById(payment.id)) as Payment;
}

export async function update(id: string, fields: Partial<Payment>): Promise<Payment> {
  const db = getDatabase();
  const keys = Object.keys(fields);
  if (keys.length > 0) {
    const assignments = keys.map((k) => `${k} = ?`).join(', ');
    const values = keys.map((k) => (fields as Record<string, unknown>)[k]);
    await db.prepare(
      `UPDATE payments SET ${assignments}, updated_at = datetime('now') WHERE id = ?`,
    ).run(...values, id);
  }

  return (await findById(id)) as Payment;
}

// Revenue for a single month: sum and count of paid payments in that period.
export async function sumPaidForPeriod(period: string): Promise<{ total: number; count: number }> {
  const db = getDatabase();
  const row = await db.prepare(
    `SELECT COALESCE(SUM(amount_cents), 0) AS total, COUNT(*) AS count
     FROM payments WHERE status = 'paid' AND period = ?`,
  ).get<{ total: number; count: number }>(period);
  return row ?? { total: 0, count: 0 };
}

// Per-month revenue breakdown across all paid payments.
export async function sumPaidByPeriod(): Promise<{ period: string; total: number; count: number }[]> {
  const db = getDatabase();
  return db.prepare(
    `SELECT period, COALESCE(SUM(amount_cents), 0) AS total, COUNT(*) AS count
     FROM payments WHERE status = 'paid' GROUP BY period ORDER BY period ASC`,
  ).all<{ period: string; total: number; count: number }>();
}
