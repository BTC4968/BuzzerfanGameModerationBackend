import { describe, it, expect, beforeEach } from 'vitest';
import supertest from 'supertest';
import app from '../../src/app';
import { getDatabase } from '../../src/config/database';

const request = supertest(app);

let adminToken: string;
let userToken: string;

async function setupTestData() {
  await request.post('/api/auth/register').send({
    email: 'admin@buzzer.dev',
    password: 'password123',
    name: 'Admin User',
  });
  const db = getDatabase();
  await db.prepare("UPDATE users SET role = 'admin' WHERE email = 'admin@buzzer.dev'").run();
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

describe('Configurations endpoints', () => {
  beforeEach(async () => {
    const db = getDatabase();
    await db.exec('DELETE FROM history_logs');
    await db.exec('DELETE FROM config_requests');
    await db.exec('DELETE FROM configurations');
    await db.exec('DELETE FROM squad_members');
    await db.exec('DELETE FROM career_history');
    await db.exec('DELETE FROM athlete_profiles');
    await db.exec('DELETE FROM users');
    await setupTestData();
  });

  describe('POST /api/configurations', () => {
    it('should create a draft configuration and a pending create request', async () => {
      const res = await request
        .post('/api/configurations')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          key: 'game_settings',
          configuration: JSON.stringify({ maxPlayers: 10 }),
          description: 'Game settings',
        });

      expect(res.status).toBe(201);
      expect(res.body.key).toBe('game_settings');
      expect(res.body.configuration).toBe(JSON.stringify({ maxPlayers: 10 }));
      expect(res.body.available).toBe(false);
      expect(res.body.hasPendingRequest).toBe(true);
      expect(res.body.pendingRequestId).toBeTruthy();
      // Timestamps must be fully-qualified ISO 8601 in UTC (Z suffix).
      expect(res.body.createdAt).toMatch(/Z$/);
      expect(res.body.updatedAt).toMatch(/Z$/);
      expect(new Date(res.body.createdAt).toISOString()).toBe(res.body.createdAt);

      const reqRes = await request
        .get(`/api/requests/${res.body.pendingRequestId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(reqRes.body.type).toBe('create');
      expect(reqRes.body.previousValue).toBeNull();
      expect(reqRes.body.status).toBe('pending');
    });

    it('should allow a non-admin to create a draft configuration', async () => {
      const res = await request
        .post('/api/configurations')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          key: 'game_settings',
          configuration: JSON.stringify({ maxPlayers: 10 }),
          description: 'Game settings',
        });

      expect(res.status).toBe(201);
      expect(res.body.available).toBe(false);
    });

    it('should reject an invalid key with 400 and a readable message', async () => {
      const res = await request
        .post('/api/configurations')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          key: 'Game Settings!',
          configuration: JSON.stringify({ maxPlayers: 10 }),
        });

      expect(res.status).toBe(400);
      expect(typeof res.body.message).toBe('string');
      expect(res.body.message.length).toBeGreaterThan(0);
    });

    it('should reject a duplicate key with 409 and the exact message', async () => {
      await request
        .post('/api/configurations')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          key: 'game_settings',
          configuration: JSON.stringify({ maxPlayers: 10 }),
        });

      const res = await request
        .post('/api/configurations')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          key: 'game_settings',
          configuration: JSON.stringify({ maxPlayers: 20 }),
        });

      expect(res.status).toBe(409);
      expect(res.body.message).toBe('A configuration with this key already exists.');
    });
  });

  describe('GET /api/configurations', () => {
    it('should list configurations', async () => {
      await request
        .post('/api/configurations')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          key: 'game_settings',
          configuration: JSON.stringify({ maxPlayers: 10 }),
          description: 'Game settings',
        });

      const res = await request
        .get('/api/configurations')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(1);
    });
  });

  describe('PUT /api/configurations/:id', () => {
    it('should emit an update request without changing the live value', async () => {
      const createRes = await request
        .post('/api/configurations')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          key: 'game_settings',
          configuration: JSON.stringify({ maxPlayers: 10 }),
          description: 'Game settings',
        });

      // Approve the create request so the config is live and available.
      await request
        .put(`/api/requests/${createRes.body.pendingRequestId}/approve`)
        .set('Authorization', `Bearer ${adminToken}`);

      const putRes = await request
        .put(`/api/configurations/${createRes.body.id}`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({ configuration: JSON.stringify({ maxPlayers: 50 }) });

      expect(putRes.status).toBe(200);
      // Live value is unchanged; a pending update request now exists.
      expect(putRes.body.configuration).toBe(JSON.stringify({ maxPlayers: 10 }));
      expect(putRes.body.available).toBe(true);
      expect(putRes.body.hasPendingRequest).toBe(true);
      expect(putRes.body.pendingRequestId).toBeTruthy();
    });
  });
});
