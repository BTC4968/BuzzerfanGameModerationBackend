import { ValidationError } from '../../common/errors';
import { requireString } from '../../common/validation';
import {
  Assignment,
  AssignmentInput,
  MatchInput,
  RefereeInput,
  ScheduleConfig,
  ScheduleConfigInput,
  ScheduledSlot,
  SCHEDULE_DEFAULTS,
  SuggestRequestInput,
  SuggestResponse,
  TimeWindow,
  TimeWindowInput,
  UnscheduledMatch,
  ValidateRequestInput,
  ValidateResponse,
  VenueInput,
} from './scheduling.model';
import { checkSlot } from './scheduling.rules';

const MINUTE_MS = 60_000;

// Sanity limits for the solver. The endpoint is admin-only, so these are
// hardening against accidental blow-up rather than a security boundary: the
// solver's cost is roughly matches x candidate-slots x referees, and a wide
// venue window with a small slot interval makes candidate-slots unbounded.
// Reject oversized requests up front with a clear 400 instead of churning.
const SOLVER_LIMITS = {
  maxMatches: 500,
  maxVenues: 100,
  maxReferees: 200,
  // Total candidate start times summed across every venue window. With the
  // 15-minute default interval this still allows weeks of continuous windows.
  maxCandidateSlots: 100_000,
};

// ---------------------------------------------------------------------------
// Parsing helpers
// ---------------------------------------------------------------------------

function requireIsoDateTime(value: unknown, field: string): number {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ValidationError(`${field} is required.`);
  }
  const ms = Date.parse(value);
  if (Number.isNaN(ms)) {
    throw new ValidationError(`${field} must be a valid ISO datetime.`);
  }
  return ms;
}

function requirePositiveInt(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0) {
    throw new ValidationError(`${field} must be a positive integer.`);
  }
  return value;
}

function requireArray(value: unknown, field: string): unknown[] {
  if (!Array.isArray(value)) {
    throw new ValidationError(`${field} must be an array.`);
  }
  return value;
}

function parseConfig(input: ScheduleConfigInput | undefined): ScheduleConfig {
  const raw = input ?? {};
  const matchDurationMin =
    raw.matchDurationMin === undefined
      ? SCHEDULE_DEFAULTS.matchDurationMin
      : requirePositiveInt(raw.matchDurationMin, 'config.matchDurationMin');
  const venueBufferMin =
    raw.venueBufferMin === undefined
      ? SCHEDULE_DEFAULTS.venueBufferMin
      : requireNonNegativeIntLocal(raw.venueBufferMin, 'config.venueBufferMin');
  const slotIntervalMin =
    raw.slotIntervalMin === undefined
      ? SCHEDULE_DEFAULTS.slotIntervalMin
      : requirePositiveInt(raw.slotIntervalMin, 'config.slotIntervalMin');
  return { matchDurationMin, venueBufferMin, slotIntervalMin };
}

function requireNonNegativeIntLocal(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new ValidationError(`${field} must be a non-negative integer.`);
  }
  return value;
}

function parseWindows(value: unknown, field: string): TimeWindow[] {
  const arr = requireArray(value, field);
  if (arr.length === 0) {
    throw new ValidationError(`${field} must contain at least one availability window.`);
  }
  return arr.map((w, i) => {
    const win = (w ?? {}) as TimeWindowInput;
    const startMs = requireIsoDateTime(win.start, `${field}[${i}].start`);
    const endMs = requireIsoDateTime(win.end, `${field}[${i}].end`);
    if (endMs <= startMs) {
      throw new ValidationError(`${field}[${i}].end must be after start.`);
    }
    return { startMs, endMs };
  });
}

interface ParsedMatch {
  id: string;
  homeTeamId: string;
  awayTeamId: string;
}

interface ParsedVenue {
  id: string;
  name: string | null;
  availability: TimeWindow[];
}

interface ParsedReferee {
  id: string;
  name: string | null;
  availability: TimeWindow[];
}

function parseMatches(value: unknown): ParsedMatch[] {
  const arr = requireArray(value, 'matches');
  if (arr.length === 0) {
    throw new ValidationError('matches must contain at least one match.');
  }
  return arr.map((m, i) => {
    const match = (m ?? {}) as MatchInput;
    const home = requireString(match.homeTeamId, `matches[${i}].homeTeamId`);
    const away = requireString(match.awayTeamId, `matches[${i}].awayTeamId`);
    if (home === away) {
      throw new ValidationError(`matches[${i}] cannot have the same home and away team.`);
    }
    return {
      id: requireString(match.id, `matches[${i}].id`),
      homeTeamId: home,
      awayTeamId: away,
    };
  });
}

