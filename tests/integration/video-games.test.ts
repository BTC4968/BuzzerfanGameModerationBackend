import { describe, it, expect } from 'vitest';
import { promises as fs } from 'fs';
import type { IncomingMessage } from 'http';
import path from 'path';
import supertest from 'supertest';
import AdmZip from 'adm-zip';
import app from '../../src/app';

const request = supertest(app);

async function token(): Promise<string> {
  await request.post('/api/auth/register').send({ email: 'vg@buzzer.dev', password: 'password123', name: 'VG' });
  const res = await request.post('/api/auth/login').send({ email: 'vg@buzzer.dev', password: 'password123' });
  return res.body.token;
}

// A minimal but realistic export: entry doc, an ES module, a tiny wasm.
function sampleZip(prefix = ''): Buffer {
  const zip = new AdmZip();
  zip.addFile(`${prefix}index.html`, Buffer.from('<!doctype html><script type="module" src="scripts/main.js"></script>'));
  zip.addFile(`${prefix}scripts/main.js`, Buffer.from('export const x = 1;'));
  zip.addFile(`${prefix}opus.wasm`, Buffer.from([0x00, 0x61, 0x73, 0x6d]));
  return zip.toBuffer();
}

function gameRoot(gameId: string): string {
  return path.join(process.env.STORAGE_DIR!, 'games', gameId);
}

// supertest JSON-parses the body by default; collect the raw bytes instead so a
// binary download can be compared exactly. superagent types the parser's response
// as its own Response (no stream methods), but at runtime it is the node
// http.IncomingMessage, so accept it loosely and read it as a stream.
function binaryParser(res: unknown, cb: (err: Error | null, body: Buffer) => void): void {
  const stream = res as IncomingMessage;
  const chunks: Buffer[] = [];
  stream.on('data', (c: Buffer) => chunks.push(c));
  stream.on('end', () => cb(null, Buffer.concat(chunks)));
}

