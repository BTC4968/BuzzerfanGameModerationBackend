import bcrypt from 'bcryptjs';
import { getDatabase } from './database';
import { seedFootballMapper } from '../modules/games/games.seed';
import { seedOrganisationPanel } from '../modules/organisations/organisations.seed';
import { seedTournamentDemo } from '../modules/tournaments/tournaments.seed';
import {
  DEFAULT_CURRENCY,
  DEFAULT_MONTHLY_FEE_CENTS,
  PAYMENT_SETTINGS_ID,
} from '../modules/payments/payment.model';

// Fixed seed ids for the auth/config baseline. Each serverless instance seeds its
// own ephemeral /tmp SQLite, so these are hardcoded (not randomly generated) to
// stay identical across instances. Real v4-format UUIDs, just frozen. Shared with
// the manual seeder (seed/seed.ts) so both produce byte-identical rows.
export const SEED_ADMIN_USER_ID = '67ccd24b-74dd-49e1-972c-31e3a2aa4a8d';
export const SEED_REGULAR_USER_ID = '23cb802b-2b83-4fe3-b2f6-23872e0897a6';
export const SEED_CONTENT_MODERATOR_USER_ID = 'b1f0a4c2-3d5e-4a6b-8c7d-9e0f1a2b3c4d';
export const SEED_ORGANISATION_USER_ID = 'c2e1b5d3-4e6f-4b7c-9d8e-0f1a2b3c4d5e';
export const SEED_CONFIG_GAME_SETTINGS_ID = 'f3ec3b6d-635a-41f2-8868-8d8fb4baf3f7';
export const SEED_CONFIG_MODERATION_RULES_ID = '5c9b05a7-a821-4e55-a537-ff17833892ce';
export const SEED_CONFIG_NOTIFICATION_SETTINGS_ID = 'cd44b519-07bb-4394-81b9-c5dfe467497e';
export const SEED_HISTORY_LOG_ID = '0bd1358e-a993-4cb4-a2ad-6a4dc1626da9';

async function isDatabaseEmpty(): Promise<boolean> {
  const db = getDatabase();
  const row = await db.prepare('SELECT COUNT(*) as count FROM users').get<{ count: number }>();
  return !row || row.count === 0;
}

export async function autoSeedIfEmpty(): Promise<void> {
  if (process.env.NODE_ENV === 'test') {
    return;
  }

  if (!(await isDatabaseEmpty())) {
    console.log('Database already seeded, skipping auto-seed.');
    return;
  }

  console.log('Database empty, auto-seeding demo data...');
  const db = getDatabase();

  const adminPassword = await bcrypt.hash('admin123', 10);
  const userPassword = await bcrypt.hash('user123', 10);
  const moderatorPassword = await bcrypt.hash('moderator123', 10);
  const organisationPassword = await bcrypt.hash('organisation123', 10);

  const adminId = SEED_ADMIN_USER_ID;
  const userId = SEED_REGULAR_USER_ID;

  await db.prepare(
    'INSERT INTO users (id, email, password, name, role) VALUES (?, ?, ?, ?, ?)',
  ).run(adminId, 'admin@buzzer.dev', adminPassword, 'Admin User', 'admin');

  await db.prepare(
    'INSERT INTO users (id, email, password, name, role) VALUES (?, ?, ?, ?, ?)',
  ).run(userId, 'user@buzzer.dev', userPassword, 'Regular User', 'regular user');

  // RBAC demo accounts: one per scoped role for the role-based access work.
  await db.prepare(
    'INSERT INTO users (id, email, password, name, role) VALUES (?, ?, ?, ?, ?)',
  ).run(SEED_CONTENT_MODERATOR_USER_ID, 'moderator@buzzer.dev', moderatorPassword, 'Content Moderator', 'content_moderator');

  await db.prepare(
    'INSERT INTO users (id, email, password, name, role) VALUES (?, ?, ?, ?, ?)',
  ).run(SEED_ORGANISATION_USER_ID, 'org@buzzer.dev', organisationPassword, 'Organisation', 'organisation');

  const config1Id = SEED_CONFIG_GAME_SETTINGS_ID;
  const config2Id = SEED_CONFIG_MODERATION_RULES_ID;
  const config3Id = SEED_CONFIG_NOTIFICATION_SETTINGS_ID;

  await db.prepare(
    'INSERT INTO configurations (id, type, value, note, available, synced, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).run(
    config1Id,
    'game_settings',
    JSON.stringify({ maxPlayers: 10, roundDuration: 30, buzzTimeout: 5 }),
    'Core game settings for buzzer rounds',
    1,
    1,
    adminId,
  );

  await db.prepare(
    'INSERT INTO configurations (id, type, value, note, available, synced, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).run(
    config2Id,
    'moderation_rules',
    JSON.stringify({ autoMute: true, warningThreshold: 3, banThreshold: 5 }),
    'Moderation rules for player behavior',
    1,
    1,
    adminId,
  );

  await db.prepare(
    'INSERT INTO configurations (id, type, value, note, available, synced, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)',
  ).run(
    config3Id,
    'notification_settings',
    JSON.stringify({ emailEnabled: true, pushEnabled: false, frequency: 'daily' }),
    'Notification preferences for the system',
    1,
    0,
    adminId,
  );

  const historyId = SEED_HISTORY_LOG_ID;
  await db.prepare(
    `INSERT INTO history_logs (id, configuration_id, action, user_id, user_name, user_email, new_value, new_note)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    historyId,
    config1Id,
    'create',
    adminId,
    'Admin User',
    'admin@buzzer.dev',
    JSON.stringify({ maxPlayers: 10, roundDuration: 30, buzzTimeout: 5 }),
    'Core game settings for buzzer rounds',
  );

  // Football school payment tracking: the single default monthly-fee settings row.
  await db.prepare(
    'INSERT INTO payment_settings (id, monthly_fee_cents, currency) VALUES (?, ?, ?)',
  ).run(PAYMENT_SETTINGS_ID, DEFAULT_MONTHLY_FEE_CENTS, DEFAULT_CURRENCY);

  // Football Game Mapper V2 demo data (teams, players, game, events, clips).
  await seedFootballMapper({ id: adminId, name: 'Admin User' });

  // Organisation panel v1 demo data (org, squad athletes, staff, arena links).
  await seedOrganisationPanel();

  // Tournament demo: a part-played group stage built from the clubs above.
  await seedTournamentDemo({ id: adminId, name: 'Admin User' });

  console.log(
    'Auto-seed complete. Demo accounts: admin@buzzer.dev / admin123, user@buzzer.dev / user123, ' +
      'moderator@buzzer.dev / moderator123, org@buzzer.dev / organisation123',
  );
}
