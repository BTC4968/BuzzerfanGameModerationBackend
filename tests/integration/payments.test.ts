import { describe, it, expect, beforeEach } from 'vitest';
import supertest from 'supertest';
import app from '../../src/app';
import { getDatabase } from '../../src/config/database';

const request = supertest(app);

let adminToken: string;
let adminId: string;
let userToken: string;

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

function ym(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`;
}

const now = new Date();
const curPeriod = ym(now);
const prevPeriod = ym(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)));

async function setupTestData() {
  await request.post('/api/auth/register').send({
    email: 'admin@buzzer.dev',
    password: 'password123',
    name: 'Admin User',
  });
  const db = getDatabase();
  await db.prepare("UPDATE users SET role = 'admin' WHERE email = 'admin@buzzer.dev'").run();
  adminId = (await db.prepare("SELECT id FROM users WHERE email = 'admin@buzzer.dev'").get<{ id: string }>())!.id;

  const adminRes = await request.post('/api/auth/login').send({
    email: 'admin@buzzer.dev',
    password: 'password123',
  });
  adminToken = adminRes.body.token;

  const userRes = await request.post('/api/auth/register').send({
    email: 'user@buzzer.dev',
    password: 'password123',
    name: 'Regular User',
  });
  userToken = userRes.body.token;
}

async function createStudent(name: string): Promise<string> {
  const res = await request.post('/api/students').set(auth(adminToken)).send({ name });
  return res.body.id;
}

describe('Football school payment tracking', () => {
  beforeEach(async () => {
    const db = getDatabase();
    await db.exec('DELETE FROM payments');
    await db.exec('DELETE FROM students');
    await db.exec('DELETE FROM payment_settings');
    await db.exec('DELETE FROM history_logs');
    await db.exec('DELETE FROM config_requests');
    await db.exec('DELETE FROM configurations');
    await db.exec('DELETE FROM squad_members');
    await db.exec('DELETE FROM career_history');
    await db.exec('DELETE FROM athlete_profiles');
    await db.exec('DELETE FROM users');
    await setupTestData();
  });

  describe('Students', () => {
    it('creates a student defaulting to active', async () => {
      const res = await request.post('/api/students').set(auth(adminToken)).send({ name: 'Ada Lovelace' });

      expect(res.status).toBe(201);
      expect(res.body.name).toBe('Ada Lovelace');
      expect(res.body.active).toBe(true);
      expect(res.body.userId).toBeNull();
      expect(res.body.id).toBeTruthy();
    });

    it('lists and fetches a student, and 404s an unknown id', async () => {
      const id = await createStudent('Grace Hopper');

      const list = await request.get('/api/students').set(auth(adminToken));
      expect(list.status).toBe(200);
      expect(list.body).toHaveLength(1);

      const one = await request.get(`/api/students/${id}`).set(auth(adminToken));
      expect(one.status).toBe(200);
      expect(one.body.name).toBe('Grace Hopper');

      const missing = await request.get('/api/students/does-not-exist').set(auth(adminToken));
      expect(missing.status).toBe(404);
    });

    it('updates name and soft-deletes via active', async () => {
      const id = await createStudent('Alan Turing');

      const renamed = await request.patch(`/api/students/${id}`).set(auth(adminToken)).send({ name: 'A. Turing' });
      expect(renamed.status).toBe(200);
      expect(renamed.body.name).toBe('A. Turing');

      const deactivated = await request.patch(`/api/students/${id}`).set(auth(adminToken)).send({ active: false });
      expect(deactivated.status).toBe(200);
      expect(deactivated.body.active).toBe(false);
    });

    it('rejects a non-admin with 403', async () => {
      const res = await request.get('/api/students').set(auth(userToken));
      expect(res.status).toBe(403);
    });
  });

  describe('Payment settings', () => {
    it('returns the seeded default of 5000 EUR', async () => {
      const res = await request.get('/api/payment-settings').set(auth(adminToken));
      expect(res.status).toBe(200);
      expect(res.body.monthlyFeeCents).toBe(5000);
      expect(res.body.currency).toBe('EUR');
    });

    it('updates the monthly fee', async () => {
      const res = await request.patch('/api/payment-settings').set(auth(adminToken)).send({ monthlyFeeCents: 6000 });
      expect(res.status).toBe(200);
      expect(res.body.monthlyFeeCents).toBe(6000);

      const after = await request.get('/api/payment-settings').set(auth(adminToken));
      expect(after.body.monthlyFeeCents).toBe(6000);
    });
  });

  describe('Recording payments', () => {
    it('records a payment defaulting the amount to the monthly fee', async () => {
      const studentId = await createStudent('Katherine Johnson');

      const res = await request.post('/api/payments').set(auth(adminToken)).send({
        studentId,
        period: curPeriod,
      });

      expect(res.status).toBe(201);
      expect(res.body.studentId).toBe(studentId);
      expect(res.body.period).toBe(curPeriod);
      expect(res.body.amountCents).toBe(5000);
      expect(res.body.currency).toBe('EUR');
      expect(res.body.status).toBe('paid');
      expect(res.body.paidAt).toBeTruthy();
      expect(res.body.createdBy).toBe(adminId);
      expect(res.body.stripePaymentIntentId).toBeNull();
    });

    it('honours an explicit amount', async () => {
      const studentId = await createStudent('Margaret Hamilton');
      const res = await request.post('/api/payments').set(auth(adminToken)).send({
        studentId,
        period: curPeriod,
        amountCents: 1234,
      });
      expect(res.status).toBe(201);
      expect(res.body.amountCents).toBe(1234);
    });

    it('upserts on the same student and period without duplicating', async () => {
      const studentId = await createStudent('Dorothy Vaughan');

      const first = await request.post('/api/payments').set(auth(adminToken)).send({ studentId, period: curPeriod });
      expect(first.status).toBe(201);

      const second = await request.post('/api/payments').set(auth(adminToken)).send({
        studentId,
        period: curPeriod,
        amountCents: 7000,
      });
      expect(second.status).toBe(200);
      expect(second.body.amountCents).toBe(7000);

      const history = await request.get(`/api/students/${studentId}/payments`).set(auth(adminToken));
      const paid = history.body.periods.filter((p: { status: string }) => p.status === 'paid');
      expect(paid).toHaveLength(1);
      expect(paid[0].period).toBe(curPeriod);
      expect(paid[0].amountCents).toBe(7000);
    });

    it('rejects a payment for an unknown student with 404', async () => {
      const res = await request.post('/api/payments').set(auth(adminToken)).send({
        studentId: 'no-such-student',
        period: curPeriod,
      });
      expect(res.status).toBe(404);
    });

    it('rejects an invalid period with 400', async () => {
      const studentId = await createStudent('Annie Easley');
      const res = await request.post('/api/payments').set(auth(adminToken)).send({
        studentId,
        period: '2026/06',
      });
      expect(res.status).toBe(400);
    });
  });

  describe('Payment history', () => {
    it('lists billable months with paid and unpaid status', async () => {
      const studentId = await createStudent('Mary Jackson');
      // Backdate the student so the billable span covers the previous and current month.
      await getDatabase()
        .prepare('UPDATE students SET created_at = ? WHERE id = ?')
        .run(`${prevPeriod}-01 00:00:00`, studentId);

      await request.post('/api/payments').set(auth(adminToken)).send({ studentId, period: prevPeriod });

      const res = await request.get(`/api/students/${studentId}/payments`).set(auth(adminToken));
      expect(res.status).toBe(200);
      expect(res.body.studentId).toBe(studentId);
      expect(res.body.periods).toHaveLength(2);

      const prev = res.body.periods.find((p: { period: string }) => p.period === prevPeriod);
      const cur = res.body.periods.find((p: { period: string }) => p.period === curPeriod);
      expect(prev.status).toBe('paid');
      expect(cur.status).toBe('unpaid');
      expect(cur.amountCents).toBeNull();
    });
  });

  describe('Reporting: revenue', () => {
    it('sums paid amounts for a period and excludes pending', async () => {
      const a = await createStudent('Student A');
      const b = await createStudent('Student B');
      const c = await createStudent('Student C');

      await request.post('/api/payments').set(auth(adminToken)).send({ studentId: a, period: curPeriod });
      await request.post('/api/payments').set(auth(adminToken)).send({ studentId: b, period: curPeriod });
      // Pending should not count towards revenue.
      await request.post('/api/payments').set(auth(adminToken)).send({ studentId: c, period: curPeriod, status: 'pending' });

      const res = await request
        .get(`/api/payments/reports/revenue?period=${curPeriod}`)
        .set(auth(adminToken));
      expect(res.status).toBe(200);
      expect(res.body.period).toBe(curPeriod);
      expect(res.body.totalCents).toBe(10000);
      expect(res.body.count).toBe(2);
      expect(res.body.currency).toBe('EUR');
    });

    it('returns a per-month breakdown when no period is given', async () => {
      const a = await createStudent('Student A');
      await request.post('/api/payments').set(auth(adminToken)).send({ studentId: a, period: curPeriod });

      const res = await request.get('/api/payments/reports/revenue').set(auth(adminToken));
      expect(res.status).toBe(200);
      expect(res.body.totalCents).toBe(5000);
      const month = res.body.months.find((m: { period: string }) => m.period === curPeriod);
      expect(month.totalCents).toBe(5000);
      expect(month.count).toBe(1);
    });
  });

  describe('Reporting: per student', () => {
    it('computes total paid and the paid percentage over billable months', async () => {
      const studentId = await createStudent('Percent Pat');
      // Billable span = previous and current month (2 months); pay only one.
      await getDatabase()
        .prepare('UPDATE students SET created_at = ? WHERE id = ?')
        .run(`${prevPeriod}-01 00:00:00`, studentId);

      await request.post('/api/payments').set(auth(adminToken)).send({ studentId, period: prevPeriod });

      const res = await request.get('/api/payments/reports/students').set(auth(adminToken));
      expect(res.status).toBe(200);
      const entry = res.body.find((s: { studentId: string }) => s.studentId === studentId);
      expect(entry.totalPaidCents).toBe(5000);
      expect(entry.paidMonths).toBe(1);
      expect(entry.billableMonths).toBe(2);
      expect(entry.paidPercentage).toBe(50);
    });
  });
});
