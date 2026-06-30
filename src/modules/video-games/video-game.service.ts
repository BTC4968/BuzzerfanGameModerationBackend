import crypto from 'crypto';
import path from 'path';
import { promises as fs } from 'fs';
import AdmZip from 'adm-zip';
import { put, del, list } from '@vercel/blob';
import { ENV } from '../../config/env';
import { NotFoundError, ValidationError } from '../../common/errors';
import { toIsoUtc } from '../../common/datetime';
import { contentTypeForPath } from '../../common/mime';
import * as repo from './video-game.repository';
import {
  ListVideoGamesQuery,
  OriginalDownload,
  PaginatedVideoGames,
  UploadGameInput,
  VideoGame,
  VideoGameSummary,
} from './video-game.model';

const ENTRY = 'index.html';

// Vercel Blob on Vercel deployments (where /tmp is ephemeral so files must go to
// Blob); the local filesystem in development and tests. Keys off VERCEL=1 (set
// automatically on every deployment) so it does not depend on NODE_ENV being
// configured, while still treating an explicit production env as prod. Dev stays
// local even when a BLOB_READ_WRITE_TOKEN happens to be present in the .env.
export const useBlob =
  (ENV.NODE_ENV === 'production' || ENV.IS_VERCEL) && !!ENV.BLOB_READ_WRITE_TOKEN;

function toSummary(row: VideoGame): VideoGameSummary {
  return {
    gameId: row.id,
    title: row.title,
    // The game is always played through this API's /games route, never the raw
    // storage URL: Vercel Blob serves html with Content-Disposition: attachment,
    // so a direct CDN link downloads index.html instead of rendering it. row.entry
    // is fixed to index.html. public_base_url stays the internal storage locator.
    playableUrl: `${ENV.PUBLIC_BASE_URL}/games/${row.id}/${row.entry}`,
    status: row.status,
    fileCount: row.file_count,
    sizeBytes: row.size_bytes,
    createdAt: toIsoUtc(row.created_at) as string,
  };
}

function isJunk(name: string): boolean {
  return name.startsWith('__MACOSX/') || name.endsWith('.DS_Store');
}

// Construct 3 exports keep index.html at the root, but some archives wrap it in a
// single top-level folder. Strip the shallowest index.html's folder as the root.
function rootPrefix(names: string[]): string | null {
  let best: string | null = null;
  let depth = Infinity;
  for (const n of names) {
    if (isJunk(n) || n.split('/').pop() !== ENTRY) continue;
    const d = n.split('/').length;
    if (d < depth) {
      depth = d;
      best = n.slice(0, n.length - ENTRY.length);
    }
  }
  return best;
}

// Writes the bundle and returns the public base URL of the game root (no trailing
// slash). Blob and express.static both infer content-type from the extension.
async function store(gameId: string, files: { relPath: string; data: Buffer }[]): Promise<string> {
  if (useBlob) {
    let base = '';
    for (const f of files) {
      const { url } = await put(`games/${gameId}/${f.relPath}`, f.data, {
        access: 'public',
        addRandomSuffix: false,
        contentType: contentTypeForPath(f.relPath),
        token: ENV.BLOB_READ_WRITE_TOKEN,
      });
      if (f.relPath === ENTRY) base = url.replace(/\/index\.html$/, '');
    }
    return base;
  }
  const root = path.resolve(ENV.STORAGE_DIR, 'games', gameId);
  for (const f of files) {
    const target = path.resolve(root, f.relPath);
    if (target !== root && !target.startsWith(root + path.sep)) {
      throw new ValidationError(`Archive contains an unsafe path: ${f.relPath}`);
    }
    await fs.mkdir(path.dirname(target), { recursive: true });
    await fs.writeFile(target, f.data);
  }
  return `${ENV.PUBLIC_BASE_URL}/games/${gameId}`;
}

// Local path of a retained original .zip (filesystem mode). Kept outside the
// publicly-served games/ tree so the raw upload is only reachable via the
// authenticated retrieval route, not by guessing a static URL.
function originalPath(gameId: string): string {
  return path.resolve(ENV.STORAGE_DIR, 'originals', `${gameId}.zip`);
}

// Retains the uploaded archive so the original stays retrievable after extraction.
// Returns the Blob URL in prod (stored on the row), null on the filesystem (the
// retrieval route streams from originalPath()).
async function storeOriginal(gameId: string, buffer: Buffer): Promise<string | null> {
  if (useBlob) {
    const { url } = await put(`originals/${gameId}.zip`, buffer, {
      access: 'public',
      addRandomSuffix: false,
      contentType: 'application/zip',
      token: ENV.BLOB_READ_WRITE_TOKEN,
    });
    return url;
  }
  const target = originalPath(gameId);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, buffer);
  return null;
}

