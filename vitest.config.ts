import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['tests/**/*.test.ts'],
    fileParallelism: false,
    // Force a local, isolated database for the suite. This overrides any .env so
    // the tests can never connect to (or wipe) a remote Turso database.
    env: {
      NODE_ENV: 'test',
      JWT_SECRET: 'test-secret',
      DB_PATH: './data/test.sqlite',
      TURSO_DATABASE_URL: '',
      TURSO_AUTH_TOKEN: '',
      STORAGE_DIR: './data/test-storage',
      BLOB_READ_WRITE_TOKEN: '',
    },
    coverage: {
      provider: 'v8',
      reporter: ['text', 'lcov'],
      include: ['src/**/*.ts'],
      exclude: ['src/server.ts'],
    },
    setupFiles: ['tests/setup.ts'],
  },
});
