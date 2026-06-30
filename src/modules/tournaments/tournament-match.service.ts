import crypto from 'crypto';
import { CardColour } from '../../common/types';
import { ConflictError, NotFoundError, ValidationError } from '../../common/errors';
import { toIsoUtc } from '../../common/datetime';
import {
  requireEnum,
  requireIsoDateTime,
  requireNonNegativeInt,
  requireString,
} from '../../common/validation';
import * as teamRepo from '../teams/team.repository';
import * as tournamentRepo from './tournament.repository';
import { MatchEventRow, MatchRow, TournamentRow } from './tournament.repository';
import { checkSlot } from '../scheduling/scheduling.rules';
import { ScheduledSlot, SCHEDULE_DEFAULTS } from '../scheduling/scheduling.model';
import {
  generateKnockoutBracket,
  getTournament,
  getTournamentRowOrThrow,
} from './tournament.service';
import {
  CARD_COLOURS,
  CardLeaderEntry,
  GoalkeeperEntry,
  GroupStandingsResponse,
  LEADERS_LIMIT,
  LeaderEntry,
  LeadersResponse,
  MATCH_EVENT_TYPES,
  MATCH_STAGES,
  MatchEventResponse,
  MatchResponse,
  POINTS_DRAW,
  POINTS_WIN,
  RecordEventInput,
  RecordResultInput,
  SetScheduleInput,
  StandingRow,
  TournamentDetailResponse,
} from './tournament.model';

const MINUTE_MS = 60_000;

function toMatchResponse(row: MatchRow): MatchResponse {
  return {
    id: row.id,
    tournamentId: row.tournament_id,
    stage: row.stage,
    groupId: row.group_id,
    round: row.round,
    bracketSlot: row.bracket_slot,
    homeTeamId: row.home_team_id,
    awayTeamId: row.away_team_id,
    homeTeamName: row.home_team_name,
    awayTeamName: row.away_team_name,
    homeScore: row.home_score,
    awayScore: row.away_score,
    winnerTeamId: row.winner_team_id,
    nextMatchId: row.next_match_id,
    status: row.status,
    scheduledAt: toIsoUtc(row.scheduled_at),
    venueId: row.venue_id,
    refereeId: row.referee_id,
    createdAt: toIsoUtc(row.created_at) as string,
    updatedAt: toIsoUtc(row.updated_at) as string,
  };
}

function toEventResponse(row: MatchEventRow): MatchEventResponse {
  return {
    id: row.id,
    matchId: row.match_id,
    type: row.type,
    teamId: row.team_id,
    teamName: row.team_name,
    playerId: row.player_id,
    playerDisplayName: row.player_display_name,
    playerSquadNumber: row.player_squad_number,
    assistPlayerId: row.assist_player_id,
    assistPlayerName: row.assist_player_name,
    minute: row.minute,
    cardColour: row.card_colour,
    createdBy: row.created_by,
    createdAt: toIsoUtc(row.created_at) as string,
    updatedAt: toIsoUtc(row.updated_at) as string,
  };
}

async function findMatchInTournament(tournamentId: string, matchId: string): Promise<MatchRow> {
  const match = await tournamentRepo.findMatchById(matchId);
  if (!match || match.tournament_id !== tournamentId) {
    throw new NotFoundError('Match');
  }
  return match;
}

export async function listMatches(
  tournamentId: string,
  filters: { stage?: string; groupId?: string },
): Promise<MatchResponse[]> {
  await getTournamentRowOrThrow(tournamentId);
  if (filters.stage) {
    requireEnum(filters.stage, MATCH_STAGES, 'stage');
  }
  const rows = await tournamentRepo.findMatchesByTournament(tournamentId, {
    stage: filters.stage,
    groupId: filters.groupId,
  });
  return rows.map(toMatchResponse);
}

