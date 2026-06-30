import { describe, it, expect } from 'vitest';
import supertest from 'supertest';
import app from '../../src/app';

const request = supertest(app);

describe('i18n endpoints', () => {
  describe('GET /api/i18n', () => {
    it('lists the five supported languages plus en and excludes sr', async () => {
      const res = await request.get('/api/i18n');

      expect(res.status).toBe(200);
      expect(res.body.languages).toEqual(['en', 'de', 'fr', 'es', 'it', 'hi']);
      expect(res.body.languages).not.toContain('sr');
    });
  });

  describe('GET /api/i18n/:lang', () => {
    it('serves a bundle for each new language with the expected shape', async () => {
      for (const lang of ['de', 'fr', 'es', 'it', 'hi']) {
        const res = await request.get(`/api/i18n/${lang}`);

        expect(res.status).toBe(200);
        expect(res.body.lang).toBe(lang);
        expect(typeof res.body.strings).toBe('object');
      }
    });

    it('falls back to en for an unsupported language, including the dropped sr', async () => {
      const res = await request.get('/api/i18n/sr');

      expect(res.status).toBe(200);
      expect(res.body.lang).toBe('en');
    });
  });
});
