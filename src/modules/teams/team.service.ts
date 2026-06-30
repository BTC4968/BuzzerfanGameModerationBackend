import { Player, Team } from '../../common/types';
import { NotFoundError } from '../../common/errors';
import * as teamRepo from './team.repository';
import { PlayerResponse, TeamResponse, TeamWithPlayers } from './team.model';

export function toTeamResponse(team: Team): TeamResponse {
  return {
    id: team.id,
    name: team.name,
    shortName: team.short_name,
    code: team.code,
    crestUrl: team.crest_url,
    primaryColor: team.primary_color,
    accentColor: team.accent_color,
  };
}

export function toPlayerResponse(player: Player): PlayerResponse {
  return {
    id: player.id,
    teamId: player.team_id,
    squadNumber: player.squad_number,
    displayName: player.display_name,
    position: player.position,
  };
}

// Lists every club (team), used by the tournament club picker. Sorted by name
// (the repository's default order).
export async function listClubs(): Promise<TeamResponse[]> {
  return (await teamRepo.findAll()).map(toTeamResponse);
}

// Lists a single club's players for the tournament scorer/assist pickers. Throws
// if the club id is unknown so the caller returns 404 rather than an empty list
// that would hide a bad id. Players are ordered by squad number (repository default).
export async function listClubPlayers(clubId: string): Promise<PlayerResponse[]> {
  const team = await teamRepo.findById(clubId);
  if (!team) {
    throw new NotFoundError('Club');
  }
  return (await teamRepo.findPlayersByTeamId(clubId)).map(toPlayerResponse);
}

// Returns a team plus its players, used to populate the lineup dropdowns.
export async function getTeamWithPlayers(teamId: string): Promise<TeamWithPlayers | undefined> {
  const team = await teamRepo.findById(teamId);
  if (!team) {
    return undefined;
  }
  const players = (await teamRepo.findPlayersByTeamId(teamId)).map(toPlayerResponse);
  return { ...toTeamResponse(team), players };
}
