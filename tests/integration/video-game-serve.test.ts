import { describe, it, expect, vi, beforeEach } from 'vitest';
import { contentTypeForPath } from '../../src/common/mime';
import * as repo from '../../src/modules/video-games/video-game.repository';
import { serveGameFromBlob } from '../../src/modules/video-games/video-game.controller';
import { VideoGame } from '../../src/modules/video-games/video-game.model';

function mockRes() {
  return {
    statusCode: 200,
    sentStatus: undefined as number | undefined,
    headers: {} as Record<string, string>,
    body: undefined as Buffer | undefined,
    redirectedTo: undefined as string | undefined,
    status(code: number) { this.statusCode = code; return this; },
    sendStatus(code: number) { this.sentStatus = code; return this; },
    setHeader(key: string, value: string) { this.headers[key.toLowerCase()] = value; },
    redirect(_code: number, url: string) { this.redirectedTo = url; },
    end(buf: Buffer) { this.body = buf; },
  };
}

const ROW = { id: 'g1', entry: 'index.html', public_base_url: 'https://blob.example/games/g1' } as VideoGame;

describe('contentTypeForPath', () => {
  it('serves game assets with inline-renderable types', () => {
    expect(contentTypeForPath('index.html')).toContain('text/html');
    expect(contentTypeForPath('scripts/main.js')).toContain('text/javascript');
    expect(contentTypeForPath('opus.wasm')).toBe('application/wasm');
    expect(contentTypeForPath('data.json')).toContain('application/json');
    expect(contentTypeForPath('mystery.xyz')).toBe('application/octet-stream');
  });
});

describe('serveGameFromBlob', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    vi.spyOn(repo, 'findById').mockImplementation(async (id: string) => (id === 'g1' ? ROW : undefined));
  });

  it('proxies a blob asset with an inline content-type and no attachment disposition', async () => {
    const html = Buffer.from('<!doctype html><title>game</title>');
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, headers: new Map(), arrayBuffer: async () => html })));
    const res = mockRes();
    await serveGameFromBlob({ path: '/g1/index.html', headers: {} } as never, res as never, (e) => { if (e) throw e; });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('text/html');
    expect(res.headers['content-disposition']).toBeUndefined();
    expect(res.body?.toString()).toContain('<!doctype html>');
  });

  it('blocks path traversal', async () => {
    const res = mockRes();
    await serveGameFromBlob({ path: '/g1/../secret', headers: {} } as never, res as never, () => undefined);
    expect(res.sentStatus).toBe(400);
  });

  it('redirects a bare game url to its entry', async () => {
    const res = mockRes();
    await serveGameFromBlob({ path: '/g1', headers: {} } as never, res as never, () => undefined);
    expect(res.redirectedTo).toContain('/games/g1/index.html');
  });

  it('404s an unknown game', async () => {
    const res = mockRes();
    await serveGameFromBlob({ path: '/nope/index.html', headers: {} } as never, res as never, () => undefined);
    expect(res.sentStatus).toBe(404);
  });
});