function parseVenues(value: unknown): ParsedVenue[] {
  const arr = requireArray(value, 'venues');
  if (arr.length === 0) {
    throw new ValidationError('venues must contain at least one venue.');
  }
  return arr.map((v, i) => {
    const venue = (v ?? {}) as VenueInput;
    return {
      id: requireString(venue.id, `venues[${i}].id`),
      name: typeof venue.name === 'string' ? venue.name : null,
      availability: parseWindows(venue.availability, `venues[${i}].availability`),
    };
  });
}

function parseReferees(value: unknown): ParsedReferee[] {
  const arr = requireArray(value, 'referees');
  if (arr.length === 0) {
    throw new ValidationError('referees must contain at least one referee.');
  }
  return arr.map((r, i) => {
    const ref = (r ?? {}) as RefereeInput;
    return {
      id: requireString(ref.id, `referees[${i}].id`),
      name: typeof ref.name === 'string' ? ref.name : null,
      availability: parseWindows(ref.availability, `referees[${i}].availability`),
    };
  });
}

// ---------------------------------------------------------------------------
// Solver: greedy constraint satisfaction
// ---------------------------------------------------------------------------

function refereeCovers(ref: ParsedReferee, startMs: number, endMs: number): boolean {
  return ref.availability.some((w) => w.startMs <= startMs && w.endMs >= endMs);
}

// Candidate start times within a venue window, stepped by the slot interval, for
// a match of the given duration. Aligned to the window start so output is stable.
function* candidateStarts(
  windows: TimeWindow[],
  durationMs: number,
  intervalMs: number,
): Generator<number> {
  for (const w of windows) {
    for (let s = w.startMs; s + durationMs <= w.endMs; s += intervalMs) {
      yield s;
    }
  }
}

// How many candidate starts candidateStarts() would yield, without materializing
// them — used to reject a request before the solver churns through the slots.
function countCandidateStarts(
  windows: TimeWindow[],
  durationMs: number,
  intervalMs: number,
): number {
  let total = 0;
  for (const w of windows) {
    const span = w.endMs - durationMs - w.startMs;
    if (span >= 0) {
      total += Math.floor(span / intervalMs) + 1;
    }
  }
  return total;
}

// Reject oversized requests with a 400 before the solver runs. See SOLVER_LIMITS.
function enforceSolverLimits(
  matches: ParsedMatch[],
  venues: ParsedVenue[],
  referees: ParsedReferee[],
  durationMs: number,
  intervalMs: number,
): void {
  if (matches.length > SOLVER_LIMITS.maxMatches) {
    throw new ValidationError(`matches must contain at most ${SOLVER_LIMITS.maxMatches} entries.`);
  }
  if (venues.length > SOLVER_LIMITS.maxVenues) {
    throw new ValidationError(`venues must contain at most ${SOLVER_LIMITS.maxVenues} entries.`);
  }
  if (referees.length > SOLVER_LIMITS.maxReferees) {
    throw new ValidationError(
      `referees must contain at most ${SOLVER_LIMITS.maxReferees} entries.`,
    );
  }
  let candidateSlots = 0;
  for (const venue of venues) {
    candidateSlots += countCandidateStarts(venue.availability, durationMs, intervalMs);
    if (candidateSlots > SOLVER_LIMITS.maxCandidateSlots) {
      throw new ValidationError(
        `Too many candidate time slots (limit ${SOLVER_LIMITS.maxCandidateSlots}); ` +
          'narrow the venue availability windows or increase config.slotIntervalMin.',
      );
    }
  }
}

