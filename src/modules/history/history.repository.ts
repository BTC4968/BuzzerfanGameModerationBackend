import { getDatabase } from '../../config/database';
import { HistoryLog } from '../../common/types';

export async function findAll(configurationId?: string): Promise<HistoryLog[]> {
  const db = getDatabase();
  if (configurationId) {
    return db.prepare(
      'SELECT * FROM history_logs WHERE configuration_id = ? ORDER BY created_at DESC',
    ).all<HistoryLog>(configurationId);
  }
  return db.prepare('SELECT * FROM history_logs ORDER BY created_at DESC').all<HistoryLog>();
}

export async function findByConfigId(configurationId: string): Promise<HistoryLog[]> {
  const db = getDatabase();
  return db.prepare(
    'SELECT * FROM history_logs WHERE configuration_id = ? ORDER BY created_at DESC',
  ).all<HistoryLog>(configurationId);
}

export async function create(log: Omit<HistoryLog, 'created_at'>): Promise<HistoryLog> {
  const db = getDatabase();
  await db.prepare(
    `INSERT INTO history_logs (id, configuration_id, action, user_id, user_name, user_email, previous_value, previous_note, new_value, new_note, metadata)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    log.id, log.configuration_id, log.action, log.user_id, log.user_name,
    log.user_email, log.previous_value, log.previous_note, log.new_value,
    log.new_note, log.metadata,
  );

  return (await db.prepare('SELECT * FROM history_logs WHERE id = ?').get<HistoryLog>(log.id)) as HistoryLog;
}

export async function deleteByConfigId(configurationId: string): Promise<void> {
  const db = getDatabase();
  await db.prepare('DELETE FROM history_logs WHERE configuration_id = ?').run(configurationId);
}