export async function uploadGame(input: UploadGameInput, createdBy: string): Promise<VideoGameSummary> {
  let zip: AdmZip;
  try {
    zip = new AdmZip(input.buffer);
  } catch {
    throw new ValidationError('Uploaded file is not a valid zip archive.');
  }

  const entries = zip.getEntries();
  const prefix = rootPrefix(entries.map((e) => e.entryName));
  if (prefix === null) {
    throw new ValidationError('Zip must contain an index.html at its root.');
  }

  // A tiny zip can declare an enormous number of entries, so cap the count from
  // the central directory before we touch any contents.
  const members = entries.filter(
    (e) => !e.isDirectory && !isJunk(e.entryName) && e.entryName.startsWith(prefix),
  );
  if (members.length > ENV.MAX_EXTRACTED_FILES) {
    throw new ValidationError(`Zip has too many files (max ${ENV.MAX_EXTRACTED_FILES}).`);
  }

  const files: { relPath: string; data: Buffer }[] = [];
  let sizeBytes = 0;
  for (const e of members) {
    const relPath = e.entryName.slice(prefix.length);
    if (!relPath || relPath.includes('..')) continue; // skip zip-slip entries
    // Guard against zip bombs using each entry's declared (uncompressed) size, checked
    // before decompressing so a small archive can't expand past the caps in memory:
    // a per-file cap (one entry is read whole via getData) and a running total cap.
    if (e.header.size > ENV.MAX_EXTRACTED_FILE_BYTES) {
      const mb = Math.floor(ENV.MAX_EXTRACTED_FILE_BYTES / (1024 * 1024));
      throw new ValidationError(`A file in the zip exceeds the ${mb}MB per-file limit.`);
    }
    sizeBytes += e.header.size;
    if (sizeBytes > ENV.MAX_EXTRACTED_BYTES) {
      const mb = Math.floor(ENV.MAX_EXTRACTED_BYTES / (1024 * 1024));
      throw new ValidationError(`Zip's uncompressed contents exceed the ${mb}MB limit.`);
    }
    files.push({ relPath, data: e.getData() });
  }
  if (files.length === 0) {
    throw new ValidationError('Zip did not contain any usable files.');
  }

  const gameId = crypto.randomUUID();
  const publicBaseUrl = await store(gameId, files);
  const originalUrl = await storeOriginal(gameId, input.buffer);
  const title =
    input.title?.trim() ||
    path.basename(input.originalName, path.extname(input.originalName)) ||
    'Untitled game';

  const row = await repo.create({
    id: gameId,
    title,
    original_file_name: input.originalName,
    entry: ENTRY,
    file_count: files.length,
    size_bytes: sizeBytes,
    status: 'ready',
    public_base_url: publicBaseUrl,
    original_url: originalUrl,
    created_by: createdBy,
  });
  return toSummary(row);
}

export async function listGames(query: ListVideoGamesQuery): Promise<PaginatedVideoGames> {
  const page = query.page && query.page > 0 ? Math.floor(query.page) : 1;
  const pageSize = query.pageSize && query.pageSize > 0 ? Math.min(Math.floor(query.pageSize), 100) : 20;
  const { rows, total } = await repo.findPage(pageSize, (page - 1) * pageSize);
  return {
    data: rows.map(toSummary),
    page,
    pageSize,
    total,
    totalPages: Math.ceil(total / pageSize),
  };
}

export async function getGame(id: string): Promise<VideoGameSummary> {
  const row = await repo.findById(id);
  if (!row) throw new NotFoundError('Game');
  return toSummary(row);
}

// Removes a game's bundle AND its retained original from storage. Mirrors store()
// /storeOriginal(): list+del the Blob prefix and the original blob in prod,
// recursive rm of the game root and the original .zip locally. Best-effort safe to
// retry — del and rm(force) both tolerate already-gone files.
async function purge(row: VideoGame): Promise<void> {
  if (useBlob) {
    const { blobs } = await list({ prefix: `games/${row.id}/`, token: ENV.BLOB_READ_WRITE_TOKEN });
    const urls = blobs.map((b) => b.url);
    if (row.original_url) urls.push(row.original_url);
    if (urls.length > 0) {
      await del(urls, { token: ENV.BLOB_READ_WRITE_TOKEN });
    }
    return;
  }
  await fs.rm(path.resolve(ENV.STORAGE_DIR, 'games', row.id), { recursive: true, force: true });
  await fs.rm(originalPath(row.id), { force: true });
}

export async function deleteGame(id: string): Promise<void> {
  const row = await repo.findById(id);
  if (!row) throw new NotFoundError('Game');
  // Purge files first so a storage failure leaves the row (still playable, and the
  // delete is retryable) rather than a row pointing at deleted files.
  await purge(row);
  await repo.remove(id);
}

// Resolves how to return the original .zip: a redirect to the Blob CDN in prod, or
// a file stream from disk locally. 404s if the game predates original retention
// (no Blob URL on the row and no archive on disk).
export async function getOriginalDownload(id: string): Promise<OriginalDownload> {
  const row = await repo.findById(id);
  if (!row) throw new NotFoundError('Game');
  if (row.original_url) {
    return { kind: 'redirect', url: row.original_url };
  }
  const target = originalPath(id);
  try {
    await fs.access(target);
  } catch {
    throw new NotFoundError('Original archive');
  }
  return { kind: 'file', path: target, fileName: row.original_file_name };
}
