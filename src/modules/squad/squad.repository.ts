import { getDatabase } from '../../config/database';
import { SquadMember } from '../../common/types';

// A squad row plus the denormalized fields the squad list exposes.
export interface SquadRow extends SquadMember {
  display_name: string;
  photo_url: string | null;
  birth_date: string | null;
}

const BASE_SELECT = `
  SELECT sm.*, u.name AS display_name, ap.photo_url AS photo_url, ap.birth_date AS birth_date
  FROM squad_members sm
  JOIN users u ON u.id = sm.user_id
  LEFT JOIN athlete_profiles ap ON ap.user_id = sm.user_id
`;

// Whitelisted sort fields (request value -> column). Age sorts by birth_date and
// flips direction, since a younger athlete has a later birth_date.
const SORT_COLUMNS: Record<string, string> = {
  name: 'u.name',
  position: 'sm.position',
  age: 'ap.birth_date',
  agreementEnd: 'sm.agreement_end',
};

export function resolveSort(sort: string | undefined): { column: string; dir: 'ASC' | 'DESC' } {
  const [field = 'name', rawDir = 'asc'] = (sort ?? '').split(':');
  const column = SORT_COLUMNS[field] ?? SORT_COLUMNS.name;
  let dir: 'ASC' | 'DESC' = rawDir.toLowerCase() === 'desc' ? 'DESC' : 'ASC';
  if (field === 'age') {
    dir = dir === 'ASC' ? 'DESC' : 'ASC';
  }
  return { column, dir };
}

export async function findByOrganisation(
  organisationId: string,
  sort: { column: string; dir: 'ASC' | 'DESC' },
): Promise<SquadRow[]> {
  const db = getDatabase();
  return db.prepare(
    `${BASE_SELECT} WHERE sm.organisation_id = ? ORDER BY ${sort.column} ${sort.dir}`,
  ).all<SquadRow>(organisationId);
}

export async function findById(id: string): Promise<SquadRow | undefined> {
  const db = getDatabase();
  return db.prepare(`${BASE_SELECT} WHERE sm.id = ?`).get<SquadRow>(id);
}

export async function create(member: Omit<SquadMember, 'created_at' | 'updated_at'>): Promise<SquadRow> {
  const db = getDatabase();
  await db.prepare(
    `INSERT INTO squad_members (id, organisation_id, user_id, position, agreement_end)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(member.id, member.organisation_id, member.user_id, member.position, member.agreement_end);

  return (await findById(member.id)) as SquadRow;
}

export async function update(id: string, fields: Partial<SquadMember>): Promise<SquadRow> {
  const db = getDatabase();
  const keys = Object.keys(fields);
  if (keys.length > 0) {
    const assignments = keys.map((k) => `${k} = ?`).join(', ');
    const values = keys.map((k) => (fields as Record<string, unknown>)[k]);
    await db.prepare(
      `UPDATE squad_members SET ${assignments}, updated_at = datetime('now') WHERE id = ?`,
    ).run(...values, id);
  }

  return (await findById(id)) as SquadRow;
}

export async function remove(id: string): Promise<void> {
  const db = getDatabase();
  await db.prepare('DELETE FROM squad_members WHERE id = ?').run(id);
}
