import crypto from 'crypto';
import { MatchStage, MatchStatus } from '../../common/types';
import { NotFoundError, ValidationError } from '../../common/errors';
import { toIsoUtc } from '../../common/datetime';
import { requireEnum, requireString } from '../../common/validation';
import * as teamRepo from '../teams/team.repository';
import * as tournamentRepo from './tournament.repository';
import { TournamentRow, TournamentTeamRow } from './tournament.repository';
import {
  CreateTournamentInput,
  ListTournamentsQuery,
  MAX_KNOCKOUT_CLUBS,
  PaginatedTournaments,
  TOURNAMENT_FORMATS,
  TOURNAMENT_STATUSES,
  TournamentDetailResponse,
  TournamentSummaryResponse,
  TournamentTeamResponse,
  nextPowerOfTwo,
  seedOrder,
  slugify,
  stageForMatchCount,
} from './tournament.model';

function toSummary(row: TournamentRow): TournamentSummaryResponse {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    format: row.format,
    status: row.status,
    numGroups: row.num_groups,
    advancePerGroup: row.advance_per_group,
    teamCount: row.team_count,
    createdBy: row.created_by,
    createdAt: toIsoUtc(row.created_at) as string,
    updatedAt: toIsoUtc(row.updated_at) as string,
  };
}

function toTeamResponse(row: TournamentTeamRow): TournamentTeamResponse {
  return {
    teamId: row.team_id,
    name: row.name,
    shortName: row.short_name,
    code: row.code,
    crestUrl: row.crest_url,
    primaryColor: row.primary_color,
    accentColor: row.accent_color,
    groupId: row.group_id,
    seed: row.seed,
  };
}

function requirePositiveInt(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    throw new ValidationError(`${field} must be a positive integer.`);
  }
  return value;
}

// Validates the selected clubs: an array of at least two distinct, existing club
// ids. Existence is checked here rather than relying on the database, since remote
// Turso may not enforce foreign keys.
async function validateClubIds(value: unknown): Promise<string[]> {
  if (!Array.isArray(value) || value.length < 2) {
    throw new ValidationError('clubIds must be an array of at least two club ids.');
  }
  const ids: string[] = [];
  for (const entry of value) {
    if (typeof entry !== 'string' || entry.trim().length === 0) {
      throw new ValidationError('clubIds must all be non-empty strings.');
    }
    ids.push(entry);
  }
  if (new Set(ids).size !== ids.length) {
    throw new ValidationError('clubIds must not contain duplicate clubs.');
  }
  for (const id of ids) {
    if (!(await teamRepo.findById(id))) {
      throw new ValidationError(`clubIds references an unknown club: ${id}.`);
    }
  }
  return ids;
}

function validateGroupConfig(clubCount: number, numGroups: number, advancePerGroup: number): void {
  if (clubCount < numGroups * 2) {
    throw new ValidationError('Not enough clubs: each group needs at least two clubs.');
  }
  const minGroupSize = Math.floor(clubCount / numGroups);
  if (advancePerGroup >= minGroupSize) {
    throw new ValidationError('advancePerGroup must be fewer than the smallest group size.');
  }
  if (numGroups * advancePerGroup < 2) {
    throw new ValidationError('The group stage must produce at least two qualifying clubs.');
  }
}

async function uniqueSlug(base: string): Promise<string> {
  let candidate = base;
  let suffix = 2;
  while (await tournamentRepo.findBySlug(candidate)) {
    candidate = `${base}-${suffix}`;
    suffix += 1;
  }
  return candidate;
}

// --- Knockout bracket generation (pure plan, then persisted) ---

interface PlannedMatch {
  id: string;
  stage: MatchStage;
  round: number;
  bracketSlot: number;
  homeTeamId: string | null;
  awayTeamId: string | null;
  winnerTeamId: string | null;
  status: MatchStatus;
  nextMatchId: string | null;
}

