import { getDatabase } from '../../config/database';
import { VideoGame } from './video-game.model';

export async function create(row: Omit<VideoGame, 'created_at' | 'updated_at'>): Promise<VideoGame> {
  const db = getDatabase();
  await db.prepare(
    `INSERT INTO video_games (id, title, original_file_name, entry, file_count, size_bytes, status, public_base_url, original_url, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    row.id, row.title, row.original_file_name, row.entry, row.file_count,
    row.size_bytes, row.status, row.public_base_url, row.original_url, row.created_by,
  );
  return (await findById(row.id)) as VideoGame;
}

export async function findById(id: string): Promise<VideoGame | undefined> {
  return getDatabase().prepare('SELECT * FROM video_games WHERE id = ?').get<VideoGame>(id);
}

export async function findPage(
  limit: number,
  offset: number,
): Promise<{ rows: VideoGame[]; total: number }> {
  const db = getDatabase();
  const totalRow = await db.prepare('SELECT COUNT(*) AS count FROM video_games').get<{ count: number }>();
  const rows = await db.prepare(
    'SELECT * FROM video_games ORDER BY created_at DESC LIMIT ? OFFSET ?',
  ).all<VideoGame>(limit, offset);
  return { rows, total: totalRow ? totalRow.count : 0 };
}

export async function remove(id: string): Promise<void> {
  await getDatabase().prepare('DELETE FROM video_games WHERE id = ?').run(id);
}
