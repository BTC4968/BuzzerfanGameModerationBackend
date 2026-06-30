import { describe, it, expect, beforeEach } from 'vitest';
import supertest from 'supertest';
import app from '../../src/app';
import { getDatabase } from '../../src/config/database';

const request = supertest(app);

let adminToken: string;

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
}

describe('History endpoints', () => {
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

  it('should record history with the actor when a configuration is created', async () => {
    const createRes = await request
      .post('/api/configurations')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        key: 'game_settings',
        configuration: JSON.stringify({ maxPlayers: 10 }),
        description: 'Game settings',
      });

    const res = await request
      .get(`/api/history/${createRes.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`);

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(1);
    expect(res.body[0].action).toBe('create');
    expect(res.body[0].actorId).toBeTruthy();
    expect(res.body[0].actorEmail).toBe('admin@buzzer.dev');
  });

  it('should record an approve entry with the reviewing actor', async () => {
    const createRes = await request
      .post('/api/configurations')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        key: 'game_settings',
        configuration: JSON.stringify({ maxPlayers: 10 }),
        description: 'Game settings',
      });

    await request
      .put(`/api/requests/${createRes.body.pendingRequestId}/approve`)
      .set('Authorization', `Bearer ${adminToken}`);

    const res = await request
      .get(`/api/history/${createRes.body.id}`)
      .set('Authorization', `Bearer ${adminToken}`);

    const approveEntry = res.body.find((e: { action: string }) => e.action === 'approve');
    expect(approveEntry).toBeTruthy();
    expect(approveEntry.actorEmail).toBe('admin@buzzer.dev');
  });
});
