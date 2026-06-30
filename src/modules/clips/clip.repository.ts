import { getDatabase } from '../../config/database';
import { Clip } from '../../common/types';

export async function findByGame(gameId: string): Promise<Clip[]> {
  const db = getDatabase();
  return db.prepare(
    'SELECT * FROM clips WHERE game_id = ? ORDER BY start_sec ASC',
  ).all<Clip>(gameId);
}

export async function findById(id: string): Promise<Clip | undefined> {
  const db = getDatabase();
  return db.prepare('SELECT * FROM clips WHERE id = ?').get<Clip>(id);
}

export async function create(clip: Omit<Clip, 'created_at' | 'updated_at'>): Promise<Clip> {
  const db = getDatabase();
  await db.prepare(
    `INSERT INTO clips (id, game_id, start_sec, end_sec, title, comment, event_id, clipped_by_user_id, clipped_by_name)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    clip.id, clip.game_id, clip.start_sec, clip.end_sec, clip.title,
    clip.comment, clip.event_id, clip.clipped_by_user_id, clip.clipped_by_name,
  );

  return (await findById(clip.id)) as Clip;
}

export async function update(id: string, fields: Partial<Clip>): Promise<Clip> {
  const db = getDatabase();
  const keys = Object.keys(fields);
  if (keys.length > 0) {
    const assignments = keys.map((k) => `${k} = ?`).join(', ');
    const values = keys.map((k) => (fields as Record<string, unknown>)[k]);
    await db.prepare(
      `UPDATE clips SET ${assignments}, updated_at = datetime('now') WHERE id = ?`,
    ).run(...values, id);
  }

  return (await findById(id)) as Clip;
}

export async function remove(id: string): Promise<void> {
  const db = getDatabase();
  await db.prepare('DELETE FROM clips WHERE id = ?').run(id);
}