// Persists (or clears) a single match's schedule on the match itself, so a
// placement survives a refresh. Setting validates the slot against the three
// live scheduling rules (scheduling.rules.checkSlot) using the other already
// placed matches in the same tournament, so the server, not the client, is the
// source of truth. A null/absent scheduledAt clears the placement.
export async function setSchedule(
  tournamentId: string,
  matchId: string,
  input: SetScheduleInput,
): Promise<MatchResponse> {
  const match = await findMatchInTournament(tournamentId, matchId);

  // Clear: drop the time, venue and referee together.
  if (input.scheduledAt === null || input.scheduledAt === undefined) {
    const cleared = await tournamentRepo.updateMatchSchedule(matchId, {
      scheduled_at: null,
      venue_id: null,
      referee_id: null,
    });
    return toMatchResponse(cleared);
  }

  // Set: a placement needs a time, a venue and a referee so all three rules
  // (team-per-day, referee-overlap, venue-buffer) can be evaluated server-side.
  const scheduledAt = requireIsoDateTime(input.scheduledAt, 'scheduledAt');
  const venueId = requireString(input.venueId, 'venueId');
  const refereeId = requireString(input.refereeId, 'refereeId');

  if (match.home_team_id === null || match.away_team_id === null) {
    throw new ValidationError('Both clubs must be assigned before a match can be scheduled.');
  }

  const startMs = Date.parse(scheduledAt);
  const durationMs = SCHEDULE_DEFAULTS.matchDurationMin * MINUTE_MS;
  const candidate: ScheduledSlot = {
    matchId: match.id,
    homeTeamId: match.home_team_id,
    awayTeamId: match.away_team_id,
    venueId,
    refereeId,
    startMs,
    endMs: startMs + durationMs,
  };

  // The comparison set is every other match in this tournament that is already
  // placed (has a time, venue and referee) and has both clubs known.
  const placed: ScheduledSlot[] = [];
  for (const other of await tournamentRepo.findMatchesByTournament(tournamentId)) {
    if (
      other.id === matchId ||
      !other.scheduled_at ||
      !other.venue_id ||
      !other.referee_id ||
      other.home_team_id === null ||
      other.away_team_id === null
    ) {
      continue;
    }
    const otherStart = Date.parse(toIsoUtc(other.scheduled_at) as string);
    placed.push({
      matchId: other.id,
      homeTeamId: other.home_team_id,
      awayTeamId: other.away_team_id,
      venueId: other.venue_id,
      refereeId: other.referee_id,
      startMs: otherStart,
      endMs: otherStart + durationMs,
    });
  }

  const violations = checkSlot(candidate, placed, SCHEDULE_DEFAULTS);
  if (violations.length > 0) {
    const reasons = Array.from(new Set(violations.map((v) => v.message))).join(' ');
    throw new ConflictError(`Cannot schedule this match: ${reasons}`);
  }

  const updated = await tournamentRepo.updateMatchSchedule(matchId, {
    scheduled_at: scheduledAt,
    venue_id: venueId,
    referee_id: refereeId,
  });
  return toMatchResponse(updated);
}

// Records the authoritative score for a match and derives the winner. Group
// matches may end level; knockout matches must be decisive. Recording a result
// never advances the bracket; that is the explicit advance step.
export async function recordResult(
  tournamentId: string,
  matchId: string,
  input: RecordResultInput,
): Promise<MatchResponse> {
  const match = await findMatchInTournament(tournamentId, matchId);
  if (match.home_team_id === null || match.away_team_id === null) {
    throw new ValidationError('Both clubs must be assigned before a result can be recorded.');
  }

  const homeScore = requireNonNegativeInt(input.homeScore, 'homeScore');
  const awayScore = requireNonNegativeInt(input.awayScore, 'awayScore');

  let winner: string | null = null;
  if (homeScore > awayScore) {
    winner = match.home_team_id;
  } else if (awayScore > homeScore) {
    winner = match.away_team_id;
  }
  if (winner === null && match.stage !== 'group') {
    throw new ValidationError('A knockout match cannot end level; enter a decisive score.');
  }

  const updated = await tournamentRepo.updateMatchResult(matchId, {
    home_score: homeScore,
    away_score: awayScore,
    winner_team_id: winner,
    status: 'played',
  });
  return toMatchResponse(updated);
}

export async function listEvents(tournamentId: string, matchId: string): Promise<MatchEventResponse[]> {
  await findMatchInTournament(tournamentId, matchId);
  return (await tournamentRepo.findEventsByMatch(matchId)).map(toEventResponse);
}

