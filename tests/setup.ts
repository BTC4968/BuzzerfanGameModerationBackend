import { beforeAll, beforeEach, afterAll } from 'vitest';
import { closeDatabase, getDatabase } from '../src/config/database';
import { seedReady } from '../src/app';

beforeAll(async () => {
  process.env.JWT_SECRET = 'test-secret';
  process.env.NODE_ENV = 'test';
  // The data layer is async now, so wait for schema setup before any test touches
  // the database directly in a beforeEach.
  await seedReady;
});

// The payment, tournament, athlete and squad tables are leaf tables that the
// older test files do not clean, so clear them before every test. Otherwise
// leftover rows referencing users (via created_by/user_id) or teams/players would
// break those files' "DELETE FROM users" once foreign keys are enforced. The file
// order vitest picks decides which suite runs before another, so this guard must
// cover every user-referencing leaf, not just the ones seen failing today.
// Children first.
beforeEach(async () => {
  const db = getDatabase();
  await db.exec('DELETE FROM video_games');
  await db.exec('DELETE FROM tournament_match_events');
  await db.exec('DELETE FROM tournament_matches');
  await db.exec('DELETE FROM tournament_teams');
  await db.exec('DELETE FROM tournament_groups');
  await db.exec('DELETE FROM tournaments');
  await db.exec('DELETE FROM payments');
  await db.exec('DELETE FROM students');
  await db.exec('DELETE FROM career_history');
  await db.exec('DELETE FROM athlete_profiles');
  await db.exec('DELETE FROM squad_members');
});

afterAll(() => {
  closeDatabase();
});
