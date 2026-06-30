import { getDatabase } from '../../config/database';
import { Configuration } from '../../common/types';

export async function findAll(): Promise<Configuration[]> {
  const db = getDatabase();
  return db.prepare('SELECT * FROM configurations ORDER BY created_at DESC').all<Configuration>();
}

export async function findById(id: string): Promise<Configuration | undefined> {
  const db = getDatabase();
  return db.prepare('SELECT * FROM configurations WHERE id = ?').get<Configuration>(id);
}

export async function findByType(type: string): Promise<Configuration | undefined> {
  const db = getDatabase();
  return db.prepare('SELECT * FROM configurations WHERE type = ?').get<Configuration>(type);
}

export async function create(
  config: Omit<Configuration, 'created_at' | 'updated_at'>,
): Promise<Configuration> {
  const db = getDatabase();
  await db.prepare(
    `INSERT INTO configurations (id, type, value, note, available, pending_request_id, synced, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    config.id,
    config.type,
    config.value,
    config.note,
    config.available,
    config.pending_request_id,
    config.synced,
    config.created_by,
  );

  return (await findById(config.id)) as Configuration;
}

// Applies an approved request to the live configuration: the proposed value/note
// become the live value, the config is marked available, and the pending flag clears.
export async function applyApproved(id: string, value: string, note: string | null): Promise<Configuration> {
  const db = getDatabase();
  await db.prepare(
    `UPDATE configurations
     SET value = ?, note = ?, available = 1, pending_request_id = NULL, synced = 0, updated_at = datetime('now')
     WHERE id = ?`,
  ).run(value, note, id);

  return (await findById(id)) as Configuration;
}

export async function setPendingRequest(id: string, requestId: string): Promise<Configuration> {
  const db = getDatabase();
  await db.prepare(
    `UPDATE configurations SET pending_request_id = ?, updated_at = datetime('now') WHERE id = ?`,
  ).run(requestId, id);

  return (await findById(id)) as Configuration;
}

export async function clearPendingRequest(id: string): Promise<Configuration> {
  const db = getDatabase();
  await db.prepare(
    `UPDATE configurations SET pending_request_id = NULL, updated_at = datetime('now') WHERE id = ?`,
  ).run(id);

  return (await findById(id)) as Configuration;
}

export async function remove(id: string): Promise<void> {
  const db = getDatabase();
  await db.prepare('DELETE FROM configurations WHERE id = ?').run(id);
}

export async function markSynced(id: string): Promise<Configuration> {
  const db = getDatabase();
  await db.prepare(
    `UPDATE configurations SET synced = 1, updated_at = datetime('now') WHERE id = ?`,
  ).run(id);

  return (await findById(id)) as Configuration;
}
