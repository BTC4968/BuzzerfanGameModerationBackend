import { describe, it, expect, beforeEach } from 'vitest';
import supertest from 'supertest';
import app from '../../src/app';
import { getDatabase } from '../../src/config/database';
import { seedFootballMapper } from '../../src/modules/games/games.seed';

const request = supertest(app);

let adminToken: string;
let userToken: string;
let gameId: string;
let homeTeamId: string;
let homePlayerId: string;
let awayTeamId: string;

async function setupTestData() {
  await request.post('/api/auth/register').send({
    email: 'admin@buzzer.dev',
    password: 'password123',
    name: 'Admin User',
  });
  const db = getDatabase();
  await db.prepare("UPDATE users SET role = 'admin' WHERE email = 'admin@buzzer.dev'").run();
  const admin = (await db.prepare("SELECT id FROM users WHERE email = 'admin@buzzer.dev'").get<{ id: string }>())!;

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

  await seedFootballMapper({ id: admin.id, name: 'Admin User' });

  const listRes = await request.get('/api/games').set('Authorization', `Bearer ${adminToken}`);
  gameId = listRes.body.data.find(
    (g: { slug: string }) => g.slug === 'fc-palm-city-vs-riverside-rovers',
  ).id;

  const lineups = await request
    .get(`/api/games/${gameId}/lineups`)
    .set('Authorization', `Bearer ${adminToken}`);
  homeTeamId = lineups.body.home.id;
  homePlayerId = lineups.body.home.players[0].id;
  awayTeamId = lineups.body.away.id;
}

