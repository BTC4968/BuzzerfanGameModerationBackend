import bcrypt from 'bcryptjs';
import { getDatabase, runMigrations, closeDatabase } from '../src/config/database';
import { seedFootballMapper } from '../src/modules/games/games.seed';
import { seedOrganisationPanel } from '../src/modules/organisations/organisations.seed';
import { seedTournamentDemo } from '../src/modules/tournaments/tournaments.seed';
import {
  SEED_ADMIN_USER_ID,
  SEED_REGULAR_USER_ID,
  SEED_CONTENT_MODERATOR_USER_ID,
  SEED_ORGANISATION_USER_ID,
  SEED_CONFIG_GAME_SETTINGS_ID,
  SEED_CONFIG_MODERATION_RULES_ID,
  SEED_CONFIG_NOTIFICATION_SETTINGS_ID,
  SEED_HISTORY_LOG_ID,
} from '../src/config/auto-seed';
import {
  DEFAULT_CURRENCY,
  DEFAULT_MONTHLY_FEE_CENTS,
  PAYMENT_SETTINGS_ID,
} from '../src/modules/payments/payment.model';

async function seed() {
  await runMigrations();
  const db = getDatabase();

  await db.exec('DELETE FROM tournament_match_events');
  await db.exec('DELETE FROM tournament_matches');
  await db.exec('DELETE FROM tournament_teams');
  await db.exec('DELETE FROM tournament_groups');
  await db.exec('DELETE FROM tournaments');
  await db.exec('DELETE FROM payments');
  await db.exec('DELETE FROM students');
  await db.exec('DELETE FROM payment_settings');
  await db.exec('DELETE FROM staff');
  await db.exec('DELETE FROM squad_members');
  await db.exec('DELETE FROM career_history');
  await db.exec('DELETE FROM athlete_profiles');
  await db.exec('DELETE FROM clips');
  await db.exec('DELETE FROM mapped_events');
  await db.exec('DELETE FROM games');
  await db.exec('DELETE FROM organisations');
  await db.exec('DELETE FROM players');
  await db.exec('DELETE FROM teams');
  await db.exec('DELETE FROM history_logs');
  await db.exec('DELETE FROM config_requests');
  await db.exec('DELETE FROM configurations');
  await db.exec('DELETE FROM users');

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

  console.log('Seed data inserted successfully.');
  console.log('');
  console.log('Test accounts:');
  console.log('  Admin:             admin@buzzer.dev / admin123');
  console.log('  Regular user:      user@buzzer.dev / user123');
  console.log('  Content moderator: moderator@buzzer.dev / moderator123');
  console.log('  Organisation:      org@buzzer.dev / organisation123');

  closeDatabase();
}

seed().catch(console.error);
