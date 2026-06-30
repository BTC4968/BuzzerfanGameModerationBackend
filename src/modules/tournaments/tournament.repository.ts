import { getDatabase } from '../../config/database';
import {
  Tournament,
  TournamentGroup,
  TournamentMatch,
  TournamentMatchEvent,
  TournamentTeam,
} from '../../common/types';

// A tournament row plus the participating-club count the list/detail expose.
export interface TournamentRow extends Tournament {
  team_count: number;
}

// A tournament_teams row joined with the club's display fields.
export interface TournamentTeamRow extends TournamentTeam {
  name: string;
  short_name: string;
  code: string;
  crest_url: string | null;
  primary_color: string;
  accent_color: string;
}

const TOURNAMENT_SELECT = `
  SELECT t.*,
    (SELECT COUNT(*) FROM tournament_teams tt WHERE tt.tournament_id = t.id) AS team_count
  FROM tournaments t
`;

export interface TournamentListFilters {
  search?: string;
  status?: string;
  limit: number;
  offset: number;
}

function buildWhere(filters: TournamentListFilters): { clause: string; params: unknown[] } {
  const conditions: string[] = [];
  const params: unknown[] = [];

  if (filters.search) {
    conditions.push('t.name LIKE ?');
    params.push(`%${filters.search}%`);
  }
  if (filters.status) {
    conditions.push('t.status = ?');
    params.push(filters.status);
  }

  const clause = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';
  return { clause, params };
}

export async function findPage(
  filters: TournamentListFilters,
): Promise<{ rows: TournamentRow[]; total: number }> {
  const db = getDatabase();
  const { clause, params } = buildWhere(filters);

  const totalRow = await db.prepare(`SELECT COUNT(*) AS count FROM tournaments t ${clause}`)
    .get<{ count: number }>(...params);
  const total = totalRow ? totalRow.count : 0;

  const rows = await db.prepare(
    `${TOURNAMENT_SELECT} ${clause} ORDER BY t.created_at DESC LIMIT ? OFFSET ?`,
  ).all<TournamentRow>(...params, filters.limit, filters.offset);

  return { rows, total };
}

export async function findById(id: string): Promise<TournamentRow | undefined> {
  const db = getDatabase();
  return db.prepare(`${TOURNAMENT_SELECT} WHERE t.id = ?`).get<TournamentRow>(id);
}

export async function findBySlug(slug: string): Promise<TournamentRow | undefined> {
  const db = getDatabase();
  return db.prepare(`${TOURNAMENT_SELECT} WHERE t.slug = ?`).get<TournamentRow>(slug);
}