describe('video-games upload', () => {
  it('requires authentication', async () => {
    const res = await request.post('/api/video-games').attach('file', sampleZip(), 'g.zip');
    expect(res.status).toBe(401);
  });

  it('uploads, extracts to the game root, and returns a ready link', async () => {
    const res = await request
      .post('/api/video-games')
      .set('Authorization', `Bearer ${await token()}`)
      .attach('file', sampleZip(), 'brain-test.zip');

    expect(res.status).toBe(201);
    expect(res.body.status).toBe('ready');
    expect(res.body.fileCount).toBe(3);
    expect(res.body.playableUrl).toBe(`http://localhost:3000/games/${res.body.gameId}/index.html`);

    const root = gameRoot(res.body.gameId);
    expect(await fs.readFile(path.join(root, 'index.html'), 'utf8')).toContain('<!doctype html>');
    expect((await fs.stat(path.join(root, 'scripts/main.js'))).isFile()).toBe(true);
  });

  it('serves the entry as inline html, not a download', async () => {
    const res = await request
      .post('/api/video-games')
      .set('Authorization', `Bearer ${await token()}`)
      .attach('file', sampleZip(), 'g.zip');
    const played = await request.get(`/games/${res.body.gameId}/index.html`);
    expect(played.status).toBe(200);
    expect(played.headers['content-type']).toContain('text/html');
    expect(played.headers['content-disposition']).toBeUndefined();
    const js = await request.get(`/games/${res.body.gameId}/scripts/main.js`);
    expect(js.status).toBe(200);
    expect(js.headers['content-type']).toContain('javascript');
  });

  it('strips a single wrapping top-level folder', async () => {
    const res = await request
      .post('/api/video-games')
      .set('Authorization', `Bearer ${await token()}`)
      .attach('file', sampleZip('Brain Test/'), 'wrapped.zip');

    expect(res.status).toBe(201);
    const root = gameRoot(res.body.gameId);
    expect((await fs.stat(path.join(root, 'index.html'))).isFile()).toBe(true);
    expect((await fs.stat(path.join(root, 'scripts/main.js'))).isFile()).toBe(true);
  });

  it('never writes files outside the game directory', async () => {
    const zip = new AdmZip();
    zip.addFile('index.html', Buffer.from('<!doctype html>'));
    zip.addFile('../escape.txt', Buffer.from('pwned'));
    const res = await request
      .post('/api/video-games')
      .set('Authorization', `Bearer ${await token()}`)
      .attach('file', zip.toBuffer(), 'evil.zip');

    expect(res.status).toBe(201);
    // The entry must not have escaped to the games/ parent, regardless of whether
    // the zip lib normalized it or our path guard rejected it.
    const root = gameRoot(res.body.gameId);
    await expect(fs.stat(path.join(path.dirname(root), 'escape.txt'))).rejects.toThrow();
  });

  it('lists and reads back uploaded games', async () => {
    const t = await token();
    const up = await request.post('/api/video-games').set('Authorization', `Bearer ${t}`).attach('file', sampleZip(), 'g.zip');
    const list = await request.get('/api/video-games').set('Authorization', `Bearer ${t}`);
    expect(Array.isArray(list.body.data)).toBe(true);
    expect(list.body).toMatchObject({ page: 1, pageSize: 20 });
    expect(list.body.total).toBeGreaterThanOrEqual(1);
    expect(list.body.data.some((g: { gameId: string }) => g.gameId === up.body.gameId)).toBe(true);
    const one = await request.get(`/api/video-games/${up.body.gameId}`).set('Authorization', `Bearer ${t}`);
    expect(one.body.gameId).toBe(up.body.gameId);
  });

  it('paginates the list with the standard envelope', async () => {
    const t = await token();
    await request.post('/api/video-games').set('Authorization', `Bearer ${t}`).attach('file', sampleZip(), 'a.zip');
    await request.post('/api/video-games').set('Authorization', `Bearer ${t}`).attach('file', sampleZip(), 'b.zip');

    const res = await request.get('/api/video-games?page=1&pageSize=1').set('Authorization', `Bearer ${t}`);
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(1);
    expect(res.body.pageSize).toBe(1);
    expect(res.body.total).toBeGreaterThanOrEqual(2);
    expect(res.body.totalPages).toBe(Math.ceil(res.body.total / 1));
  });

  it('keeps the original zip retrievable after extraction', async () => {
    const t = await token();
    const zip = sampleZip();
    const up = await request.post('/api/video-games').set('Authorization', `Bearer ${t}`).attach('file', zip, 'brain-test.zip');

    const res = await request.get(`/api/video-games/${up.body.gameId}/original`).set('Authorization', `Bearer ${t}`).buffer().parse(binaryParser);
    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toContain('brain-test.zip');
    // The retrieved archive is byte-identical to what was uploaded.
    expect(Buffer.compare(res.body, zip)).toBe(0);
  });

  it('requires auth to retrieve the original', async () => {
    const res = await request.get('/api/video-games/whatever/original');
    expect(res.status).toBe(401);
  });

  it('404s the original of an unknown game', async () => {
    const res = await request.get('/api/video-games/nope/original').set('Authorization', `Bearer ${await token()}`);
    expect(res.status).toBe(404);
  });

  it('deletes a game and purges its files and original', async () => {
    const t = await token();
    const up = await request.post('/api/video-games').set('Authorization', `Bearer ${t}`).attach('file', sampleZip(), 'g.zip');
    const root = gameRoot(up.body.gameId);
    expect((await fs.stat(path.join(root, 'index.html'))).isFile()).toBe(true);
    const original = path.join(process.env.STORAGE_DIR!, 'originals', `${up.body.gameId}.zip`);
    expect((await fs.stat(original)).isFile()).toBe(true);

    const del = await request.delete(`/api/video-games/${up.body.gameId}`).set('Authorization', `Bearer ${t}`);
    expect(del.status).toBe(204);

    await expect(fs.stat(root)).rejects.toThrow(); // bundle purged
    await expect(fs.stat(original)).rejects.toThrow(); // original purged
    const after = await request.get(`/api/video-games/${up.body.gameId}`).set('Authorization', `Bearer ${t}`);
    expect(after.status).toBe(404); // row gone
  });

  it('404s deleting an unknown game', async () => {
    const res = await request.delete('/api/video-games/nope').set('Authorization', `Bearer ${await token()}`);
    expect(res.status).toBe(404);
  });

  it('rejects a zip that exceeds the extracted file-count cap', async () => {
    const zip = new AdmZip();
    zip.addFile('index.html', Buffer.from('<!doctype html>'));
    for (let i = 0; i < 2001; i++) zip.addFile(`f${i}.txt`, Buffer.from('x'));
    const res = await request.post('/api/video-games').set('Authorization', `Bearer ${await token()}`).attach('file', zip.toBuffer(), 'many.zip');
    expect(res.status).toBe(400);
  });

  it('rejects a zip with a single file over the per-file size cap', async () => {
    // ~60MB single entry: under the 250MB total cap but over the 50MB per-file cap.
    const zip = new AdmZip();
    zip.addFile('index.html', Buffer.from('<!doctype html>'));
    zip.addFile('huge.bin', Buffer.alloc(60 * 1024 * 1024));
    const res = await request.post('/api/video-games').set('Authorization', `Bearer ${await token()}`).attach('file', zip.toBuffer(), 'big-file.zip');
    expect(res.status).toBe(400);
  });

  it('rejects a zip bomb that exceeds the uncompressed-size cap', async () => {
    // ~300MB of zeroes compresses to a few hundred KB, but blows past the 250MB
    // uncompressed cap and must be rejected before extraction.
    const zip = new AdmZip();
    zip.addFile('index.html', Buffer.from('<!doctype html>'));
    zip.addFile('bomb.bin', Buffer.alloc(300 * 1024 * 1024));
    const res = await request.post('/api/video-games').set('Authorization', `Bearer ${await token()}`).attach('file', zip.toBuffer(), 'bomb.zip');
    expect(res.status).toBe(400);
  });

  it('rejects a zip with no index.html', async () => {
    const zip = new AdmZip();
    zip.addFile('readme.txt', Buffer.from('x'));
    const res = await request.post('/api/video-games').set('Authorization', `Bearer ${await token()}`).attach('file', zip.toBuffer(), 'noindex.zip');
    expect(res.status).toBe(400);
  });

  it('rejects a non-zip upload', async () => {
    const res = await request.post('/api/video-games').set('Authorization', `Bearer ${await token()}`).attach('file', Buffer.from('text'), 'notes.txt');
    expect(res.status).toBe(400);
  });

  it('404s an unknown game', async () => {
    const res = await request.get('/api/video-games/nope').set('Authorization', `Bearer ${await token()}`);
    expect(res.status).toBe(404);
  });
});
