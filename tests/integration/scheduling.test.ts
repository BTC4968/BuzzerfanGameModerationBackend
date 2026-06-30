import { describe, it, expect, beforeEach } from 'vitest';
import supertest from 'supertest';
import app from '../../src/app';
import { getDatabase } from '../../src/config/database';

const request = supertest(app);

let adminToken: string;
let userToken: string;

// The scheduler is stateless, so the only setup needed is an admin token (for the
// solver, which is admin-only) and a plain user token (to assert the role split).
async function setupTokens() {
  await request.post('/api/auth/register').send({
    email: 'sched-admin@buzzer.dev',
    password: 'password123',
    name: 'Sched Admin',
  });
  const db = getDatabase();
  await db.prepare("UPDATE users SET role = 'admin' WHERE email = 'sched-admin@buzzer.dev'").run();
  const adminRes = await request.post('/api/auth/login').send({
    email: 'sched-admin@buzzer.dev',
    password: 'password123',
  });
  adminToken = adminRes.body.token;

  await request.post('/api/auth/register').send({
    email: 'sched-user@buzzer.dev',
    password: 'password123',
    name: 'Sched User',
  });
  // Log in rather than reuse the register response: beforeEach re-runs setup and a
  // duplicate registration returns no token, whereas login always yields one.
  const userRes = await request.post('/api/auth/login').send({
    email: 'sched-user@buzzer.dev',
    password: 'password123',
  });
  userToken = userRes.body.token;
}

// A full day window at one venue/referee, used by most scenarios.
const DAY = '2026-07-01';
function window(start: string, end: string) {
  return { start: `${DAY}T${start}:00.000Z`, end: `${DAY}T${end}:00.000Z` };
}

function suggest(body: unknown) {
  return request.post('/api/scheduling/suggest').set('Authorization', `Bearer ${adminToken}`).send(body);
}