export function suggestSchedule(input: SuggestRequestInput): SuggestResponse {
  const config = parseConfig(input.config as ScheduleConfigInput | undefined);
  const matches = parseMatches(input.matches);
  const venues = parseVenues(input.venues);
  const referees = parseReferees(input.referees);

  const durationMs = config.matchDurationMin * MINUTE_MS;
  const intervalMs = config.slotIntervalMin * MINUTE_MS;

  enforceSolverLimits(matches, venues, referees, durationMs, intervalMs);

  // Most-constrained-first: teams that appear in many matches are the hardest to
  // place (the one-per-day rule bites sooner), so schedule them earliest.
  const teamLoad = new Map<string, number>();
  for (const m of matches) {
    teamLoad.set(m.homeTeamId, (teamLoad.get(m.homeTeamId) ?? 0) + 1);
    teamLoad.set(m.awayTeamId, (teamLoad.get(m.awayTeamId) ?? 0) + 1);
  }
  const ordered = [...matches].sort(
    (a, b) =>
      (teamLoad.get(b.homeTeamId)! + teamLoad.get(b.awayTeamId)!) -
      (teamLoad.get(a.homeTeamId)! + teamLoad.get(a.awayTeamId)!),
  );

  const placed: ScheduledSlot[] = [];
  const assignments: Assignment[] = [];
  const unscheduled: UnscheduledMatch[] = [];

  for (const match of ordered) {
    let bestSlot: { slot: ScheduledSlot; venue: ParsedVenue; referee: ParsedReferee } | null = null;
    let sawCandidateSlot = false;
    let sawAvailableReferee = false;
    const blockedRules = new Set<string>();

    outer: for (const venue of venues) {
      for (const startMs of candidateStarts(venue.availability, durationMs, intervalMs)) {
        sawCandidateSlot = true;
        const endMs = startMs + durationMs;

        for (const referee of referees) {
          if (!refereeCovers(referee, startMs, endMs)) {
            continue;
          }
          sawAvailableReferee = true;

          const slot: ScheduledSlot = {
            matchId: match.id,
            homeTeamId: match.homeTeamId,
            awayTeamId: match.awayTeamId,
            venueId: venue.id,
            refereeId: referee.id,
            startMs,
            endMs,
          };

          const violations = checkSlot(slot, placed, config);
          if (violations.length === 0) {
            bestSlot = { slot, venue, referee };
            break outer;
          }
          for (const v of violations) {
            blockedRules.add(v.ruleId);
          }
        }
      }
    }

    if (bestSlot) {
      placed.push(bestSlot.slot);
      assignments.push({
        matchId: match.id,
        venueId: bestSlot.venue.id,
        venueName: bestSlot.venue.name,
        refereeId: bestSlot.referee.id,
        refereeName: bestSlot.referee.name,
        start: new Date(bestSlot.slot.startMs).toISOString(),
        end: new Date(bestSlot.slot.endMs).toISOString(),
      });
    } else {
      unscheduled.push({
        matchId: match.id,
        reasons: explainFailure(config, sawCandidateSlot, sawAvailableReferee, blockedRules),
      });
    }
  }

  // Restore input order for assignments so the response is predictable.
  const order = new Map(matches.map((m, i) => [m.id, i]));
  assignments.sort((a, b) => order.get(a.matchId)! - order.get(b.matchId)!);
  unscheduled.sort((a, b) => order.get(a.matchId)! - order.get(b.matchId)!);

  return { assignments, unscheduled, config };
}

function explainFailure(
  config: ScheduleConfig,
  sawCandidateSlot: boolean,
  sawAvailableReferee: boolean,
  blockedRules: Set<string>,
): string[] {
  const reasons: string[] = [];
  if (!sawCandidateSlot) {
    reasons.push(
      `No venue availability window long enough for a ${config.matchDurationMin}-minute match.`,
    );
    return reasons;
  }
  if (!sawAvailableReferee) {
    reasons.push('No referee available during any open venue slot.');
  }
  if (blockedRules.has('team-one-per-day')) {
    reasons.push('Every open slot falls on a day a team is already playing.');
  }
  if (blockedRules.has('referee-no-overlap')) {
    reasons.push('Every available referee already officiates an overlapping match.');
  }
  if (blockedRules.has('venue-buffer')) {
    reasons.push(`Every open slot is within the ${config.venueBufferMin}-minute venue buffer.`);
  }
  if (reasons.length === 0) {
    reasons.push('No conflict-free slot could be found with the supplied resources.');
  }
  return reasons;
}

// ---------------------------------------------------------------------------
// Validator: authoritative re-check of proposed assignments
// ---------------------------------------------------------------------------

function parseAssignments(value: unknown): ScheduledSlot[] {
  const arr = requireArray(value, 'assignments');
  if (arr.length === 0) {
    throw new ValidationError('assignments must contain at least one assignment.');
  }
  return arr.map((a, i) => {
    const slot = (a ?? {}) as AssignmentInput;
    const startMs = requireIsoDateTime(slot.start, `assignments[${i}].start`);
    const endMs = requireIsoDateTime(slot.end, `assignments[${i}].end`);
    if (endMs <= startMs) {
      throw new ValidationError(`assignments[${i}].end must be after start.`);
    }
    return {
      matchId: requireString(slot.matchId, `assignments[${i}].matchId`),
      homeTeamId: requireString(slot.homeTeamId, `assignments[${i}].homeTeamId`),
      awayTeamId: requireString(slot.awayTeamId, `assignments[${i}].awayTeamId`),
      venueId: requireString(slot.venueId, `assignments[${i}].venueId`),
      refereeId: requireString(slot.refereeId, `assignments[${i}].refereeId`),
      startMs,
      endMs,
    };
  });
}

// Validates a set of proposed assignments against each other. The frontend
// includes the dragged slot in this set to check a drop before committing it.
// Pairs are checked once (i < j) so a conflict is not reported twice.
export function validateAssignments(input: ValidateRequestInput): ValidateResponse {
  const config = parseConfig(input.config as ScheduleConfigInput | undefined);
  const slots = parseAssignments(input.assignments);

  const violations = [];
  for (let i = 0; i < slots.length; i += 1) {
    const earlier = slots.slice(0, i);
    violations.push(...checkSlot(slots[i], earlier, config));
  }

  return { valid: violations.length === 0, violations };
}
