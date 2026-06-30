import {
  CardColour,
  MatchEventType,
  MatchStage,
  MatchStatus,
  TournamentFormat,
  TournamentStatus,
} from '../../common/types';

export type { MatchStage, MatchStatus, MatchEventType, CardColour } from '../../common/types';

export const TOURNAMENT_FORMATS: readonly TournamentFormat[] = ['group_knockout', 'knockout'] as const;
export const TOURNAMENT_STATUSES: readonly TournamentStatus[] = ['draft', 'group_stage', 'knockout', 'complete'] as const;
export const MATCH_STAGES: readonly MatchStage[] = [
  'group',
  'round_of_32',
  'round_of_16',
  'quarter_final',
  'semi_final',
  'final',
  'third_place',
] as const;
export const MATCH_STATUSES: readonly MatchStatus[] = ['scheduled', 'played'] as const;
export const MATCH_EVENT_TYPES: readonly MatchEventType[] = ['goal', 'card', 'save'] as const;
export const CARD_COLOURS: readonly CardColour[] = ['yellow', 'red'] as const;

// A straight knockout caps at 32 clubs (a round_of_32 bracket). Larger fields
// would need deeper stages than the schema's stage enum allows.
export const MAX_KNOCKOUT_CLUBS = 32;

// --- Request inputs ---

export interface CreateTournamentInput {
  name?: unknown;
  format?: unknown;
  clubIds?: unknown;
  numGroups?: unknown;
  advancePerGroup?: unknown;
}

// --- Responses ---

export interface TournamentSummaryResponse {
  id: string;
  name: string;
  slug: string;
  format: TournamentFormat;
  status: TournamentStatus;
  numGroups: number | null;
  advancePerGroup: number | null;
  teamCount: number;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface TournamentGroupResponse {
  id: string;
  name: string;
  ordinal: number;
}

export interface TournamentTeamResponse {
  teamId: string;
  name: string;
  shortName: string;
  code: string;
  crestUrl: string | null;
  primaryColor: string;
  accentColor: string;
  groupId: string | null;
  seed: number | null;
}

export interface TournamentDetailResponse extends TournamentSummaryResponse {
  groups: TournamentGroupResponse[];
  teams: TournamentTeamResponse[];
}

export interface ListTournamentsQuery {
  search?: string;
  status?: string;
  page?: number;
  pageSize?: number;
}

export interface PaginatedTournaments {
  data: TournamentSummaryResponse[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

// --- Match, event, standings and leaders responses ---

export interface RecordResultInput {
  homeScore?: unknown;
  awayScore?: unknown;
}

export interface RecordEventInput {
  type?: unknown;
  teamId?: unknown;
  playerId?: unknown;
  assistPlayerId?: unknown;
  minute?: unknown;
  cardColour?: unknown;
}

// Sets or clears a match's schedule. A scheduledAt of null (or absent) clears the
// placement; setting requires scheduledAt plus a venue and referee so the three
// live scheduling rules can be enforced server-side.
export interface SetScheduleInput {
  scheduledAt?: unknown;
  venueId?: unknown;
  refereeId?: unknown;
}

export interface MatchResponse {
  id: string;
  tournamentId: string;
  stage: MatchStage;
  groupId: string | null;
  round: number;
  bracketSlot: number | null;
  homeTeamId: string | null;
  awayTeamId: string | null;
  homeTeamName: string | null;
  awayTeamName: string | null;
  homeScore: number | null;
  awayScore: number | null;
  winnerTeamId: string | null;
  nextMatchId: string | null;
  status: MatchStatus;
  scheduledAt: string | null;
  venueId: string | null;
  refereeId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface MatchEventResponse {
  id: string;
  matchId: string;
  type: MatchEventType;
  teamId: string;
  teamName: string;
  playerId: string;
  playerDisplayName: string;
  playerSquadNumber: number;
  assistPlayerId: string | null;
  assistPlayerName: string | null;
  minute: number;
  cardColour: CardColour | null;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}

export interface StandingRow {
  teamId: string;
  name: string;
  code: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
}

export interface GroupStandingsResponse {
  groupId: string;
  groupName: string;
  ordinal: number;
  standings: StandingRow[];
}

export interface LeaderEntry {
  playerId: string;
  playerName: string;
  teamId: string;
  teamName: string;
  count: number;
}

export interface CardLeaderEntry {
  playerId: string;
  playerName: string;
  teamId: string;
  teamName: string;
  yellow: number;
  red: number;
}

// A goalkeeper ranked by shot-stopping plus the defensive outcome of the matches
// we can actually tie them to. We have no per-match lineup, so a logged SAVE event
// is the only signal that a given keeper played a given match. goalsConceded,
// cleanSheets and matches therefore cover only matches where this keeper has at
// least one save AND a recorded result; saves is the raw count of all SAVE events.
export interface GoalkeeperEntry {
  playerId: string;
  playerName: string;
  teamId: string;
  teamName: string;
  saves: number;
  goalsConceded: number;
  cleanSheets: number;
  matches: number;
}

export interface LeadersResponse {
  topScorers: LeaderEntry[];
  topAssists: LeaderEntry[];
  // Kept for backward compatibility with the existing frontend contract.
  topSaves: LeaderEntry[];
  // The enriched "best goalkeeper" metric: saves plus goals conceded and clean
  // sheets over the matches we can attribute to the keeper.
  bestGoalkeepers: GoalkeeperEntry[];
  cards: CardLeaderEntry[];
}

// How many entries each leaders list returns.
export const LEADERS_LIMIT = 10;

// Points for a group-stage result.
export const POINTS_WIN = 3;
export const POINTS_DRAW = 1;

// --- Pure helpers (no I/O), shared by create and advance ---

export function slugify(name: string): string {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return base || 'tournament';
}

export function nextPowerOfTwo(n: number): number {
  let p = 1;
  while (p < n) {
    p *= 2;
  }
  return p;
}

// Standard single-elimination seed order for a bracket of `size` (a power of
// two). Returns the seeds (1-indexed) in bracket position order, so consecutive
// pairs are the round-one match-ups: e.g. size 8 -> [1,8,4,5,2,7,3,6], pairing
// 1v8, 4v5, 2v7, 3v6. This spreads the top seeds apart and pairs each low-half
// seed with a high-half seed, so byes (always the highest seeds) never meet.
export function seedOrder(size: number): number[] {
  let order = [1, 2];
  while (order.length < size) {
    const sum = order.length * 2 + 1;
    const next: number[] = [];
    for (const s of order) {
      next.push(s);
      next.push(sum - s);
    }
    order = next;
  }
  return order;
}

// Maps the number of matches in a knockout round to its stage label.
export function stageForMatchCount(count: number): MatchStage {
  switch (count) {
    case 1:
      return 'final';
    case 2:
      return 'semi_final';
    case 4:
      return 'quarter_final';
    case 8:
      return 'round_of_16';
    default:
      return 'round_of_32';
  }
}
