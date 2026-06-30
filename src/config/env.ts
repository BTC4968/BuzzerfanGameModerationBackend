import dotenv from 'dotenv';
import path from 'path';

dotenv.config();

const isVercel = process.env.VERCEL === '1';
const isTest = process.env.NODE_ENV === 'test';
const defaultDbPath = isVercel
  ? '/tmp/dev.sqlite'
  : path.join(process.cwd(), 'data', 'dev.sqlite');

// Safety net: never use a remote Turso database while running the test suite,
// even if one is configured in the environment, so tests stay local and can
// never touch production data.
const tursoUrl = isTest ? '' : (process.env.TURSO_DATABASE_URL || '');
const tursoToken = isTest ? '' : (process.env.TURSO_AUTH_TOKEN || '');

const defaultStorageDir = isVercel ? '/tmp/storage' : path.join(process.cwd(), 'storage');
// Blank under test so uploaded games always go to the local filesystem, never Blob.
const blobToken = isTest ? '' : (process.env.BLOB_READ_WRITE_TOKEN || '');

export const ENV = {
  PORT: parseInt(process.env.PORT || '3000', 10),
  JWT_SECRET: process.env.JWT_SECRET || 'default-dev-secret',
  DB_PATH: process.env.DB_PATH || defaultDbPath,
  // Durable libSQL/Turso storage. When unset, the local DB_PATH file is used so
  // dev and the test suite need no network. Forced empty under NODE_ENV=test.
  TURSO_DATABASE_URL: tursoUrl,
  TURSO_AUTH_TOKEN: tursoToken,
  NODE_ENV: process.env.NODE_ENV || 'development',
  // Set to '1' automatically on every Vercel deployment, so prod storage detection
  // does not depend on NODE_ENV being configured in the dashboard.
  IS_VERCEL: isVercel,
  CORS_ALLOWED_ORIGINS: (process.env.CORS_ALLOWED_ORIGINS || 'http://localhost:4200,http://localhost:3000,https://sports-management.dev.buzzerfan.com')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean),
  // Uploaded HTML5 game bundles. Stored in Vercel Blob when a token is present
  // (prod), else on the local filesystem under STORAGE_DIR. PUBLIC_BASE_URL builds
  // the playable link in the filesystem case.
  STORAGE_DIR: process.env.STORAGE_DIR || defaultStorageDir,
  PUBLIC_BASE_URL: (process.env.PUBLIC_BASE_URL || 'http://localhost:3000').replace(/\/+$/, ''),
  MAX_UPLOAD_BYTES: parseInt(process.env.MAX_UPLOAD_BYTES || `${50 * 1024 * 1024}`, 10),
  // Zip-bomb guards on the *extracted* bundle: the 50MB cap above is only on the
  // compressed upload, so cap the file count, per-file size, and total uncompressed
  // size too (each extracted entry is read whole into memory).
  MAX_EXTRACTED_FILES: parseInt(process.env.MAX_EXTRACTED_FILES || '2000', 10),
  MAX_EXTRACTED_FILE_BYTES: parseInt(process.env.MAX_EXTRACTED_FILE_BYTES || `${50 * 1024 * 1024}`, 10),
  MAX_EXTRACTED_BYTES: parseInt(process.env.MAX_EXTRACTED_BYTES || `${250 * 1024 * 1024}`, 10),
  BLOB_READ_WRITE_TOKEN: blobToken,
} as const;
