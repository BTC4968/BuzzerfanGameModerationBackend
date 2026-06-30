// Smart Resource Allocator / Time-Slot Mapper.
//
// A stateless scheduling engine: it receives the matches to place, the available
// venues (from Arena Set) and referee availability in the request body, and
// returns conflict-free time slots. Nothing is persisted — the frontend writes
// chosen slots back through the Game Mapper. See scheduling.rules.ts for the
// single source of truth on the hard constraints, which both the solver and the
// validation contract share so client and server can never disagree.

// ---------------------------------------------------------------------------
// Shared value objects
// ---------------------------------------------------------------------------

// An availability window, as ISO datetime strings on the wire.
export interface TimeWindowInput {
  start?: unknown;
  end?: unknown;
}

export interface MatchInput {
  id?: unknown;
  homeTeamId?: unknown;
  awayTeamId?: unknown;
}

export interface VenueInput {
  id?: unknown;
  name?: unknown;
  availability?: unknown; // TimeWindowInput[]
}

export interface RefereeInput {
  id?: unknown;
  name?: unknown;
  availability?: unknown; // TimeWindowInput[]
}

export interface ScheduleConfigInput {
  matchDurationMin?: unknown;
  venueBufferMin?: unknown;
  slotIntervalMin?: unknown;
}

export interface SuggestRequestInput {
  matches?: unknown;
  venues?: unknown;
  referees?: unknown;
  config?: unknown;
}

// A fully-placed assignment, both as solver output and as the unit the
// validator checks. Times are ISO datetime strings on the wire.
export interface AssignmentInput {
  matchId?: unknown;
  homeTeamId?: unknown;
  awayTeamId?: unknown;
  venueId?: unknown;
  refereeId?: unknown;
  start?: unknown;
  end?: unknown;
}

export interface ValidateRequestInput {
  assignments?: unknown;
  config?: unknown;
}

// ---------------------------------------------------------------------------
// Normalized internal shapes (parsed, epoch-ms based)
// ---------------------------------------------------------------------------

export interface TimeWindow {
  startMs: number;
  endMs: number;
}

export interface ScheduleConfig {
  matchDurationMin: number;
  venueBufferMin: number;
  slotIntervalMin: number;
}

// A placed match in normalized form — the unit every constraint predicate
// operates on. Used by both the solver (candidate placement) and the validator.
export interface ScheduledSlot {
  matchId: string;
  homeTeamId: string;
  awayTeamId: string;
  venueId: string;
  refereeId: string;
  startMs: number;
  endMs: number;
}

// ---------------------------------------------------------------------------
// Responses
// ---------------------------------------------------------------------------

export interface Assignment {
  matchId: string;
  venueId: string;
  venueName: string | null;
  refereeId: string;
  refereeName: string | null;
  start: string;
  end: string;
}

export interface UnscheduledMatch {
  matchId: string;
  reasons: string[];
}

export interface SuggestResponse {
  assignments: Assignment[];
  unscheduled: UnscheduledMatch[];
  config: ScheduleConfig;
}

export interface Violation {
  ruleId: string;
  scope: 'team' | 'referee' | 'venue';
  message: string;
  matchId: string;
  conflictsWith: string;
}

export interface ValidateResponse {
  valid: boolean;
  violations: Violation[];
}

// ---------------------------------------------------------------------------
// Defaults + the validation contract
// ---------------------------------------------------------------------------

export const SCHEDULE_DEFAULTS: ScheduleConfig = {
  matchDurationMin: 90,
  venueBufferMin: 30,
  slotIntervalMin: 15,
};

// The hard constraints, expressed as data so the frontend can validate a drag
// & drop locally before it ever reaches the backend. `kind` tells the UI which
// predicate to run; the same three rules are enforced server-side in
// scheduling.rules.ts. POST /api/scheduling/validate is the authoritative check.
export const SCHEDULING_RULES = {
  defaults: SCHEDULE_DEFAULTS,
  rules: [
    {
      id: 'team-one-per-day',
      scope: 'team',
      kind: 'same-day-exclusion',
      description: 'A team cannot play two matches on the same calendar day (UTC).',
    },
    {
      id: 'referee-no-overlap',
      scope: 'referee',
      kind: 'time-overlap',
      description: 'A referee cannot officiate two matches whose time ranges overlap.',
    },
    {
      id: 'venue-buffer',
      scope: 'venue',
      kind: 'min-gap',
      gapMinutes: SCHEDULE_DEFAULTS.venueBufferMin,
      description:
        'Consecutive matches at the same venue need at least a 30-minute buffer for cleanup and prep.',
    },
  ],
} as const;
