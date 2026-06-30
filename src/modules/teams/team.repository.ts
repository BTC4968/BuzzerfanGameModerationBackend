import { getDatabase } from '../../config/database';
import { Player, Team } from '../../common/types';

export async function findById(id: string): Promise<Team | undefined> {
  const db = getDatabase();
  return db.prepare('SELECT * FROM teams WHERE id = ?').get<Team>(id);
}

export async function findAll(): Promise<Team[]> {
  const db = getDatabase();
  return db.prepare('SELECT * FROM teams ORDER BY name ASC').all<Team>();
}

export async function findPlayersByTeamId(teamId: string): Promise<Player[]> {
  const db = getDatabase();
  return db.prepare(
    'SELECT * FROM players WHERE team_id = ? ORDER BY squad_number ASC',
  ).all<Player>(teamId);
}

export async function findPlayerById(id: string): Promise<Player | undefined> {
  const db = getDatabase();
  return db.prepare('SELECT * FROM players WHERE id = ?').get<Player>(id);
}

export async function createTeam(team: Omit<Team, 'created_at' | 'updated_at'>): Promise<Team> {
  const db = getDatabase();
  await db.prepare(
    `INSERT INTO teams (id, name, short_name, code, crest_url, primary_color, accent_color)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    team.id, team.name, team.short_name, team.code,
    team.crest_url, team.primary_color, team.accent_color,
  );

  return (await findById(team.id)) as Team;
}

export async function createPlayer(player: Omit<Player, 'created_at' | 'updated_at'>): Promise<Player> {
  const db = getDatabase();
  await db.prepare(
    `INSERT INTO players (id, team_id, squad_number, display_name, position)
     VALUES (?, ?, ?, ?, ?)`,
  ).run(
    player.id, player.team_id, player.squad_number,
    player.display_name, player.position,
  );

  return (await findPlayerById(player.id)) as Player;
}
