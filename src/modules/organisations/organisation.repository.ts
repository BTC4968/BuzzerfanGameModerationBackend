import { getDatabase } from '../../config/database';
import { Organisation } from '../../common/types';

export async function findById(id: string): Promise<Organisation | undefined> {
  const db = getDatabase();
  return db.prepare('SELECT * FROM organisations WHERE id = ?').get<Organisation>(id);
}

// v1 is single-org: the panel always loads "the" organisation (the first row).
export async function findFirst(): Promise<Organisation | undefined> {
  const db = getDatabase();
  return db.prepare('SELECT * FROM organisations ORDER BY created_at ASC LIMIT 1').get<Organisation>();
}

export async function create(org: Omit<Organisation, 'created_at' | 'updated_at'>): Promise<Organisation> {
  const db = getDatabase();
  await db.prepare(
    `INSERT INTO organisations (id, name, type, crest_url, country)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(org.id, org.name, org.type, org.crest_url, org.country);

  return (await findById(org.id)) as Organisation;
}

export async function update(id: string, fields: Partial<Organisation>): Promise<Organisation> {
  const db = getDatabase();
  const keys = Object.keys(fields);
  if (keys.length > 0) {
    const assignments = keys.map((k) => `${k} = ?`).join(', ');
    const values = keys.map((k) => (fields as Record<string, unknown>)[k]);
    await db.prepare(
      `UPDATE organisations SET ${assignments}, updated_at = datetime('now') WHERE id = ?`,
    ).run(...values, id);
  }

  return (await findById(id)) as Organisation;
}
