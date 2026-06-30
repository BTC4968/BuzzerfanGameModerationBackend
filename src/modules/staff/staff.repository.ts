import { getDatabase } from '../../config/database';
import { Staff } from '../../common/types';

// Flat list ordered by category then name; the frontend groups by category.
export async function findByOrganisation(organisationId: string): Promise<Staff[]> {
  const db = getDatabase();
  return db.prepare(
    'SELECT * FROM staff WHERE organisation_id = ? ORDER BY category ASC, name ASC',
  ).all<Staff>(organisationId);
}

export async function findById(id: string): Promise<Staff | undefined> {
  const db = getDatabase();
  return db.prepare('SELECT * FROM staff WHERE id = ?').get<Staff>(id);
}

export async function create(member: Omit<Staff, 'created_at' | 'updated_at'>): Promise<Staff> {
  const db = getDatabase();
  await db.prepare(
    `INSERT INTO staff (id, organisation_id, name, role_title, category, nationality, photo_url)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    member.id, member.organisation_id, member.name, member.role_title,
    member.category, member.nationality, member.photo_url,
  );

  return (await findById(member.id)) as Staff;
}

export async function update(id: string, fields: Partial<Staff>): Promise<Staff> {
  const db = getDatabase();
  const keys = Object.keys(fields);
  if (keys.length > 0) {
    const assignments = keys.map((k) => `${k} = ?`).join(', ');
    const values = keys.map((k) => (fields as Record<string, unknown>)[k]);
    await db.prepare(
      `UPDATE staff SET ${assignments}, updated_at = datetime('now') WHERE id = ?`,
    ).run(...values, id);
  }

  return (await findById(id)) as Staff;
}

export async function remove(id: string): Promise<void> {
  const db = getDatabase();
  await db.prepare('DELETE FROM staff WHERE id = ?').run(id);
}
