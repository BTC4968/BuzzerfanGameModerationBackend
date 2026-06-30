import fs from 'fs';
import path from 'path';
import { createClient, Client, InArgs, InValue, Row } from '@libsql/client';
import { ENV } from './env';

// Durable libSQL/Turso storage. The remote client is async, so the whole data
// layer is async. A thin wrapper keeps the familiar prepare(sql).get/all/run and
// exec(sql) shape the repositories already use, just returning promises.
let client: Client | null = null;

function getClient(): Client {
  if (!client) {
    if (ENV.TURSO_DATABASE_URL) {
      client = createClient({
        url: ENV.TURSO_DATABASE_URL,
        authToken: ENV.TURSO_AUTH_TOKEN,
        intMode: 'number',
      });
    } else if (ENV.DB_PATH === ':memory:') {
      // Local tests: a single in-memory libSQL database, no network needed.
      client = createClient({ url: ':memory:', intMode: 'number' });
    } else {
      // Local dev: a libSQL file. Ensure the parent directory exists first, since
      // the driver will not create it.
      const dbDir = path.dirname(ENV.DB_PATH);
      if (!fs.existsSync(dbDir)) {
        fs.mkdirSync(dbDir, { recursive: true });
      }
      client = createClient({ url: `file:${ENV.DB_PATH}`, intMode: 'number' });
    }
  }
  return client;
}

// libSQL forbids undefined; map it to null so optional fields behave like they
// did under better-sqlite3 (which also rejected undefined, so callers pass null).
function toArgs(args: unknown[]): InArgs {
  return args.map((a) => (a === undefined ? null : a)) as InValue[];
}

// Convert a libSQL Row (which also carries numeric index keys) into a plain
// object keyed only by column name, so res.json output matches the old driver
// byte for byte.
function rowToObject<T>(row: Row, columns: string[]): T {
  const obj: Record<string, unknown> = {};
  for (const col of columns) {
    obj[col] = (row as unknown as Record<string, unknown>)[col];
  }
  return obj as T;
}

export interface PreparedStatement {
  get<T = unknown>(...args: unknown[]): Promise<T | undefined>;
  all<T = unknown>(...args: unknown[]): Promise<T[]>;
  run(...args: unknown[]): Promise<{ changes: number; lastInsertRowid: bigint | undefined }>;
}

export interface AsyncDatabase {
  prepare(sql: string): PreparedStatement;
  exec(sql: string): Promise<void>;
}

export function getDatabase(): AsyncDatabase {
  return {
    prepare(sql: string): PreparedStatement {
      return {
        async get<T>(...args: unknown[]): Promise<T | undefined> {
          const rs = await getClient().execute({ sql, args: toArgs(args) });
          const row = rs.rows[0];
          return row ? rowToObject<T>(row, rs.columns) : undefined;
        },
        async all<T>(...args: unknown[]): Promise<T[]> {
          const rs = await getClient().execute({ sql, args: toArgs(args) });
          return rs.rows.map((row) => rowToObject<T>(row, rs.columns));
        },
        async run(...args: unknown[]) {
          const rs = await getClient().execute({ sql, args: toArgs(args) });
          return { changes: rs.rowsAffected, lastInsertRowid: rs.lastInsertRowid };
        },
      };
    },
    async exec(sql: string): Promise<void> {
      await getClient().executeMultiple(sql);
    },
  };
}

export function closeDatabase(): void {
  if (client) {
    client.close();
    client = null;
  }
}

async function addColumnIfMissing(
  table: string,
  column: string,
  ddl: string,
): Promise<void> {
  const db = getDatabase();
  const columns = await db.prepare(`PRAGMA table_info(${table})`).all<{ name: string }>();
  if (!columns.some((c) => c.name === column)) {
    await db.exec(`ALTER TABLE ${table} ADD COLUMN ${ddl}`);
  }
}

