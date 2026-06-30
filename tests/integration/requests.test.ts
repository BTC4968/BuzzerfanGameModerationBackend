import { describe, it, expect, beforeEach } from 'vitest';
import supertest from 'supertest';
import app from '../../src/app';
import { getDatabase } from '../../src/config/database';

const request = supertest(app);

let adminToken: string;
let userToken: string;
let configId: string;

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

  // Create the config and approve its create request so it is live and available
  // with no pending request, ready for update-request tests.
  const configRes = await request
    .post('/api/configurations')
    .set('Authorization', `Bearer ${adminToken}`)
    .send({
      key: 'game_settings',
      configuration: JSON.stringify({ maxPlayers: 10 }),
      description: 'Game settings',
    });
  configId = configRes.body.id;
  await request
    .put(`/api/requests/${configRes.body.pendingRequestId}/approve`)
    .set('Authorization', `Bearer ${adminToken}`);
}

describe('Requests endpoints', () => {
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

  describe('POST /api/requests', () => {
    it('should create an update request with a value snapshot', async () => {
      const res = await request
        .post('/api/requests')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          configurationId: configId,
          configuration: JSON.stringify({ maxPlayers: 20 }),
          description: 'Increase player limit',
        });

      expect(res.status).toBe(201);
      expect(res.body.type).toBe('update');
      expect(res.body.status).toBe('pending');
      expect(res.body.configurationId).toBe(configId);
      expect(res.body.newValue).toBe(JSON.stringify({ maxPlayers: 20 }));
      expect(res.body.newNote).toBe('Increase player limit');
      expect(res.body.previousValue).toBe(JSON.stringify({ maxPlayers: 10 }));
      expect(res.body.previousNote).toBe('Game settings');
      expect(res.body.requestedBy).toBe('user@buzzer.dev');
      expect(res.body.reviewedBy).toBeNull();
    });

    it('should reject request for non-existent config', async () => {
      const res = await request
        .post('/api/requests')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          configurationId: 'non-existent-id',
          configuration: JSON.stringify({ maxPlayers: 20 }),
        });

      expect(res.status).toBe(404);
    });

    it('should return 409 when a pending request already exists for the config', async () => {
      await request
        .post('/api/requests')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          configurationId: configId,
          configuration: JSON.stringify({ maxPlayers: 20 }),
        });

      const res = await request
        .post('/api/requests')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          configurationId: configId,
          configuration: JSON.stringify({ maxPlayers: 30 }),
        });

      expect(res.status).toBe(409);
    });
  });

  describe('PUT /api/requests/:id/approve', () => {
    it('should approve a request, apply the value, and flip available', async () => {
      const createRes = await request
        .post('/api/requests')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          configurationId: configId,
          configuration: JSON.stringify({ maxPlayers: 20 }),
        });

      const res = await request
        .put(`/api/requests/${createRes.body.id}/approve`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('approved');
      expect(res.body.reviewedBy).toBe('admin@buzzer.dev');

      const configRes = await request
        .get(`/api/configurations/${configId}`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(JSON.parse(configRes.body.configuration)).toEqual({ maxPlayers: 20 });
      expect(configRes.body.available).toBe(true);
      expect(configRes.body.hasPendingRequest).toBe(false);
      expect(configRes.body.pendingRequestId).toBeNull();
    });

    it('should return 409 when the request is no longer pending', async () => {
      const createRes = await request
        .post('/api/requests')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          configurationId: configId,
          configuration: JSON.stringify({ maxPlayers: 20 }),
        });

      await request
        .put(`/api/requests/${createRes.body.id}/approve`)
        .set('Authorization', `Bearer ${adminToken}`);

      const res = await request
        .put(`/api/requests/${createRes.body.id}/approve`)
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(409);
    });

    it('should reject approval by non-admin', async () => {
      const createRes = await request
        .post('/api/requests')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          configurationId: configId,
          configuration: JSON.stringify({ maxPlayers: 20 }),
        });

      const res = await request
        .put(`/api/requests/${createRes.body.id}/approve`)
        .set('Authorization', `Bearer ${userToken}`);

      expect(res.status).toBe(403);
    });
  });

  describe('PUT /api/requests/:id/reject', () => {
    it('should reject a request with a reason and leave the live value untouched', async () => {
      const createRes = await request
        .post('/api/requests')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          configurationId: configId,
          configuration: JSON.stringify({ maxPlayers: 20 }),
        });

      const res = await request
        .put(`/api/requests/${createRes.body.id}/reject`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ reason: 'Too many players would cause performance issues' });

      expect(res.status).toBe(200);
      expect(res.body.status).toBe('rejected');
      expect(res.body.rejectionReason).toBe('Too many players would cause performance issues');
      expect(res.body.reviewedBy).toBe('admin@buzzer.dev');

      const configRes = await request
        .get(`/api/configurations/${configId}`)
        .set('Authorization', `Bearer ${adminToken}`);
      expect(JSON.parse(configRes.body.configuration)).toEqual({ maxPlayers: 10 });
      expect(configRes.body.hasPendingRequest).toBe(false);
    });

    it('should require a rejection reason', async () => {
      const createRes = await request
        .post('/api/requests')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          configurationId: configId,
          configuration: JSON.stringify({ maxPlayers: 20 }),
        });

      const res = await request
        .put(`/api/requests/${createRes.body.id}/reject`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({});

      expect(res.status).toBe(400);
    });
  });

  describe('GET /api/requests', () => {
    it('should list all requests', async () => {
      await request
        .post('/api/requests')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          configurationId: configId,
          configuration: JSON.stringify({ maxPlayers: 20 }),
        });

      const res = await request
        .get('/api/requests')
        .set('Authorization', `Bearer ${adminToken}`);

      expect(res.status).toBe(200);
      // One approved create request (from setup) + one pending update request.
      expect(res.body).toHaveLength(2);
    });

    it('should filter requests by status', async () => {
      const createRes = await request
        .post('/api/requests')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          configurationId: configId,
          configuration: JSON.stringify({ maxPlayers: 20 }),
        });

      const pendingRes = await request
        .get('/api/requests?status=pending')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(pendingRes.body).toHaveLength(1);

      await request
        .put(`/api/requests/${createRes.body.id}/approve`)
        .set('Authorization', `Bearer ${adminToken}`);

      const pendingAfter = await request
        .get('/api/requests?status=pending')
        .set('Authorization', `Bearer ${adminToken}`);
      expect(pendingAfter.body).toHaveLength(0);

      const approvedRes = await request
        .get('/api/requests?status=approved')
        .set('Authorization', `Bearer ${adminToken}`);
      // The setup create request + this approved update request.
      expect(approvedRes.body).toHaveLength(2);
    });
  });
});