// Records a goal (optionally with an assist), a card (with colour) or a save.
// References are validated against the Sports clubs and players: the team must be
// one of the match's two clubs and the player(s) must belong to that team.
export async function recordEvent(
  tournamentId: string,
  matchId: string,
  input: RecordEventInput,
  createdBy: string,
): Promise<MatchEventResponse> {
  const match = await findMatchInTournament(tournamentId, matchId);
  if (match.home_team_id === null || match.away_team_id === null) {
    throw new ValidationError('Both clubs must be assigned before events can be recorded.');
  }

  const type = requireEnum(input.type, MATCH_EVENT_TYPES, 'type');
  const teamId = requireString(input.teamId, 'teamId');
  const playerId = requireString(input.playerId, 'playerId');
  const minute = requireNonNegativeInt(input.minute, 'minute');

  if (teamId !== match.home_team_id && teamId !== match.away_team_id) {
    throw new ValidationError('teamId must be one of the two clubs in this match.');
  }
  const player = await teamRepo.findPlayerById(playerId);
  if (!player) {
    throw new ValidationError('playerId does not reference an existing player.');
  }
  if (player.team_id !== teamId) {
    throw new ValidationError('playerId does not belong to the given teamId.');
  }

  let cardColour: CardColour | null = null;
  if (type === 'card') {
    cardColour = requireEnum(input.cardColour, CARD_COLOURS, 'cardColour');
  } else if (input.cardColour !== undefined && input.cardColour !== null) {
    throw new ValidationError('cardColour is only valid for card events.');
  }

  let assistPlayerId: string | null = null;
  if (input.assistPlayerId !== undefined && input.assistPlayerId !== null) {
    if (type !== 'goal') {
      throw new ValidationError('assistPlayerId is only valid for goal events.');
    }
    assistPlayerId = requireString(input.assistPlayerId, 'assistPlayerId');
    if (assistPlayerId === playerId) {
      throw new ValidationError('A player cannot assist their own goal.');
    }
    const assist = await teamRepo.findPlayerById(assistPlayerId);
    if (!assist) {
      throw new ValidationError('assistPlayerId does not reference an existing player.');
    }
    if (assist.team_id !== teamId) {
      throw new ValidationError('assistPlayerId does not belong to the given teamId.');
    }
  }

  const row = await tournamentRepo.createEvent({
    id: crypto.randomUUID(),
    match_id: matchId,
    type,
    team_id: teamId,
    player_id: playerId,
    assist_player_id: assistPlayerId,
    minute,
    card_colour: cardColour,
    created_by: createdBy,
  });
  return toEventResponse(row);
}

// --- Standings (computed on read) ---

function emptyStanding(teamId: string, name: string, code: string): StandingRow {
  return {
    teamId,
    name,
    code,
    played: 0,
    won: 0,
    drawn: 0,
    lost: 0,
    goalsFor: 0,
    goalsAgainst: 0,
    goalDifference: 0,
    points: 0,
  };
}

export async function getStandings(tournamentId: string): Promise<GroupStandingsResponse[]> {
  await getTournamentRowOrThrow(tournamentId);

  const groups = await tournamentRepo.findGroupsByTournament(tournamentId);
  if (groups.length === 0) {
    return [];
  }

  const teams = await tournamentRepo.findTeamsByTournament(tournamentId);
  const matches = await tournamentRepo.findMatchesByTournament(tournamentId, { stage: 'group' });

  return groups.map((group) => {
    const table = new Map<string, StandingRow>();
    for (const team of teams.filter((t) => t.group_id === group.id)) {
      table.set(team.team_id, emptyStanding(team.team_id, team.name, team.code));
    }

    const played = matches.filter(
      (m) =>
        m.group_id === group.id &&
        m.status === 'played' &&
        m.home_team_id !== null &&
        m.away_team_id !== null &&
        m.home_score !== null &&
        m.away_score !== null,
    );

    for (const m of played) {
      const home = table.get(m.home_team_id as string);
      const away = table.get(m.away_team_id as string);
      if (!home || !away) {
        continue;
      }
      const hs = m.home_score as number;
      const as = m.away_score as number;
      home.played += 1;
      away.played += 1;
      home.goalsFor += hs;
      home.goalsAgainst += as;
      away.goalsFor += as;
      away.goalsAgainst += hs;
      if (hs > as) {
        home.won += 1;
        home.points += POINTS_WIN;
        away.lost += 1;
      } else if (as > hs) {
        away.won += 1;
        away.points += POINTS_WIN;
        home.lost += 1;
      } else {
        home.drawn += 1;
        away.drawn += 1;
        home.points += POINTS_DRAW;
        away.points += POINTS_DRAW;
      }
    }

    const standings = Array.from(table.values());
    for (const s of standings) {
      s.goalDifference = s.goalsFor - s.goalsAgainst;
    }
    standings.sort(
      (a, b) =>
        b.points - a.points ||
        b.goalDifference - a.goalDifference ||
        b.goalsFor - a.goalsFor ||
        a.name.localeCompare(b.name),
    );

    return { groupId: group.id, groupName: group.name, ordinal: group.ordinal, standings };
  });
}

// --- Leaders (computed on read) ---

function bump(
  map: Map<string, LeaderEntry>,
  playerId: string,
  playerName: string,
  teamId: string,
  teamName: string,
): void {
  const entry = map.get(playerId) ?? { playerId, playerName, teamId, teamName, count: 0 };
  entry.count += 1;
  map.set(playerId, entry);
}