describe('Football Game Mapper V2', () => {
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

  describe('GET /api/games', () => {
    it('returns paginated games with event and clip counts', async () => {
      const res = await request.get('/api/games').set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
      // The seed creates the Palm City fixture plus five filler demo games.
      expect(res.body.data).toHaveLength(6);
      expect(res.body.total).toBe(6);
      expect(res.body.page).toBe(1);
      const palm = res.body.data.find(
        (g: { slug: string }) => g.slug === 'fc-palm-city-vs-riverside-rovers',
      );
      expect(palm.eventCount).toBe(4);
      expect(palm.clipCount).toBe(2);
      expect(palm.scheduledAt).toMatch(/Z$/);
    });

    it('filters by search term', async () => {
      const res = await request
        .get('/api/games?search=riverside')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.body.data).toHaveLength(1);

      const none = await request
        .get('/api/games?search=nonexistent')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(none.body.data).toHaveLength(0);
    });
  });

  describe('GET /api/games/:id/lineups', () => {
    it('returns both teams with their players', async () => {
      const res = await request
        .get(`/api/games/${gameId}/lineups`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
      expect(res.body.home.name).toBe('FC Palm City');
      expect(res.body.home.players).toHaveLength(15);
      expect(res.body.away.name).toBe('Riverside Rovers');
      expect(res.body.away.players).toHaveLength(15);
      expect(res.body.home.players[0]).toHaveProperty('squadNumber');
      expect(res.body.home.players[0]).toHaveProperty('displayName');
    });
  });

  describe('POST /api/games', () => {
    it('creates a game as admin', async () => {
      const res = await request
        .post('/api/games')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: 'Cup Final',
          slug: 'cup-final',
          homeTeamId,
          awayTeamId,
          scheduledAt: '2026-06-10T19:00:00.000Z',
          videoUrl: 'https://www.youtube.com/watch?v=cup-final',
          durationSec: 6000,
        });
      expect(res.status).toBe(201);
      expect(res.body.status).toBe('in_queue');
      expect(res.body.eventCount).toBe(0);
      expect(res.body.createdAt).toMatch(/Z$/);
      expect(res.body.scheduledAt).toMatch(/Z$/);
    });

    it('rejects a non-admin with 403', async () => {
      const res = await request
        .post('/api/games')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          title: 'Cup Final',
          slug: 'cup-final-2',
          homeTeamId,
          awayTeamId,
          scheduledAt: '2026-06-10T19:00:00.000Z',
          videoUrl: 'https://www.youtube.com/watch?v=x',
        });
      expect(res.status).toBe(403);
    });

    it('rejects a duplicate slug with 409', async () => {
      const res = await request
        .post('/api/games')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          title: 'Dup',
          slug: 'fc-palm-city-vs-riverside-rovers',
          homeTeamId,
          awayTeamId,
          scheduledAt: '2026-06-10T19:00:00.000Z',
          videoUrl: 'https://www.youtube.com/watch?v=x',
        });
      expect(res.status).toBe(409);
      expect(res.body.message).toBe('A game with this slug already exists.');
    });

    it('flips status via PATCH', async () => {
      const res = await request
        .patch(`/api/games/${gameId}`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ status: 'done' });
      expect(res.status).toBe(200);
      expect(res.body.status).toBe('done');
    });
  });

  describe('GET /api/games/:id/events', () => {
    it('returns events sorted by timestamp ascending by default', async () => {
      const res = await request
        .get(`/api/games/${gameId}/events`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(4);
      expect(res.body[0].videoTimestampSec).toBe(1663);
      expect(res.body[0].playerDisplayName).toBe('Kevin De Bruyne');
      expect(res.body[0].teamName).toBe('FC Palm City');
    });

    it('filters by action', async () => {
      const res = await request
        .get(`/api/games/${gameId}/events?action=shot`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.body).toHaveLength(2);
      expect(res.body.every((e: { action: string }) => e.action === 'shot')).toBe(true);
    });

    it('rejects an unknown enum filter with 400', async () => {
      const res = await request
        .get(`/api/games/${gameId}/events?action=bogus`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(400);
      expect(typeof res.body.message).toBe('string');
    });
  });

  describe('POST /api/games/:id/events', () => {
    const validBody = () => ({
      videoTimestampSec: 1935,
      half: 'first',
      teamId: homeTeamId,
      playerId: homePlayerId,
      action: 'pass',
      outcome: 'complete',
      intensity: 'medium',
      zone: 'C4',
    });

    it('creates an event, stamping mappedBy from auth', async () => {
      const res = await request
        .post(`/api/games/${gameId}/events`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send(validBody());
      expect(res.status).toBe(201);
      expect(res.body.mappedByName).toBe('Admin User');
      expect(res.body.zone).toBe('C4');
      expect(res.body.createdAt).toMatch(/Z$/);
    });

    it('ignores a client-supplied mappedByName', async () => {
      const res = await request
        .post(`/api/games/${gameId}/events`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ ...validBody(), mappedByName: 'Hacker' });
      expect(res.status).toBe(201);
      expect(res.body.mappedByName).toBe('Regular User');
    });

    it('rejects an invalid zone with 400', async () => {
      const res = await request
        .post(`/api/games/${gameId}/events`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ ...validBody(), zone: 'Z9' });
      expect(res.status).toBe(400);
    });

    it('rejects a team not in the game with 400', async () => {
      const res = await request
        .post(`/api/games/${gameId}/events`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ ...validBody(), teamId: 'not-a-team' });
      expect(res.status).toBe(400);
    });

    it('rejects a player not on the team with 400', async () => {
      const lineups = await request
        .get(`/api/games/${gameId}/lineups`)
        .set('Authorization', `Bearer ${adminToken}`);
      const awayPlayerId = lineups.body.away.players[0].id;
      const res = await request
        .post(`/api/games/${gameId}/events`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ ...validBody(), playerId: awayPlayerId });
      expect(res.status).toBe(400);
    });
  });

  describe('PATCH/DELETE /api/events/:eventId', () => {
    it('updates and deletes an event', async () => {
      const list = await request
        .get(`/api/games/${gameId}/events`)
        .set('Authorization', `Bearer ${adminToken}`);
      const eventId = list.body[0].id;

      const patch = await request
        .patch(`/api/events/${eventId}`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ outcome: 'incomplete' });
      expect(patch.status).toBe(200);
      expect(patch.body.outcome).toBe('incomplete');

      const del = await request
        .delete(`/api/events/${eventId}`)
        .set('Authorization', `Bearer ${userToken}`);
      expect(del.status).toBe(204);

      const after = await request
        .get(`/api/games/${gameId}/events`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(after.body).toHaveLength(3);
    });
  });

  describe('GET /api/games/:id/events/export', () => {
    it('returns a CSV attachment respecting filters', async () => {
      const res = await request
        .get(`/api/games/${gameId}/events/export`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toContain('text/csv');
      expect(res.headers['content-disposition']).toContain('attachment');
      expect(res.text).toContain('Time,Half,Team,Player,Action,Outcome,Intensity,Zone,Mapped By,Created At');
      expect(res.text).toContain('Kevin De Bruyne');
      // 27:43 -> 1663s formats as 27:43.
      expect(res.text).toContain('27:43');
    });
  });

  describe('Clips', () => {
    it('lists seeded clips', async () => {
      const res = await request
        .get(`/api/games/${gameId}/clips`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(2);
    });

    it('creates a clip, stamping clippedBy from auth', async () => {
      const res = await request
        .post(`/api/games/${gameId}/clips`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ startSec: 100, endSec: 140, title: 'Nice move', comment: 'great play' });
      expect(res.status).toBe(201);
      expect(res.body.clippedByName).toBe('Regular User');
      expect(res.body.startSec).toBe(100);
      expect(res.body.createdAt).toMatch(/Z$/);
    });

    it('rejects endSec <= startSec with 400', async () => {
      const res = await request
        .post(`/api/games/${gameId}/clips`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ startSec: 200, endSec: 150, title: 'Bad span' });
      expect(res.status).toBe(400);
    });

    it('rejects a span beyond the game duration with 400', async () => {
      const res = await request
        .post(`/api/games/${gameId}/clips`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ startSec: 100, endSec: 99999, title: 'Too long' });
      expect(res.status).toBe(400);
    });

    it('updates and deletes a clip', async () => {
      const created = await request
        .post(`/api/games/${gameId}/clips`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ startSec: 100, endSec: 140, title: 'Temp' });
      const clipId = created.body.id;

      const patch = await request
        .patch(`/api/clips/${clipId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ title: 'Renamed' });
      expect(patch.status).toBe(200);
      expect(patch.body.title).toBe('Renamed');

      const del = await request
        .delete(`/api/clips/${clipId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(del.status).toBe(204);
    });
  });
});
