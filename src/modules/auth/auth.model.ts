import { getDatabase } from '../../config/database';
import { TokenPayload, User } from '../../common/types';

// Sentinel password for rows rehydrated from a token (see ensureUserFromToken).
// It is not a valid bcrypt hash, so bcrypt.compare always returns false and the
// restored row can never be logged into directly; the seeded admin remains the
// durable login path.
const SESSION_RESTORED_PASSWORD = '!session-restored';

export async function findUserByEmail(email: string): Promise<User | undefined> {
  const db = getDatabase();
  return db.prepare('SELECT * FROM users WHERE email = ?').get<User>(email);
}

export async function findUserById(id: string): Promise<User | undefined> {
  const db = getDatabase();
  return db.prepare('SELECT * FROM users WHERE id = ?').get<User>(id);
}

export async function createUser(user: Omit<User, 'created_at' | 'updated_at'>): Promise<User> {
  const db = getDatabase();
  await db.prepare(
    'INSERT INTO users (id, email, password, name, role) VALUES (?, ?, ?, ?, ?)',
  ).run(user.id, user.email, user.password, user.name, user.role);

  return (await findUserById(user.id)) as User;
}

// Rehydrate the authenticated user from the trusted JWT claims when the row is
// missing. Each serverless instance seeds its own ephemeral /tmp SQLite, so a
// runtime-created account disappears on a cold start or when a request lands on
// a fresh instance. The token is already fully trusted by authMiddleware (no DB
// lookup), so materialising its claims keeps the session alive and lets the
// created_by / requested_by foreign keys resolve. Idempotent: a no-op once the
// id (or email) is present. Stopgap until durable storage lands.
export async function ensureUserFromToken(payload: TokenPayload): Promise<void> {
  const db = getDatabase();
  const name = payload.email.includes('@') ? payload.email.split('@')[0] : payload.email;
  await db.prepare(
    'INSERT OR IGNORE INTO users (id, email, password, name, role) VALUES (?, ?, ?, ?, ?)',
  ).run(payload.id, payload.email, SESSION_RESTORED_PASSWORD, name, payload.role);
}