describe('Scheduling — Smart Resource Allocator', () => {
  beforeEach(async () => {
    await setupTokens();
  });

  describe('GET /api/scheduling/rules', () => {
    it('exposes the three hard constraints as a machine-checkable contract', async () => {
      const res = await request.get('/api/scheduling/rules').set('Authorization', `Bearer ${userToken}`);
      expect(res.status).toBe(200);
      expect(res.body.defaults).toMatchObject({ matchDurationMin: 90, venueBufferMin: 30 });
      const ids = res.body.rules.map((r: { id: string }) => r.id);
      expect(ids).toEqual(['team-one-per-day', 'referee-no-overlap', 'venue-buffer']);
    });
  });

  describe('POST /api/scheduling/suggest', () => {
    it('places independent matches in conflict-free slots', async () => {
      const res = await suggest({
        matches: [
          { id: 'm1', homeTeamId: 'A', awayTeamId: 'B' },
          { id: 'm2', homeTeamId: 'C', awayTeamId: 'D' },
        ],
        venues: [{ id: 'v1', name: 'Main Arena', availability: [window('09:00', '18:00')] }],
        referees: [
          { id: 'r1', availability: [window('09:00', '18:00')] },
          { id: 'r2', availability: [window('09:00', '18:00')] },
        ],
      });
      expect(res.status).toBe(200);
      expect(res.body.unscheduled).toHaveLength(0);
      expect(res.body.assignments).toHaveLength(2);
    });

    it('honours the 30-minute venue buffer between matches at one venue', async () => {
      const res = await suggest({
        matches: [
          { id: 'm1', homeTeamId: 'A', awayTeamId: 'B' },
          { id: 'm2', homeTeamId: 'C', awayTeamId: 'D' },
        ],
        venues: [{ id: 'v1', availability: [window('09:00', '18:00')] }],
        referees: [{ id: 'r1', availability: [window('09:00', '18:00')] }],
      });
      const [a, b] = res.body.assignments;
      const firstEnd = new Date(a.end).getTime();
      const secondStart = new Date(b.end < a.end ? a.start : b.start).getTime();
      // Second match starts at least 30 minutes after the first one ends.
      expect(secondStart - firstEnd).toBeGreaterThanOrEqual(30 * 60_000);
    });

    it('refuses to schedule a team twice on the same day', async () => {
      const res = await suggest({
        // Both matches feature team A; only one calendar day is available.
        matches: [
          { id: 'm1', homeTeamId: 'A', awayTeamId: 'B' },
          { id: 'm2', homeTeamId: 'A', awayTeamId: 'C' },
        ],
        venues: [{ id: 'v1', availability: [window('09:00', '18:00')] }],
        referees: [{ id: 'r1', availability: [window('09:00', '18:00')] }],
      });
      expect(res.body.assignments).toHaveLength(1);
      expect(res.body.unscheduled).toHaveLength(1);
      expect(res.body.unscheduled[0].reasons.join(' ')).toMatch(/already playing/i);
    });

    it('never double-books one referee across two venues', async () => {
      const res = await suggest({
        matches: [
          { id: 'm1', homeTeamId: 'A', awayTeamId: 'B' },
          { id: 'm2', homeTeamId: 'C', awayTeamId: 'D' },
        ],
        venues: [
          { id: 'v1', availability: [window('09:00', '18:00')] },
          { id: 'v2', availability: [window('09:00', '18:00')] },
        ],
        referees: [{ id: 'r1', availability: [window('09:00', '18:00')] }],
      });
      expect(res.body.assignments).toHaveLength(2);
      const [a, b] = res.body.assignments;
      const aStart = new Date(a.start).getTime();
      const aEnd = new Date(a.end).getTime();
      const bStart = new Date(b.start).getTime();
      const bEnd = new Date(b.end).getTime();
      // Same referee → the two slots must not overlap in time.
      expect(aStart < bEnd && bStart < aEnd).toBe(false);
    });

    it('rejects malformed input with 400', async () => {
      const res = await suggest({ matches: [], venues: [], referees: [] });
      expect(res.status).toBe(400);
    });

    it('rejects an oversized request that would blow up the candidate-slot space', async () => {
      // A 1-minute slot interval over a long window with the default 90-minute
      // match yields far more candidate slots than the solver should churn through.
      const res = await suggest({
        matches: [{ id: 'm1', homeTeamId: 'A', awayTeamId: 'B' }],
        venues: [
          { id: 'v1', availability: [{ start: '2026-07-01T00:00:00.000Z', end: '2026-12-31T00:00:00.000Z' }] },
        ],
        referees: [{ id: 'r1', availability: [window('09:00', '18:00')] }],
        config: { slotIntervalMin: 1 },
      });
      expect(res.status).toBe(400);
      expect(res.body.message ?? res.body.error).toMatch(/candidate time slots/i);
    });

    it('is admin-only', async () => {
      const res = await request
        .post('/api/scheduling/suggest')
        .set('Authorization', `Bearer ${userToken}`)
        .send({ matches: [], venues: [], referees: [] });
      expect(res.status).toBe(403);
    });
  });

  describe('POST /api/scheduling/validate', () => {
    function validate(body: unknown) {
      return request.post('/api/scheduling/validate').set('Authorization', `Bearer ${userToken}`).send(body);
    }

    it('passes a conflict-free set', async () => {
      const res = await validate({
        assignments: [
          { matchId: 'm1', homeTeamId: 'A', awayTeamId: 'B', venueId: 'v1', refereeId: 'r1', start: `${DAY}T09:00:00.000Z`, end: `${DAY}T10:30:00.000Z` },
          { matchId: 'm2', homeTeamId: 'C', awayTeamId: 'D', venueId: 'v2', refereeId: 'r2', start: `${DAY}T09:00:00.000Z`, end: `${DAY}T10:30:00.000Z` },
        ],
      });
      expect(res.status).toBe(200);
      expect(res.body.valid).toBe(true);
      expect(res.body.violations).toHaveLength(0);
    });

    it('catches an overlapping referee drop', async () => {
      const res = await validate({
        assignments: [
          { matchId: 'm1', homeTeamId: 'A', awayTeamId: 'B', venueId: 'v1', refereeId: 'r1', start: `${DAY}T09:00:00.000Z`, end: `${DAY}T10:30:00.000Z` },
          { matchId: 'm2', homeTeamId: 'C', awayTeamId: 'D', venueId: 'v2', refereeId: 'r1', start: `${DAY}T10:00:00.000Z`, end: `${DAY}T11:30:00.000Z` },
        ],
      });
      expect(res.body.valid).toBe(false);
      expect(res.body.violations.map((v: { ruleId: string }) => v.ruleId)).toContain('referee-no-overlap');
    });
  });
});