// Builds and persists a full single-elimination bracket for the given clubs in
// seed order (index 0 = top seed). Pads to the next power of two with byes, which
// always fall to the highest seeds and auto-advance their opponent. Later rounds
// start with TBD (null) slots wired by next_match_id; a third-place match is added
// whenever there are semi-finals. Shared by knockout create and group_knockout
// advance.
export async function generateKnockoutBracket(tournamentId: string, orderedTeamIds: string[]): Promise<void> {
  const n = orderedTeamIds.length;
  const size = nextPowerOfTwo(n);
  const rounds = Math.log2(size);

  // seededTeamIds[s-1] is the club for seed s, or null for a bye.
  const seededTeamIds: (string | null)[] = [];
  for (let s = 1; s <= size; s += 1) {
    seededTeamIds.push(s <= n ? orderedTeamIds[s - 1] : null);
  }

  const roundMatches: PlannedMatch[][] = [];
  let matchesInRound = size / 2;
  for (let r = 0; r < rounds; r += 1) {
    const arr: PlannedMatch[] = [];
    for (let slot = 0; slot < matchesInRound; slot += 1) {
      arr.push({
        id: crypto.randomUUID(),
        stage: stageForMatchCount(matchesInRound),
        round: r + 1,
        bracketSlot: slot,
        homeTeamId: null,
        awayTeamId: null,
        winnerTeamId: null,
        status: 'scheduled',
        nextMatchId: null,
      });
    }
    roundMatches.push(arr);
    matchesInRound /= 2;
  }

  // Wire each match to its successor in the next round (slot -> floor(slot / 2)).
  for (let r = 0; r < rounds - 1; r += 1) {
    for (let slot = 0; slot < roundMatches[r].length; slot += 1) {
      roundMatches[r][slot].nextMatchId = roundMatches[r + 1][Math.floor(slot / 2)].id;
    }
  }

  // Place seeds into the round-one match-ups.
  const order = seedOrder(size);
  for (let i = 0; i < size / 2; i += 1) {
    roundMatches[0][i].homeTeamId = seededTeamIds[order[2 * i] - 1];
    roundMatches[0][i].awayTeamId = seededTeamIds[order[2 * i + 1] - 1];
  }

  // Resolve byes: a round-one match with exactly one club present is already won,
  // and that club is pushed into its next-round slot.
  for (let i = 0; i < roundMatches[0].length; i += 1) {
    const m = roundMatches[0][i];
    const homeNull = m.homeTeamId === null;
    const awayNull = m.awayTeamId === null;
    if (homeNull !== awayNull) {
      const present = (m.homeTeamId ?? m.awayTeamId) as string;
      m.winnerTeamId = present;
      m.status = 'played';
      if (rounds > 1) {
        const next = roundMatches[1][Math.floor(i / 2)];
        if (i % 2 === 0) {
          next.homeTeamId = present;
        } else {
          next.awayTeamId = present;
        }
      }
    }
  }

  // Persist final round first so next_match_id always references an existing row.
  for (let r = rounds - 1; r >= 0; r -= 1) {
    for (const m of roundMatches[r]) {
      await tournamentRepo.createMatch({
        id: m.id,
        tournament_id: tournamentId,
        stage: m.stage,
        group_id: null,
        round: m.round,
        bracket_slot: m.bracketSlot,
        home_team_id: m.homeTeamId,
        away_team_id: m.awayTeamId,
        home_score: null,
        away_score: null,
        winner_team_id: m.winnerTeamId,
        next_match_id: m.nextMatchId,
        status: m.status,
        scheduled_at: null,
      });
    }
  }

  // Optional third-place match, played by the two semi-final losers (routed on
  // advance). Only meaningful once there are semi-finals.
  if (size >= 4) {
    await tournamentRepo.createMatch({
      id: crypto.randomUUID(),
      tournament_id: tournamentId,
      stage: 'third_place',
      group_id: null,
      round: rounds,
      bracket_slot: 1,
      home_team_id: null,
      away_team_id: null,
      home_score: null,
      away_score: null,
      winner_team_id: null,
      next_match_id: null,
      status: 'scheduled',
      scheduled_at: null,
    });
  }
}

