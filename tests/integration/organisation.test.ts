import { describe, it, expect, beforeEach } from 'vitest';
import supertest from 'supertest';
import app from '../../src/app';
import { getDatabase } from '../../src/config/database';
import { seedFootballMapper } from '../../src/modules/games/games.seed';
import { seedOrganisationPanel } from '../../src/modules/organisations/organisations.seed';

const request = supertest(app);

let adminToken: string;
let userToken: string;
let adminId: string;
let orgId: string;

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

  // The arena link in the org seed targets the football-mapper game, so seed it first.
  await seedFootballMapper({ id: adminId, name: 'Admin User' });
  await seedOrganisationPanel();

  const orgRes = await request.get('/api/organisation').set('Authorization', `Bearer ${adminToken}`);
  orgId = orgRes.body.id;
}

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

describe('Organisation panel v1', () => {
  beforeEach(async () => {
    const db = getDatabase();
    await db.exec('DELETE FROM staff');
    await db.exec('DELETE FROM squad_members');
    await db.exec('DELETE FROM career_history');
    await db.exec('DELETE FROM athlete_profiles');
    await db.exec('DELETE FROM clips');
    await db.exec('DELETE FROM mapped_events');
    await db.exec('DELETE FROM games');
    await db.exec('DELETE FROM organisations');
    await db.exec('DELETE FROM players');
    await db.exec('DELETE FROM teams');
    await db.exec('DELETE FROM history_logs');
    await db.exec('DELETE FROM config_requests');
    await db.exec('DELETE FROM configurations');
    await db.exec('DELETE FROM users');
    await setupTestData();
  });

  describe('GET /api/organisation', () => {
    it('returns the single seeded organisation', async () => {
      const res = await request.get('/api/organisation').set(auth(adminToken));
      expect(res.status).toBe(200);
      expect(res.body.name).toBe('FC Palm City');
      expect(res.body.type).toBe('Football Club');
      expect(res.body.createdAt).toMatch(/Z$/);
    });

    it('requires authentication', async () => {
      const res = await request.get('/api/organisation');
      expect(res.status).toBe(401);
    });
  });

  describe('GET /api/organisations/:id/squad', () => {
    it('returns squad members with denormalized athlete fields', async () => {
      const res = await request.get(`/api/organisations/${orgId}/squad`).set(auth(adminToken));
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(12);

      const elijah = res.body.find((m: { displayName: string }) => m.displayName === 'Elijah Stone');
      expect(elijah).toBeDefined();
      expect(elijah.position).toBe('Striker');
      expect(elijah.age).toBeGreaterThan(25);
      expect(elijah.agreementEnd).toBe('2027-06-30');
      expect(elijah).toHaveProperty('photoUrl');
    });

    it('sorts by name ascending by default and by position when asked', async () => {
      const byName = await request.get(`/api/organisations/${orgId}/squad`).set(auth(adminToken));
      const names = byName.body.map((m: { displayName: string }) => m.displayName);
      expect(names).toEqual([...names].sort());

      const byPos = await request
        .get(`/api/organisations/${orgId}/squad?sort=position:asc`)
        .set(auth(adminToken));
      const positions = byPos.body.map((m: { position: string }) => m.position);
      expect(positions).toEqual([...positions].sort());
    });

    it('404s for an unknown organisation', async () => {
      const res = await request.get('/api/organisations/does-not-exist/squad').set(auth(adminToken));
      expect(res.status).toBe(404);
    });
  });

  describe('POST /api/organisations/:id/squad', () => {
    it('adds a squad member (admin) and denormalizes on read', async () => {
      // Register a fresh user to add to the squad.
      await request.post('/api/auth/register').send({
        email: 'newbie@buzzer.dev',
        password: 'password123',
        name: 'New Bie',
      });
      const db = getDatabase();
      const newUserId = (
        await db.prepare("SELECT id FROM users WHERE email = 'newbie@buzzer.dev'").get<{ id: string }>()
      )!.id;

      const res = await request
        .post(`/api/organisations/${orgId}/squad`)
        .set(auth(adminToken))
        .send({ userId: newUserId, position: 'Substitute', agreementEnd: '2026-12-31' });

      expect(res.status).toBe(201);
      expect(res.body.userId).toBe(newUserId);
      expect(res.body.displayName).toBe('New Bie');
      expect(res.body.position).toBe('Substitute');
      expect(res.body.agreementEnd).toBe('2026-12-31');
      expect(res.body.age).toBeNull(); // no athlete profile yet
    });

    it('rejects a non-admin with 403', async () => {
      const res = await request
        .post(`/api/organisations/${orgId}/squad`)
        .set(auth(userToken))
        .send({ userId: adminId, position: 'Manager' });
      expect(res.status).toBe(403);
    });

    it('rejects an unknown userId with 400', async () => {
      const res = await request
        .post(`/api/organisations/${orgId}/squad`)
        .set(auth(adminToken))
        .send({ userId: 'no-such-user', position: 'Striker' });
      expect(res.status).toBe(400);
    });
  });

  describe('PATCH/DELETE /api/squad/:squadMemberId', () => {
    it('updates and deletes a squad member', async () => {
      const list = await request.get(`/api/organisations/${orgId}/squad`).set(auth(adminToken));
      const target = list.body[0];

      const patch = await request
        .patch(`/api/squad/${target.id}`)
        .set(auth(adminToken))
        .send({ position: 'Captain' });
      expect(patch.status).toBe(200);
      expect(patch.body.position).toBe('Captain');

      const del = await request.delete(`/api/squad/${target.id}`).set(auth(adminToken));
      expect(del.status).toBe(204);

      const after = await request.get(`/api/organisations/${orgId}/squad`).set(auth(adminToken));
      expect(after.body).toHaveLength(11);
    });

    it('rejects a non-admin delete with 403', async () => {
      const list = await request.get(`/api/organisations/${orgId}/squad`).set(auth(adminToken));
      const res = await request.delete(`/api/squad/${list.body[0].id}`).set(auth(userToken));
      expect(res.status).toBe(403);
    });
  });

  describe('GET /api/athletes/:userId', () => {
    it('returns the full profile, career history and awards for the rich athlete', async () => {
      const squad = await request.get(`/api/organisations/${orgId}/squad`).set(auth(adminToken));
      const elijah = squad.body.find((m: { displayName: string }) => m.displayName === 'Elijah Stone');

      const res = await request.get(`/api/athletes/${elijah.userId}`).set(auth(adminToken));
      expect(res.status).toBe(200);
      expect(res.body.displayName).toBe('Elijah Stone');
      expect(res.body.nationality).toBe('Mauritius');
      expect(res.body.heightCm).toBe(195);
      expect(res.body.weightKg).toBe(95);
      expect(res.body.caps).toBe(137);
      expect(res.body.isProfessional).toBe(true);
      expect(res.body.isVerified).toBe(true);
      expect(res.body.awards).toContain('Golden Boot 2024');
      expect(res.body.careerHistory.length).toBe(3);
      // Current club (end_date null) is flagged and listed first.
      expect(res.body.careerHistory[0].isCurrent).toBe(true);
      expect(res.body.careerHistory[0].clubName).toBe('FC Palm City');
      expect(res.body.participations).toEqual([]);
    });

    it('404s for a user without an athlete profile', async () => {
      const res = await request.get(`/api/athletes/${adminId}`).set(auth(adminToken));
      expect(res.status).toBe(404);
    });
  });

  describe('PATCH /api/athletes/:userId', () => {
    it('updates profile fields (admin) and rejects non-admin', async () => {
      const squad = await request.get(`/api/organisations/${orgId}/squad`).set(auth(adminToken));
      const elijah = squad.body.find((m: { displayName: string }) => m.displayName === 'Elijah Stone');

      const forbidden = await request
        .patch(`/api/athletes/${elijah.userId}`)
        .set(auth(userToken))
        .send({ caps: 140 });
      expect(forbidden.status).toBe(403);

      const res = await request
        .patch(`/api/athletes/${elijah.userId}`)
        .set(auth(adminToken))
        .send({ caps: 140, isVerified: false, awards: ['Golden Boot 2024', 'Golden Boot 2025'] });
      expect(res.status).toBe(200);
      expect(res.body.caps).toBe(140);
      expect(res.body.isVerified).toBe(false);
      expect(res.body.awards).toHaveLength(2);
    });
  });

  describe('GET /api/organisations/:id/staff', () => {
    it('returns a flat staff list including category', async () => {
      const res = await request.get(`/api/organisations/${orgId}/staff`).set(auth(adminToken));
      expect(res.status).toBe(200);
      expect(res.body.length).toBeGreaterThanOrEqual(5);
      const categories = new Set(res.body.map((s: { category: string }) => s.category));
      expect(categories.has('club_president')).toBe(true);
      expect(categories.has('executive_management')).toBe(true);
      expect(categories.has('operations_administration')).toBe(true);
    });
  });

  describe('POST /api/organisations/:id/staff', () => {
    it('adds a staff member (admin)', async () => {
      const res = await request
        .post(`/api/organisations/${orgId}/staff`)
        .set(auth(adminToken))
        .send({ name: 'Grace Lin', roleTitle: 'Physiotherapist', category: 'operations_administration', nationality: 'Singapore' });
      expect(res.status).toBe(201);
      expect(res.body.name).toBe('Grace Lin');
      expect(res.body.category).toBe('operations_administration');
    });

    it('rejects an unknown category with 400', async () => {
      const res = await request
        .post(`/api/organisations/${orgId}/staff`)
        .set(auth(adminToken))
        .send({ name: 'Bad Cat', roleTitle: 'Mystery', category: 'wizard' });
      expect(res.status).toBe(400);
    });
  });

  describe('PATCH/DELETE /api/staff/:staffId', () => {
    it('updates and deletes a staff member', async () => {
      const list = await request.get(`/api/organisations/${orgId}/staff`).set(auth(adminToken));
      const target = list.body[0];

      const patch = await request
        .patch(`/api/staff/${target.id}`)
        .set(auth(adminToken))
        .send({ roleTitle: 'Interim President' });
      expect(patch.status).toBe(200);
      expect(patch.body.roleTitle).toBe('Interim President');

      const del = await request.delete(`/api/staff/${target.id}`).set(auth(adminToken));
      expect(del.status).toBe(204);
    });
  });

  describe('GET /api/organisations/:id/arenas', () => {
    it('returns the org games via the games serializer', async () => {
      const res = await request.get(`/api/organisations/${orgId}/arenas`).set(auth(adminToken));
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(1);
      expect(res.body[0].slug).toBe('fc-palm-city-vs-riverside-rovers');
      expect(res.body[0].organisationId).toBe(orgId);
      expect(res.body[0].eventCount).toBe(4);
      expect(res.body[0].clipCount).toBe(2);
    });
  });
});
