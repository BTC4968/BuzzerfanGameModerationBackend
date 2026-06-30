import { getDatabase } from '../../config/database';
import { PaymentSettings } from '../../common/types';

export async function findFirst(): Promise<PaymentSettings | undefined> {
  const db = getDatabase();
  return db.prepare('SELECT * FROM payment_settings ORDER BY created_at ASC LIMIT 1').get<PaymentSettings>();
}

export async function findById(id: string): Promise<PaymentSettings | undefined> {
  const db = getDatabase();
  return db.prepare('SELECT * FROM payment_settings WHERE id = ?').get<PaymentSettings>(id);
}

// Idempotent insert of the single settings row. INSERT OR IGNORE keeps it a no-op
// once the row exists, so this is safe to call on every read.
export async function ensureDefault(
  id: string,
  monthlyFeeCents: number,
  currency: string,
): Promise<void> {
  const db = getDatabase();
  await db.prepare(
    'INSERT OR IGNORE INTO payment_settings (id, monthly_fee_cents, currency) VALUES (?, ?, ?)',
  ).run(id, monthlyFeeCents, currency);
}

export async function update(id: string, fields: Partial<PaymentSettings>): Promise<PaymentSettings> {
  const db = getDatabase();
  const keys = Object.keys(fields);
  if (keys.length > 0) {
    const assignments = keys.map((k) => `${k} = ?`).join(', ');
    const values = keys.map((k) => (fields as Record<string, unknown>)[k]);
    await db.prepare(
      `UPDATE payment_settings SET ${assignments}, updated_at = datetime('now') WHERE id = ?`,
    ).run(...values, id);
  }

  return (await findById(id)) as PaymentSettings;
}