function topEntries(map: Map<string, LeaderEntry>): LeaderEntry[] {
  return Array.from(map.values())
    .sort((a, b) => b.count - a.count || a.playerName.localeCompare(b.playerName))
    .slice(0, LEADERS_LIMIT);
}

// Per-keeper tally accumulated while scanning save events. matchIds dedupes the
// matches a keeper appears in (a keeper can record several saves in one match).
interface GoalkeeperAccumulator {
  playerId: string;
  playerName: string;
  teamId: string;
  teamName: string;
  saves: number;
  matchIds: Set<string>;
}

// Finalises the keeper tally: saves is the raw count, while goalsConceded,
// cleanSheets and matches are derived only from matches that both have a save by
// this keeper (our only keeper-to-match link, absent a lineup) and a recorded
// result. Ranked by saves, then fewest conceded, then most clean sheets.
function rankGoalkeepers(
  keepers: Map<string, GoalkeeperAccumulator>,
  matchById: Map<string, MatchRow>,
): GoalkeeperEntry[] {
  return Array.from(keepers.values())
    .map((gk) => {
      let goalsConceded = 0;
      let cleanSheets = 0;
      let matches = 0;
      for (const matchId of gk.matchIds) {
        const m = matchById.get(matchId);
        if (!m || m.status !== 'played' || m.home_score === null || m.away_score === null) {
          continue;
        }
        const conceded =
          gk.teamId === m.home_team_id ? (m.away_score as number) : (m.home_score as number);
        goalsConceded += conceded;
        if (conceded === 0) {
          cleanSheets += 1;
        }
        matches += 1;
      }
      return {
        playerId: gk.playerId,
        playerName: gk.playerName,
        teamId: gk.teamId,
        teamName: gk.teamName,
        saves: gk.saves,
        goalsConceded,
        cleanSheets,
        matches,
      };
    })
    .sort(
      (a, b) =>
        b.saves - a.saves ||
        a.goalsConceded - b.goalsConceded ||
        b.cleanSheets - a.cleanSheets ||
        a.playerName.localeCompare(b.playerName),
    )
    .slice(0, LEADERS_LIMIT);
}

export async function getLeaders(tournamentId: string): Promise<LeadersResponse> {
  await getTournamentRowOrThrow(tournamentId);

  const events = await tournamentRepo.findEventsByTournament(tournamentId);
  const matchById = new Map(
    (await tournamentRepo.findMatchesByTournament(tournamentId)).map((m) => [m.id, m]),
  );

  const scorers = new Map<string, LeaderEntry>();
  const assists = new Map<string, LeaderEntry>();
  const saves = new Map<string, LeaderEntry>();
  const keepers = new Map<string, GoalkeeperAccumulator>();
  const cards = new Map<string, CardLeaderEntry>();

  for (const e of events) {
    if (e.type === 'goal') {
      bump(scorers, e.player_id, e.player_display_name, e.team_id, e.team_name);
      if (e.assist_player_id) {
        bump(assists, e.assist_player_id, e.assist_player_name ?? '', e.team_id, e.team_name);
      }
    } else if (e.type === 'save') {
      bump(saves, e.player_id, e.player_display_name, e.team_id, e.team_name);
      const gk = keepers.get(e.player_id) ?? {
        playerId: e.player_id,
        playerName: e.player_display_name,
        teamId: e.team_id,
        teamName: e.team_name,
        saves: 0,
        matchIds: new Set<string>(),
      };
      gk.saves += 1;
      gk.matchIds.add(e.match_id);
      keepers.set(e.player_id, gk);
    } else if (e.type === 'card') {
      const card = cards.get(e.player_id) ?? {
        playerId: e.player_id,
        playerName: e.player_display_name,
        teamId: e.team_id,
        teamName: e.team_name,
        yellow: 0,
        red: 0,
      };
      if (e.card_colour === 'yellow') {
        card.yellow += 1;
      } else if (e.card_colour === 'red') {
        card.red += 1;
      }
      cards.set(e.player_id, card);
    }
  }

  return {
    topScorers: topEntries(scorers),
    topAssists: topEntries(assists),
    topSaves: topEntries(saves),
    bestGoalkeepers: rankGoalkeepers(keepers, matchById),
    cards: Array.from(cards.values())
      .sort((a, b) => b.red - a.red || b.yellow - a.yellow || a.playerName.localeCompare(b.playerName))
      .slice(0, LEADERS_LIMIT),
  };
}

// --- Advance ---