// SQLite cannot ALTER a CHECK constraint, so widening the users.role enum means
// rebuilding the table. Guarded and idempotent: only runs when the live table
// still carries the old two-value CHECK, and is purely additive (the old roles
// are a subset of the new set, so every existing row still satisfies it).
async function migrateUserRoleConstraint(): Promise<void> {
  const db = getDatabase();
  const row = await db
    .prepare(`SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'`)
    .get<{ sql: string }>();

  // No users table yet (a fresh DB creates it with the widened CHECK above), or
  // the new constraint is already in place. Nothing to do either way.
  if (!row || row.sql.includes("'content_moderator'")) {
    return;
  }

  // Foreign keys are disabled around the swap so dropping the old table does not
  // trip the references from configurations/history/etc. FKs resolve by name, so
  // after the rename they point at the rebuilt table unchanged.
  await db.exec(`
    PRAGMA foreign_keys = OFF;
    CREATE TABLE users_new (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'regular user' CHECK(role IN ('regular user', 'admin', 'content_moderator', 'organisation')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    INSERT INTO users_new (id, email, password, name, role, created_at, updated_at)
      SELECT id, email, password, name, role, created_at, updated_at FROM users;
    DROP TABLE users;
    ALTER TABLE users_new RENAME TO users;
    PRAGMA foreign_keys = ON;
  `);
}

