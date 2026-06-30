import { describe, it, expect, beforeEach } from 'vitest';
import supertest from 'supertest';
import app from '../../src/app';
import { getDatabase } from '../../src/config/database';

const request = supertest(app);

describe('Auth endpoints', () => {
  beforeEach(async () => {
    const db = getDatabase();
    await db.exec('DELETE FROM history_logs');
    await db.exec('DELETE FROM config_requests');
    await db.exec('DELETE FROM configurations');
    await db.exec('DELETE FROM squad_members');
    await db.exec('DELETE FROM career_history');
    await db.exec('DELETE FROM athlete_profiles');
    await db.exec('DELETE FROM users');
  });

  describe('POST /api/auth/register', () => {
    it('should register a new user', async () => {
      const res = await request.post('/api/auth/register').send({
        email: 'test@buzzer.dev',
        password: 'password123',
        name: 'Test User',
      });

      expect(res.status).toBe(201);
      expect(res.body.user.email).toBe('test@buzzer.dev');
      expect(res.body.user.name).toBe('Test User');
      expect(res.body.user.role).toBe('regular user');
      expect(res.body.token).toBeDefined();
      expect(res.body.user.password).toBeUndefined();
    });

    it('should ignore role in request body', async () => {
      const res = await request.post('/api/auth/register').send({
        email: 'admin@buzzer.dev',
        password: 'password123',
        name: 'Admin User',
        role: 'admin',
      });

      expect(res.status).toBe(201);
      expect(res.body.user.role).toBe('regular user');
    });

    it('should reject duplicate email', async () => {
      await request.post('/api/auth/register').send({
        email: 'test@buzzer.dev',
        password: 'password123',
        name: 'Test User',
      });

      const res = await request.post('/api/auth/register').send({
        email: 'test@buzzer.dev',
        password: 'password456',
        name: 'Another User',
      });

      expect(res.status).toBe(409);
    });

    it('should reject missing fields', async () => {
      const res = await request.post('/api/auth/register').send({
        email: 'test@buzzer.dev',
      });

      expect(res.status).toBe(400);
    });
  });

  describe('POST /api/auth/login', () => {
    beforeEach(async () => {
      await request.post('/api/auth/register').send({
        email: 'test@buzzer.dev',
        password: 'password123',
        name: 'Test User',
      });
    });

    it('should login with valid credentials', async () => {
      const res = await request.post('/api/auth/login').send({
        email: 'test@buzzer.dev',
        password: 'password123',
      });

      expect(res.status).toBe(200);
      expect(res.body.token).toBeDefined();
      expect(res.body.user.email).toBe('test@buzzer.dev');
    });

    it('should reject invalid password', async () => {
      const res = await request.post('/api/auth/login').send({
        email: 'test@buzzer.dev',
        password: 'wrongpassword',
      });

      expect(res.status).toBe(401);
    });

    it('should reject non-existent email', async () => {
      const res = await request.post('/api/auth/login').send({
        email: 'nonexistent@buzzer.dev',
        password: 'password123',
      });

      expect(res.status).toBe(401);
    });
  });

  describe('GET /api/auth/me', () => {
    it('should return current user info', async () => {
      const registerRes = await request.post('/api/auth/register').send({
        email: 'test@buzzer.dev',
        password: 'password123',
        name: 'Test User',
      });

      const res = await request
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${registerRes.body.token}`);

      expect(res.status).toBe(200);
      expect(res.body.email).toBe('test@buzzer.dev');
      expect(res.body.name).toBe('Test User');
    });

    it('should reject requests without token', async () => {
      const res = await request.get('/api/auth/me');
      expect(res.status).toBe(401);
    });

    it('should reject invalid token', async () => {
      const res = await request
        .get('/api/auth/me')
        .set('Authorization', 'Bearer invalid-token');

      expect(res.status).toBe(401);
    });
  });

  describe('Session survival across an ephemeral DB reset', () => {
    it('rehydrates the user from the token so /me does not force a relogin', async () => {
      const registerRes = await request.post('/api/auth/register').send({
        email: 'reset@buzzer.dev',
        password: 'password123',
        name: 'Reset User',
      });
      const token = registerRes.body.token;

      // Simulate a cold-start /tmp reset wiping the runtime-created account
      // while the already-issued token stays valid.
      await getDatabase().exec('DELETE FROM users');

      const res = await request
        .get('/api/auth/me')
        .set('Authorization', `Bearer ${token}`);

      expect(res.status).toBe(200);
      expect(res.body.email).toBe('reset@buzzer.dev');
      expect(res.body.role).toBe('regular user');

      // The row is materialised back from the trusted token claims, so the
      // created_by / requested_by foreign keys can resolve again.
      const restored = await getDatabase()
        .prepare('SELECT role FROM users WHERE email = ?')
        .get<{ role: string }>('reset@buzzer.dev');
      expect(restored?.role).toBe('regular user');
    });
  });
});