export async function advanceTournament(tournamentId: string): Promise<TournamentDetailResponse> {
  const tournament = await getTournamentRowOrThrow(tournamentId);

  if (tournament.status === 'group_stage') {
    await advanceGroupStage(tournament);
  } else if (tournament.status === 'knockout') {
    await advanceKnockout(tournament);
  } else {
    throw new ConflictError(`A ${tournament.status} tournament cannot be advanced.`);
  }

  return getTournament(tournamentId);
}

async function advanceGroupStage(tournament: TournamentRow): Promise<void> {
  const groupMatches = await tournamentRepo.findMatchesByTournament(tournament.id, { stage: 'group' });
  if (groupMatches.length === 0) {
    throw new ConflictError('This tournament has no group stage.');
  }
  if (groupMatches.some((m) => m.status !== 'played')) {
    throw new ConflictError('All group matches must be played before advancing to the knockout stage.');
  }

  const standings = await getStandings(tournament.id);
  const advancePerGroup = tournament.advance_per_group ?? 1;

  // Interleave qualifiers by finishing position so group winners are spread out
  // (all firsts, then all seconds, ...).
  const qualifiers: string[] = [];
  for (let pos = 0; pos < advancePerGroup; pos += 1) {
    for (const group of standings) {
      const row = group.standings[pos];
      if (row) {
        qualifiers.push(row.teamId);
      }
    }
  }
  if (qualifiers.length < 2) {
    throw new ConflictError('Not enough qualifiers to form a knockout bracket.');
  }

  await generateKnockoutBracket(tournament.id, qualifiers);
  await tournamentRepo.updateStatus(tournament.id, 'knockout');
}

async function advanceKnockout(tournament: TournamentRow): Promise<void> {
  const matches = await tournamentRepo.findMatchesByTournament(tournament.id);
  const knockout = matches.filter((m) => m.stage !== 'group');
  if (knockout.length === 0) {
    throw new ConflictError('This tournament has no knockout stage yet.');
  }

  const realRounds = Array.from(
    new Set(knockout.filter((m) => m.stage !== 'third_place').map((m) => m.round)),
  ).sort((a, b) => a - b);

  // The current round is the lowest one that is not yet fully played.
  let current: number | null = null;
  for (const r of realRounds) {
    const roundMatches = knockout.filter((m) => m.stage !== 'third_place' && m.round === r);
    if (roundMatches.some((m) => m.status !== 'played')) {
      current = r;
      break;
    }
  }

  // Every real round is played: the final is decided, so the tournament is done.
  if (current === null) {
    await tournamentRepo.updateStatus(tournament.id, 'complete');
    return;
  }

  const currentMatches = knockout.filter((m) => m.stage !== 'third_place' && m.round === current);
  // Only unplayed matches matter here: a bye is already played with one empty
  // slot and must not be treated as awaiting a feeder.
  const pending = currentMatches.filter((m) => m.status !== 'played');
  const needsPopulating = pending.some((m) => m.home_team_id === null || m.away_team_id === null);
  if (!needsPopulating) {
    throw new ConflictError(
      `Record all results for the current round before advancing (${pending.length} match(es) remaining).`,
    );
  }

  // The current round still has TBD slots: fill them from the previous round's
  // winners. That round must already be complete (it precedes the current one).
  const prevRound = current - 1;
  const prevMatches = knockout.filter((m) => m.stage !== 'third_place' && m.round === prevRound);
  if (prevMatches.length === 0 || prevMatches.some((m) => m.status !== 'played')) {
    throw new ConflictError('The previous round must be complete before the next can be populated.');
  }

  for (const pm of prevMatches) {
    if (!pm.next_match_id || !pm.winner_team_id) {
      continue;
    }
    const slotEven = (pm.bracket_slot ?? 0) % 2 === 0;
    await tournamentRepo.setMatchTeams(
      pm.next_match_id,
      slotEven ? { home_team_id: pm.winner_team_id } : { away_team_id: pm.winner_team_id },
    );
  }

  // Route the two semi-final losers into the third-place match.
  if (prevMatches[0].stage === 'semi_final') {
    const third = knockout.find((m) => m.stage === 'third_place');
    if (third) {
      const losers = prevMatches
        .slice()
        .sort((a, b) => (a.bracket_slot ?? 0) - (b.bracket_slot ?? 0))
        .map((m) => (m.winner_team_id === m.home_team_id ? m.away_team_id : m.home_team_id))
        .filter((x): x is string => Boolean(x));
      if (losers[0]) {
        await tournamentRepo.setMatchTeams(third.id, { home_team_id: losers[0] });
      }
      if (losers[1]) {
        await tournamentRepo.setMatchTeams(third.id, { away_team_id: losers[1] });
      }
    }
  }
}
