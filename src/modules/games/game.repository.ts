import { getDatabase } from '../../config/database';
import { Game } from '../../common/types';

// A game row plus the computed counts the list/detail responses expose.
export interface GameRow extends Game {
  event_count: number;
  clip_count: number;
}

const COUNT_SELECT = `
  SELECT g.*,
    (SELECT COUNT(*) FROM mapped_events e WHERE e.game_id = g.id) AS event_count,
    (SELECT COUNT(*) FROM clips c WHERE c.game_id = g.id) AS clip_count
  FROM games g
`;

// Whitelist of sortable columns (camelCase request value -> column) so the
// sort param can never inject SQL.
const SORT_COLUMNS: Record<string, string> = {
  scheduledAt: 'g.scheduled_at',
  title: 'g.title',
  status: 'g.status',
  createdAt: 'g.created_at',
};

export interface ListFilters {
  search?: string;
  status?: string;
  sortColumn: string;
  sortDir: 'ASC' | 'DESC';
  limit: number;
  offset: number;
}

export function resolveSort(sort: string | undefined): { column: string; dir: 'ASC' | 'DESC' } {
  // Default: scheduledAt:desc.
  const [field = 'scheduledAt', dir = 'desc'] = (sort ?? '').split(':');
  const column = SORT_COLUMNS[field] ?? SORT_COLUMNS.scheduledAt;
  return { column, dir: dir.toLowerCase() === 'asc' ? 'ASC' : 'DESC' };
}

function buildWhere(filters: ListFilters): { clause: string; params: unknown[] } {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (filters.search) {
    conditions.push('(g.title LIKE ? OR g.competition LIKE ? OR g.venue_name LIKE ?)');
    const like = `%${filters.search}%`;
    params.push(like, like, like);
  }
  if (filters.status) {
    conditions.push('g.status = ?');
    params.push(filters.status);
  }

  const clause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  return { clause, params };
}

export async function findPage(filters: ListFilters): Promise<{ rows: GameRow[]; total: number }> {
  const db = getDatabase();
  const { clause, params } = buildWhere(filters);

  const totalRow = await db.prepare(`SELECT COUNT(*) AS count FROM games g ${clause}`)
    .get<{ count: number }>(...params);
  const total = totalRow ? totalRow.count : 0;

  const rows = await db.prepare(
    `${COUNT_SELECT} ${clause} ORDER BY ${filters.sortColumn} ${filters.sortDir} LIMIT ? OFFSET ?`,
  ).all<GameRow>(...params, filters.limit, filters.offset);

  return { rows, total };
}

export async function findById(id: string): Promise<GameRow | undefined> {
  const db = getDatabase();
  return db.prepare(`${COUNT_SELECT} WHERE g.id = ?`).get<GameRow>(id);
}

export async function findBySlug(slug: string): Promise<GameRow | undefined> {
  const db = getDatabase();
  return db.prepare(`${COUNT_SELECT} WHERE g.slug = ?`).get<GameRow>(slug);
}

export async function create(game: Omit<Game, 'created_at' | 'updated_at'>): Promise<GameRow> {
  const db = getDatabase();
  await db.prepare(
    `INSERT INTO games (id, title, slug, home_team_id, away_team_id, competition, venue_name, venue_location, scheduled_at, status, cover_image_url, video_url, duration_sec, organisation_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    game.id, game.title, game.slug, game.home_team_id, game.away_team_id,
    game.competition, game.venue_name, game.venue_location, game.scheduled_at,
    game.status, game.cover_image_url, game.video_url, game.duration_sec,
    game.organisation_id ?? null,
  );

  return (await findById(game.id)) as GameRow;
}

// Organisation panel: the org's arenas are simply its games.
export async function findByOrganisation(organisationId: string): Promise<GameRow[]> {
  const db = getDatabase();
  return db.prepare(
    `${COUNT_SELECT} WHERE g.organisation_id = ? ORDER BY g.scheduled_at DESC`,
  ).all<GameRow>(organisationId);
}

export async function setOrganisation(gameId: string, organisationId: string | null): Promise<void> {
  const db = getDatabase();
  await db.prepare(
    `UPDATE games SET organisation_id = ?, updated_at = datetime('now') WHERE id = ?`,
  ).run(organisationId, gameId);
}

// Applies only the provided columns; callers pass an already-validated, snake_cased map.
export async function update(id: string, fields: Partial<Game>): Promise<GameRow> {
  const db = getDatabase();
  const keys = Object.keys(fields);
  if (keys.length > 0) {
    const assignments = keys.map((k) => `${k} = ?`).join(', ');
    const values = keys.map((k) => (fields as Record<string, unknown>)[k]);
    await db.prepare(
      `UPDATE games SET ${assignments}, updated_at = datetime('now') WHERE id = ?`,
    ).run(...values, id);
  }

  return (await findById(id)) as GameRow;
}

export async function remove(id: string): Promise<void> {
  const db = getDatabase();
  await db.prepare('DELETE FROM games WHERE id = ?').run(id);
}
