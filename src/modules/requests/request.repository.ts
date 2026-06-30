import { getDatabase } from '../../config/database';
import { ConfigRequest } from '../../common/types';

export async function findAll(status?: string): Promise<ConfigRequest[]> {
  const db = getDatabase();
  if (status) {
    return db.prepare('SELECT * FROM config_requests WHERE status = ? ORDER BY created_at DESC')
      .all<ConfigRequest>(status);
  }
  return db.prepare('SELECT * FROM config_requests ORDER BY created_at DESC').all<ConfigRequest>();
}

export async function findById(id: string): Promise<ConfigRequest | undefined> {
  const db = getDatabase();
  return db.prepare('SELECT * FROM config_requests WHERE id = ?').get<ConfigRequest>(id);
}

export async function findByConfigId(configurationId: string): Promise<ConfigRequest[]> {
  const db = getDatabase();
  return db.prepare(
    'SELECT * FROM config_requests WHERE configuration_id = ? ORDER BY created_at DESC',
  ).all<ConfigRequest>(configurationId);
}

export async function create(request: Omit<ConfigRequest, 'created_at' | 'updated_at'>): Promise<ConfigRequest> {
  const db = getDatabase();
  await db.prepare(
    `INSERT INTO config_requests (id, configuration_id, requested_by, type, status, new_value, new_note, previous_value, previous_note, rejection_reason, reviewed_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    request.id, request.configuration_id, request.requested_by, request.type, request.status,
    request.new_value, request.new_note, request.previous_value, request.previous_note,
    request.rejection_reason, request.reviewed_by,
  );

  return (await findById(request.id)) as ConfigRequest;
}

export async function updateStatus(id: string, status: string, reviewedBy: string, rejectionReason?: string): Promise<ConfigRequest> {
  const db = getDatabase();
  await db.prepare(
    `UPDATE config_requests SET status = ?, reviewed_by = ?, rejection_reason = ?, updated_at = datetime('now')
     WHERE id = ?`,
  ).run(status, reviewedBy, rejectionReason || null, id);

  return (await findById(id)) as ConfigRequest;
}

export async function deleteByConfigId(configurationId: string): Promise<void> {
  const db = getDatabase();
  await db.prepare('DELETE FROM config_requests WHERE configuration_id = ?').run(configurationId);
}