export async function create(
  tournament: Pick<
    Tournament,
    'id' | 'name' | 'slug' | 'format' | 'status' | 'num_groups' | 'advance_per_group' | 'created_by'
  >,
): Promise<TournamentRow> {
  const db = getDatabase();
  await db.prepare(
    `INSERT INTO tournaments (id, name, slug, format, status, num_groups, advance_per_group, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    tournament.id, tournament.name, tournament.slug, tournament.format,
    tournament.status, tournament.num_groups, tournament.advance_per_group, tournament.created_by,
  );

  return (await findById(tournament.id)) as TournamentRow;
}

export async function updateStatus(id: string, status: Tournament['status']): Promise<void> {
  const db = getDatabase();
  await db.prepare(
    `UPDATE tournaments SET status = ?, updated_at = datetime('now') WHERE id = ?`,
  ).run(status, id);
}

// --- Groups ---

export async function createGroup(
  group: Pick<TournamentGroup, 'id' | 'tournament_id' | 'name' | 'ordinal'>,
): Promise<void> {
  const db = getDatabase();
  await db.prepare(
    `INSERT INTO tournament_groups (id, tournament_id, name, ordinal) VALUES (?, ?, ?, ?)`,
  ).run(group.id, group.tournament_id, group.name, group.ordinal);
}

export async function findGroupsByTournament(tournamentId: string): Promise<TournamentGroup[]> {
  const db = getDatabase();
  return db.prepare(
    `SELECT * FROM tournament_groups WHERE tournament_id = ? ORDER BY ordinal ASC`,
  ).all<TournamentGroup>(tournamentId);
}

// --- Participating clubs ---

export async function addTeam(
  team: Pick<TournamentTeam, 'id' | 'tournament_id' | 'team_id' | 'group_id' | 'seed'>,
): Promise<void> {
  const db = getDatabase();
  await db.prepare(
    `INSERT INTO tournament_teams (id, tournament_id, team_id, group_id, seed) VALUES (?, ?, ?, ?, ?)`,
  ).run(team.id, team.tournament_id, team.team_id, team.group_id, team.seed);
}

export async function findTeamsByTournament(tournamentId: string): Promise<TournamentTeamRow[]> {
  const db = getDatabase();
  return db.prepare(
    `SELECT tt.*,
       c.name, c.short_name, c.code, c.crest_url, c.primary_color, c.accent_color
     FROM tournament_teams tt
     JOIN teams c ON c.id = tt.team_id
     WHERE tt.tournament_id = ?
     ORDER BY COALESCE(tt.seed, 999999) ASC, c.name ASC`,
  ).all<TournamentTeamRow>(tournamentId);
}

// --- Matches ---

export async function createMatch(
  match: Pick<
    TournamentMatch,
    | 'id' | 'tournament_id' | 'stage' | 'group_id' | 'round' | 'bracket_slot'
    | 'home_team_id' | 'away_team_id' | 'home_score' | 'away_score'
    | 'winner_team_id' | 'next_match_id' | 'status' | 'scheduled_at'
  >,
): Promise<void> {
  const db = getDatabase();
  await db.prepare(
    `INSERT INTO tournament_matches
       (id, tournament_id, stage, group_id, round, bracket_slot,
        home_team_id, away_team_id, home_score, away_score,
        winner_team_id, next_match_id, status, scheduled_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    match.id, match.tournament_id, match.stage, match.group_id, match.round, match.bracket_slot,
    match.home_team_id, match.away_team_id, match.home_score, match.away_score,
    match.winner_team_id, match.next_match_id, match.status, match.scheduled_at,
  );
}

// A match row joined with the home/away club display names (null while a slot is
// still TBD).
export interface MatchRow extends TournamentMatch {
  home_team_name: string | null;
  away_team_name: string | null;
}

const MATCH_SELECT = `
  SELECT m.*,
    h.name AS home_team_name,
    a.name AS away_team_name
  FROM tournament_matches m
  LEFT JOIN teams h ON h.id = m.home_team_id
  LEFT JOIN teams a ON a.id = m.away_team_id
`;

export async function findMatchById(id: string): Promise<MatchRow | undefined> {
  const db = getDatabase();
  return db.prepare(`${MATCH_SELECT} WHERE m.id = ?`).get<MatchRow>(id);
}

export interface MatchFilters {
  stage?: string;
  groupId?: string;
}

export async function findMatchesByTournament(
  tournamentId: string,
  filters: MatchFilters = {},
): Promise<MatchRow[]> {
  const db = getDatabase();
  const conditions = ['m.tournament_id = ?'];
  const params: unknown[] = [tournamentId];

  if (filters.stage) {
    conditions.push('m.stage = ?');
    params.push(filters.stage);
  }
  if (filters.groupId) {
    conditions.push('m.group_id = ?');
    params.push(filters.groupId);
  }

  return db.prepare(
    `${MATCH_SELECT} WHERE ${conditions.join(' AND ')} ORDER BY m.round ASC, m.bracket_slot ASC, m.created_at ASC`,
  ).all<MatchRow>(...params);
}

export async function updateMatchResult(
  id: string,
  result: Pick<TournamentMatch, 'home_score' | 'away_score' | 'winner_team_id' | 'status'>,
): Promise<MatchRow> {
  const db = getDatabase();
  await db.prepare(
    `UPDATE tournament_matches
     SET home_score = ?, away_score = ?, winner_team_id = ?, status = ?, updated_at = datetime('now')
     WHERE id = ?`,
  ).run(result.home_score, result.away_score, result.winner_team_id, result.status, id);

  return (await findMatchById(id)) as MatchRow;
}

// Persists a match's schedule. Passing nulls clears the placement (the clear
// path of PUT .../schedule); all three fields move together.
export async function updateMatchSchedule(
  id: string,
  schedule: { scheduled_at: string | null; venue_id: string | null; referee_id: string | null },
): Promise<MatchRow> {
  const db = getDatabase();
  await db.prepare(
    `UPDATE tournament_matches
     SET scheduled_at = ?, venue_id = ?, referee_id = ?, updated_at = datetime('now')
     WHERE id = ?`,
  ).run(schedule.scheduled_at, schedule.venue_id, schedule.referee_id, id);

  return (await findMatchById(id)) as MatchRow;
}

// Sets one or both knockout slots when a winner advances into a later match.
export async function setMatchTeams(
  id: string,
  teams: { home_team_id?: string; away_team_id?: string },
): Promise<void> {
  const db = getDatabase();
  const assignments: string[] = [];
  const values: unknown[] = [];
  if (teams.home_team_id !== undefined) {
    assignments.push('home_team_id = ?');
    values.push(teams.home_team_id);
  }
  if (teams.away_team_id !== undefined) {
    assignments.push('away_team_id = ?');
    values.push(teams.away_team_id);
  }
  if (assignments.length === 0) {
    return;
  }
  await db.prepare(
    `UPDATE tournament_matches SET ${assignments.join(', ')}, updated_at = datetime('now') WHERE id = ?`,
  ).run(...values, id);
}

// --- Match events ---

// An event joined with the team, scorer and (optional) assisting player names.
export interface MatchEventRow extends TournamentMatchEvent {
  team_name: string;
  player_display_name: string;
  player_squad_number: number;
  assist_player_name: string | null;
}

const EVENT_SELECT = `
  SELECT e.*,
    t.name AS team_name,
    p.display_name AS player_display_name,
    p.squad_number AS player_squad_number,
    ap.display_name AS assist_player_name
  FROM tournament_match_events e
  JOIN teams t ON t.id = e.team_id
  JOIN players p ON p.id = e.player_id
  LEFT JOIN players ap ON ap.id = e.assist_player_id
`;

export async function createEvent(
  event: Pick<
    TournamentMatchEvent,
    | 'id' | 'match_id' | 'type' | 'team_id' | 'player_id'
    | 'assist_player_id' | 'minute' | 'card_colour' | 'created_by'
  >,
): Promise<MatchEventRow> {
  const db = getDatabase();
  await db.prepare(
    `INSERT INTO tournament_match_events
       (id, match_id, type, team_id, player_id, assist_player_id, minute, card_colour, created_by)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    event.id, event.match_id, event.type, event.team_id, event.player_id,
    event.assist_player_id, event.minute, event.card_colour, event.created_by,
  );

  return (await findEventById(event.id)) as MatchEventRow;
}

export async function findEventById(id: string): Promise<MatchEventRow | undefined> {
  const db = getDatabase();
  return db.prepare(`${EVENT_SELECT} WHERE e.id = ?`).get<MatchEventRow>(id);
}

export async function findEventsByMatch(matchId: string): Promise<MatchEventRow[]> {
  const db = getDatabase();
  return db.prepare(
    `${EVENT_SELECT} WHERE e.match_id = ? ORDER BY e.minute ASC, e.created_at ASC`,
  ).all<MatchEventRow>(matchId);
}

export async function findEventsByTournament(tournamentId: string): Promise<MatchEventRow[]> {
  const db = getDatabase();
  return db.prepare(
    `${EVENT_SELECT}
     JOIN tournament_matches m ON m.id = e.match_id
     WHERE m.tournament_id = ?
     ORDER BY e.minute ASC, e.created_at ASC`,
  ).all<MatchEventRow>(tournamentId);
}