async function generateGroupStage(
  tournamentId: string,
  clubIds: string[],
  numGroups: number,
): Promise<void> {
  const groupIds: string[] = [];
  for (let i = 0; i < numGroups; i += 1) {
    const groupId = crypto.randomUUID();
    groupIds.push(groupId);
    await tournamentRepo.createGroup({
      id: groupId,
      tournament_id: tournamentId,
      name: `Group ${String.fromCharCode(65 + i)}`,
      ordinal: i + 1,
    });
  }

  // Distribute clubs across groups round-robin so the group sizes stay balanced.
  const members: string[][] = Array.from({ length: numGroups }, () => []);
  clubIds.forEach((clubId, index) => {
    members[index % numGroups].push(clubId);
  });

  for (let gi = 0; gi < numGroups; gi += 1) {
    for (const clubId of members[gi]) {
      await tournamentRepo.addTeam({
        id: crypto.randomUUID(),
        tournament_id: tournamentId,
        team_id: clubId,
        group_id: groupIds[gi],
        seed: null,
      });
    }
  }

  // Single round-robin within each group: every club plays every other once.
  for (let gi = 0; gi < numGroups; gi += 1) {
    const group = members[gi];
    for (let a = 0; a < group.length; a += 1) {
      for (let b = a + 1; b < group.length; b += 1) {
        await tournamentRepo.createMatch({
          id: crypto.randomUUID(),
          tournament_id: tournamentId,
          stage: 'group',
          group_id: groupIds[gi],
          round: 0,
          bracket_slot: null,
          home_team_id: group[a],
          away_team_id: group[b],
          home_score: null,
          away_score: null,
          winner_team_id: null,
          next_match_id: null,
          status: 'scheduled',
          scheduled_at: null,
        });
      }
    }
  }
}

// --- Public service API ---

export async function createTournament(
  input: CreateTournamentInput,
  createdBy: string,
): Promise<TournamentDetailResponse> {
  const name = requireString(input.name, 'name');
  const format = requireEnum(input.format, TOURNAMENT_FORMATS, 'format');
  const clubIds = await validateClubIds(input.clubIds);
  const slug = await uniqueSlug(slugify(name));
  const id = crypto.randomUUID();

  if (format === 'knockout') {
    if (clubIds.length > MAX_KNOCKOUT_CLUBS) {
      throw new ValidationError(`A knockout supports at most ${MAX_KNOCKOUT_CLUBS} clubs.`);
    }
    await tournamentRepo.create({
      id,
      name,
      slug,
      format,
      status: 'knockout',
      num_groups: null,
      advance_per_group: null,
      created_by: createdBy,
    });
    for (let i = 0; i < clubIds.length; i += 1) {
      await tournamentRepo.addTeam({
        id: crypto.randomUUID(),
        tournament_id: id,
        team_id: clubIds[i],
        group_id: null,
        seed: i + 1,
      });
    }
    await generateKnockoutBracket(id, clubIds);
  } else {
    const numGroups = requirePositiveInt(input.numGroups, 'numGroups');
    const advancePerGroup = requirePositiveInt(input.advancePerGroup, 'advancePerGroup');
    validateGroupConfig(clubIds.length, numGroups, advancePerGroup);
    await tournamentRepo.create({
      id,
      name,
      slug,
      format,
      status: 'group_stage',
      num_groups: numGroups,
      advance_per_group: advancePerGroup,
      created_by: createdBy,
    });
    await generateGroupStage(id, clubIds, numGroups);
  }

  return getTournament(id);
}

export async function listTournaments(query: ListTournamentsQuery): Promise<PaginatedTournaments> {
  const page = query.page && query.page > 0 ? Math.floor(query.page) : 1;
  const pageSize = query.pageSize && query.pageSize > 0 ? Math.min(Math.floor(query.pageSize), 100) : 20;

  if (query.status) {
    requireEnum(query.status, TOURNAMENT_STATUSES, 'status');
  }

  const { rows, total } = await tournamentRepo.findPage({
    search: query.search?.trim() || undefined,
    status: query.status,
    limit: pageSize,
    offset: (page - 1) * pageSize,
  });

  return {
    data: rows.map(toSummary),
    page,
    pageSize,
    total,
    totalPages: Math.ceil(total / pageSize),
  };
}

export async function getTournament(id: string): Promise<TournamentDetailResponse> {
  const row = await tournamentRepo.findById(id);
  if (!row) {
    throw new NotFoundError('Tournament');
  }
  const groups = (await tournamentRepo.findGroupsByTournament(id)).map((g) => ({
    id: g.id,
    name: g.name,
    ordinal: g.ordinal,
  }));
  const teams = (await tournamentRepo.findTeamsByTournament(id)).map(toTeamResponse);
  return { ...toSummary(row), groups, teams };
}

export async function getTournamentRowOrThrow(id: string): Promise<TournamentRow> {
  const row = await tournamentRepo.findById(id);
  if (!row) {
    throw new NotFoundError('Tournament');
  }
  return row;
}