export async function runMigrations(): Promise<void> {
  const db = getDatabase();

  // Local file/in-memory: WAL with relaxed sync, matching the previous driver so
  // writes stay fast. Skipped for remote Turso, where journalling is managed
  // server-side.
  if (!ENV.TURSO_DATABASE_URL) {
    await db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;');
  }

  // Enable foreign keys on the (reused) connection so referential integrity
  // matches the previous driver. On a remote Turso server this follows the
  // server default; locally it sticks for the lifetime of the connection.
  await db.exec(`
    PRAGMA foreign_keys = ON;

    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      email TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL,
      name TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'regular user' CHECK(role IN ('regular user', 'admin', 'content_moderator', 'organisation')),
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS configurations (
      id TEXT PRIMARY KEY,
      type TEXT UNIQUE NOT NULL,
      value TEXT NOT NULL,
      note TEXT,
      available INTEGER NOT NULL DEFAULT 0,
      pending_request_id TEXT,
      synced INTEGER NOT NULL DEFAULT 0,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (created_by) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS config_requests (
      id TEXT PRIMARY KEY,
      configuration_id TEXT NOT NULL,
      requested_by TEXT NOT NULL,
      type TEXT NOT NULL DEFAULT 'update' CHECK(type IN ('create', 'update')),
      status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'approved', 'rejected')),
      new_value TEXT NOT NULL,
      new_note TEXT,
      previous_value TEXT,
      previous_note TEXT,
      rejection_reason TEXT,
      reviewed_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (requested_by) REFERENCES users(id),
      FOREIGN KEY (reviewed_by) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS history_logs (
      id TEXT PRIMARY KEY,
      configuration_id TEXT NOT NULL,
      action TEXT NOT NULL,
      user_id TEXT NOT NULL,
      user_name TEXT NOT NULL,
      user_email TEXT NOT NULL,
      previous_value TEXT,
      previous_note TEXT,
      new_value TEXT,
      new_note TEXT,
      metadata TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- Football Game Mapper V2 --

    CREATE TABLE IF NOT EXISTS teams (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      short_name TEXT NOT NULL,
      code TEXT NOT NULL,
      crest_url TEXT,
      primary_color TEXT NOT NULL DEFAULT '#000000',
      accent_color TEXT NOT NULL DEFAULT '#ffffff',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS players (
      id TEXT PRIMARY KEY,
      team_id TEXT NOT NULL,
      squad_number INTEGER NOT NULL,
      display_name TEXT NOT NULL,
      position TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (team_id) REFERENCES teams(id)
    );

    CREATE TABLE IF NOT EXISTS games (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      home_team_id TEXT NOT NULL,
      away_team_id TEXT NOT NULL,
      competition TEXT,
      venue_name TEXT,
      venue_location TEXT,
      scheduled_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'in_queue' CHECK(status IN ('in_queue', 'in_progress', 'done')),
      cover_image_url TEXT,
      video_url TEXT NOT NULL,
      duration_sec INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (home_team_id) REFERENCES teams(id),
      FOREIGN KEY (away_team_id) REFERENCES teams(id)
    );

    CREATE TABLE IF NOT EXISTS mapped_events (
      id TEXT PRIMARY KEY,
      game_id TEXT NOT NULL,
      video_timestamp_sec INTEGER NOT NULL,
      half TEXT NOT NULL CHECK(half IN ('first', 'second', 'extra_first', 'extra_second')),
      team_id TEXT NOT NULL,
      player_id TEXT NOT NULL,
      action TEXT NOT NULL CHECK(action IN ('pass', 'shot', 'cross', 'dribble', 'tackle', 'interception', 'clearance', 'foul', 'other')),
      outcome TEXT NOT NULL CHECK(outcome IN ('complete', 'incomplete', 'on_target', 'off_target', 'won', 'lost')),
      intensity TEXT NOT NULL CHECK(intensity IN ('low', 'medium', 'high')),
      -- Pitch cell code: column A-E, row 1-8 (GLOB is a backstop; service validates too).
      zone TEXT NOT NULL CHECK(zone GLOB '[A-E][1-8]'),
      mapped_by_user_id TEXT NOT NULL,
      mapped_by_name TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (game_id) REFERENCES games(id),
      FOREIGN KEY (team_id) REFERENCES teams(id),
      FOREIGN KEY (player_id) REFERENCES players(id)
    );

    CREATE TABLE IF NOT EXISTS clips (
      id TEXT PRIMARY KEY,
      game_id TEXT NOT NULL,
      start_sec INTEGER NOT NULL,
      end_sec INTEGER NOT NULL,
      title TEXT NOT NULL,
      comment TEXT,
      event_id TEXT,
      clipped_by_user_id TEXT NOT NULL,
      clipped_by_name TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (game_id) REFERENCES games(id),
      FOREIGN KEY (event_id) REFERENCES mapped_events(id)
    );

    -- Organisation panel v1 --

    CREATE TABLE IF NOT EXISTS organisations (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      crest_url TEXT,
      country TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    -- 1:1 with users (user_id UNIQUE). Distinct from the Game Mapper players table.
    CREATE TABLE IF NOT EXISTS athlete_profiles (
      id TEXT PRIMARY KEY,
      user_id TEXT UNIQUE NOT NULL,
      photo_url TEXT,
      birth_date TEXT NOT NULL,
      nationality TEXT,
      position TEXT NOT NULL,
      height_cm INTEGER,
      weight_kg INTEGER,
      game_iq TEXT,
      health TEXT,
      experience_years INTEGER,
      caps INTEGER,
      is_professional INTEGER NOT NULL DEFAULT 0,
      is_verified INTEGER NOT NULL DEFAULT 0,
      awards TEXT NOT NULL DEFAULT '[]',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS career_history (
      id TEXT PRIMARY KEY,
      athlete_profile_id TEXT NOT NULL,
      role TEXT NOT NULL,
      club_name TEXT NOT NULL,
      club_crest_url TEXT,
      start_date TEXT NOT NULL,
      end_date TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (athlete_profile_id) REFERENCES athlete_profiles(id)
    );

    CREATE TABLE IF NOT EXISTS squad_members (
      id TEXT PRIMARY KEY,
      organisation_id TEXT NOT NULL,
      user_id TEXT NOT NULL,
      position TEXT NOT NULL,
      agreement_end TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (organisation_id) REFERENCES organisations(id),
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS staff (
      id TEXT PRIMARY KEY,
      organisation_id TEXT NOT NULL,
      name TEXT NOT NULL,
      role_title TEXT NOT NULL,
      category TEXT NOT NULL CHECK(category IN ('club_president', 'executive_management', 'operations_administration')),
      nationality TEXT,
      photo_url TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (organisation_id) REFERENCES organisations(id)
    );

    -- Football school payment tracking v1 --
    -- All money is integer cents. A flat monthly fee, EUR, fixed monthly cycle.

    CREATE TABLE IF NOT EXISTS payment_settings (
      id TEXT PRIMARY KEY,
      monthly_fee_cents INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'EUR',
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );

    CREATE TABLE IF NOT EXISTS students (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      active INTEGER NOT NULL DEFAULT 1,
      -- Nullable link to a user account for a future student self-view, not wired yet.
      user_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (user_id) REFERENCES users(id)
    );

    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY,
      student_id TEXT NOT NULL,
      period TEXT NOT NULL,
      amount_cents INTEGER NOT NULL,
      currency TEXT NOT NULL DEFAULT 'EUR',
      status TEXT NOT NULL DEFAULT 'paid' CHECK(status IN ('paid', 'pending')),
      paid_at TEXT,
      -- Reserved for the later Stripe phase; unused for now.
      stripe_payment_intent_id TEXT,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (student_id, period),
      FOREIGN KEY (student_id) REFERENCES students(id),
      FOREIGN KEY (created_by) REFERENCES users(id)
    );

    -- Tournament feature v1 --
    -- Clubs and players are the Sports teams/players tables; a tournament selects
    -- existing clubs into groups and matches. Standings and leaders are computed
    -- on read from tournament_matches and tournament_match_events, not stored.

    CREATE TABLE IF NOT EXISTS tournaments (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      format TEXT NOT NULL CHECK(format IN ('group_knockout', 'knockout')),
      status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft', 'group_stage', 'knockout', 'complete')),
      -- group_knockout only: how many groups, and how many advance from each.
      num_groups INTEGER,
      advance_per_group INTEGER,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (created_by) REFERENCES users(id)
    );

    -- Named "tournament_groups" rather than "groups": GROUPS is a reserved word.
    CREATE TABLE IF NOT EXISTS tournament_groups (
      id TEXT PRIMARY KEY,
      tournament_id TEXT NOT NULL,
      name TEXT NOT NULL,
      ordinal INTEGER NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (tournament_id, name),
      FOREIGN KEY (tournament_id) REFERENCES tournaments(id)
    );

    -- The join into the Sports clubs pool. group_id is set for group_knockout;
    -- seed orders clubs for the knockout bracket (byes go to the top seeds).
    CREATE TABLE IF NOT EXISTS tournament_teams (
      id TEXT PRIMARY KEY,
      tournament_id TEXT NOT NULL,
      team_id TEXT NOT NULL,
      group_id TEXT,
      seed INTEGER,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (tournament_id, team_id),
      FOREIGN KEY (tournament_id) REFERENCES tournaments(id),
      FOREIGN KEY (team_id) REFERENCES teams(id),
      FOREIGN KEY (group_id) REFERENCES tournament_groups(id)
    );

    -- home/away team ids are nullable so knockout slots can be TBD until the
    -- prior round resolves; next_match_id wires a winner forward in the bracket.
    CREATE TABLE IF NOT EXISTS tournament_matches (
      id TEXT PRIMARY KEY,
      tournament_id TEXT NOT NULL,
      stage TEXT NOT NULL CHECK(stage IN ('group', 'round_of_32', 'round_of_16', 'quarter_final', 'semi_final', 'final', 'third_place')),
      group_id TEXT,
      round INTEGER NOT NULL DEFAULT 0,
      bracket_slot INTEGER,
      home_team_id TEXT,
      away_team_id TEXT,
      home_score INTEGER,
      away_score INTEGER,
      winner_team_id TEXT,
      next_match_id TEXT,
      status TEXT NOT NULL DEFAULT 'scheduled' CHECK(status IN ('scheduled', 'played')),
      scheduled_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (tournament_id) REFERENCES tournaments(id),
      FOREIGN KEY (group_id) REFERENCES tournament_groups(id),
      FOREIGN KEY (home_team_id) REFERENCES teams(id),
      FOREIGN KEY (away_team_id) REFERENCES teams(id),
      FOREIGN KEY (winner_team_id) REFERENCES teams(id),
      FOREIGN KEY (next_match_id) REFERENCES tournament_matches(id)
    );

    -- Goal (with optional assist), card (with colour), or goalkeeper save. The
    -- match score is authoritative for standings; these feed leaders/timeline.
    CREATE TABLE IF NOT EXISTS tournament_match_events (
      id TEXT PRIMARY KEY,
      match_id TEXT NOT NULL,
      type TEXT NOT NULL CHECK(type IN ('goal', 'card', 'save')),
      team_id TEXT NOT NULL,
      player_id TEXT NOT NULL,
      assist_player_id TEXT,
      minute INTEGER NOT NULL,
      card_colour TEXT CHECK(card_colour IN ('yellow', 'red')),
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (match_id) REFERENCES tournament_matches(id),
      FOREIGN KEY (team_id) REFERENCES teams(id),
      FOREIGN KEY (player_id) REFERENCES players(id),
      FOREIGN KEY (assist_player_id) REFERENCES players(id),
      FOREIGN KEY (created_by) REFERENCES users(id)
    );

    -- Uploaded HTML5 game bundles (the play app). Files live in Blob/filesystem;
    -- this row is the index plus the public root URL the playable link is built on.
    CREATE TABLE IF NOT EXISTS video_games (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      original_file_name TEXT NOT NULL,
      entry TEXT NOT NULL DEFAULT 'index.html',
      file_count INTEGER NOT NULL,
      size_bytes INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'ready',
      public_base_url TEXT NOT NULL,
      original_url TEXT,
      created_by TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')),
      FOREIGN KEY (created_by) REFERENCES users(id)
    );
  `);

  // Rebuild the users table on existing databases to widen the role CHECK to the
  // new RBAC roles. Runs before the column additions; no-op on fresh DBs.
  await migrateUserRoleConstraint();

  // Idempotent column additions so databases created before the approval-flow
  // changes pick up the new fields without being rebuilt.
  await addColumnIfMissing('configurations', 'available', 'available INTEGER NOT NULL DEFAULT 0');
  await addColumnIfMissing('configurations', 'pending_request_id', 'pending_request_id TEXT');
  await addColumnIfMissing('config_requests', 'type', "type TEXT NOT NULL DEFAULT 'update'");

  // Organisation panel: arenas are the org's games, so the existing games table
  // gains a nullable owning-organisation FK rather than a parallel arenas table.
  await addColumnIfMissing(
    'games',
    'organisation_id',
    'organisation_id TEXT REFERENCES organisations(id)',
  );

  // Tournament match scheduling: a placed match stores its venue and referee
  // alongside the existing scheduled_at. Venues and referees are opaque client
  // ids (Arena Set / staff), so these are plain nullable columns, not FKs.
  await addColumnIfMissing('tournament_matches', 'venue_id', 'venue_id TEXT');
  await addColumnIfMissing('tournament_matches', 'referee_id', 'referee_id TEXT');

  // Video games keep the original uploaded .zip retrievable; Blob mode stores its
  // public URL here, filesystem mode leaves it null and streams from disk.
  await addColumnIfMissing('video_games', 'original_url', 'original_url TEXT');
}

if (require.main === module) {
  runMigrations()
    .then(() => {
      console.log('Migrations completed successfully.');
      closeDatabase();
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
