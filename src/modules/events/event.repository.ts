import { getDatabase } from '../../config/database';
import { MappedEvent } from '../../common/types';

// A mapped event joined with the denormalized team/player display fields the
// activity log shows.
export interface EventRow extends MappedEvent {
  team_name: string;
  team_code: string;
  player_display_name: string;
  player_squad_number: number;
}

const SELECT = `
  SELECT e.*,
    t.name AS team_name, t.code AS team_code,
    p.display_name AS player_display_name, p.squad_number AS player_squad_number
  FROM mapped_events e
  JOIN teams t ON t.id = e.team_id
  JOIN players p ON p.id = e.player_id
`;

// Whitelist so the sort param can never inject SQL.
const SORT_COLUMNS: Record<string, string> = {
  videoTimestampSec: 'e.video_timestamp_sec',
  createdAt: 'e.created_at',
};

export interface EventFilters {
  teamId?: string;
  playerId?: string;
  action?: string;
  outcome?: string;
  half?: string;
  intensity?: string;
}

export function resolveSort(sort: string | undefined): { column: string; dir: 'ASC' | 'DESC' } {
  // Default: videoTimestampSec:asc.
  const [field = 'videoTimestampSec', dir = 'asc'] = (sort ?? '').split(':');
  const column = SORT_COLUMNS[field] ?? SORT_COLUMNS.videoTimestampSec;
  return { column, dir: dir.toLowerCase() === 'desc' ? 'DESC' : 'ASC' };
}

export async function findByGame(
  gameId: string,
  filters: EventFilters,
  sort: { column: string; dir: 'ASC' | 'DESC' },
): Promise<EventRow[]> {
  const db = getDatabase();
  const conditions = ['e.game_id = ?'];
  const params: unknown[] = [gameId];

  const eq: [keyof EventFilters, string][] = [
    ['teamId', 'e.team_id'],
    ['playerId', 'e.player_id'],
    ['action', 'e.action'],
    ['outcome', 'e.outcome'],
    ['half', 'e.half'],
    ['intensity', 'e.intensity'],
  ];
  for (const [key, column] of eq) {
    const value = filters[key];
    if (value) {
      conditions.push(`${column} = ?`);
      params.push(value);
    }
  }

  return db.prepare(
    `${SELECT} WHERE ${conditions.join(' AND ')} ORDER BY ${sort.column} ${sort.dir}`,
  ).all<EventRow>(...params);
}

export async function findById(id: string): Promise<EventRow | undefined> {
  const db = getDatabase();
  return db.prepare(`${SELECT} WHERE e.id = ?`).get<EventRow>(id);
}

export async function create(event: Omit<MappedEvent, 'created_at' | 'updated_at'>): Promise<EventRow> {
  const db = getDatabase();
  await db.prepare(
    `INSERT INTO mapped_events (id, game_id, video_timestamp_sec, half, team_id, player_id, action, outcome, intensity, zone, mapped_by_user_id, mapped_by_name)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    event.id, event.game_id, event.video_timestamp_sec, event.half,
    event.team_id, event.player_id, event.action, event.outcome,
    event.intensity, event.zone, event.mapped_by_user_id, event.mapped_by_name,
  );

  return (await findById(event.id)) as EventRow;
}

export async function update(id: string, fields: Partial<MappedEvent>): Promise<EventRow> {
  const db = getDatabase();
  const keys = Object.keys(fields);
  if (keys.length > 0) {
    const assignments = keys.map((k) => `${k} = ?`).join(', ');
    const values = keys.map((k) => (fields as Record<string, unknown>)[k]);
    await db.prepare(
      `UPDATE mapped_events SET ${assignments}, updated_at = datetime('now') WHERE id = ?`,
    ).run(...values, id);
  }

  return (await findById(id)) as EventRow;
}

export async function remove(id: string): Promise<void> {
  const db = getDatabase();
  await db.prepare('DELETE FROM mapped_events WHERE id = ?').run(id);
}
