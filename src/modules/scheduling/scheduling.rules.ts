// Single source of truth for the three hard constraints. The solver
// (scheduling.service.ts) and the validator both call checkSlot, so a slot the
// solver would never produce is exactly a slot the validator rejects — client
// and server logic cannot drift. Mirror these predicates in the frontend using
// the contract from GET /api/scheduling/rules.

import { ScheduleConfig, ScheduledSlot, Violation } from './scheduling.model';

const MINUTE_MS = 60_000;

// UTC calendar day key (YYYY-MM-DD). Day boundaries are evaluated in UTC so the
// result is deterministic regardless of server timezone; this is documented in
// the validation contract.
function dayKey(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10);
}

function sharesTeam(a: ScheduledSlot, b: ScheduledSlot): boolean {
  return (
    a.homeTeamId === b.homeTeamId ||
    a.homeTeamId === b.awayTeamId ||
    a.awayTeamId === b.homeTeamId ||
    a.awayTeamId === b.awayTeamId
  );
}

function overlaps(a: ScheduledSlot, b: ScheduledSlot): boolean {
  return a.startMs < b.endMs && b.startMs < a.endMs;
}

// Separation between two slots in ms: positive when there is a real gap,
// negative when they overlap.
function gapMs(a: ScheduledSlot, b: ScheduledSlot): number {
  return Math.max(b.startMs - a.endMs, a.startMs - b.endMs);
}

// Constraint 1 — a team cannot play two matches on the same day.
function violatesTeamPerDay(a: ScheduledSlot, b: ScheduledSlot): boolean {
  return sharesTeam(a, b) && dayKey(a.startMs) === dayKey(b.startMs);
}

// Constraint 2 — a referee cannot officiate two matches at the same time.
function violatesRefereeOverlap(a: ScheduledSlot, b: ScheduledSlot): boolean {
  return a.refereeId === b.refereeId && overlaps(a, b);
}

// Constraint 3 — a buffer is required between matches at the same venue.
function violatesVenueBuffer(a: ScheduledSlot, b: ScheduledSlot, bufferMin: number): boolean {
  return a.venueId === b.venueId && gapMs(a, b) < bufferMin * MINUTE_MS;
}

// Every violation between two specific slots. A single pair can break more than
// one rule (e.g. same referee AND same venue too close together).
export function checkPair(
  candidate: ScheduledSlot,
  other: ScheduledSlot,
  config: ScheduleConfig,
): Violation[] {
  const violations: Violation[] = [];

  if (violatesTeamPerDay(candidate, other)) {
    violations.push({
      ruleId: 'team-one-per-day',
      scope: 'team',
      message: 'A team is already scheduled to play on this day.',
      matchId: candidate.matchId,
      conflictsWith: other.matchId,
    });
  }

  if (violatesRefereeOverlap(candidate, other)) {
    violations.push({
      ruleId: 'referee-no-overlap',
      scope: 'referee',
      message: 'The referee is already officiating an overlapping match.',
      matchId: candidate.matchId,
      conflictsWith: other.matchId,
    });
  }

  if (violatesVenueBuffer(candidate, other, config.venueBufferMin)) {
    violations.push({
      ruleId: 'venue-buffer',
      scope: 'venue',
      message: `Matches at the same venue need a ${config.venueBufferMin}-minute buffer.`,
      matchId: candidate.matchId,
      conflictsWith: other.matchId,
    });
  }

  return violations;
}

// All violations of a candidate slot against an already-placed set.
export function checkSlot(
  candidate: ScheduledSlot,
  placed: readonly ScheduledSlot[],
  config: ScheduleConfig,
): Violation[] {
  const violations: Violation[] = [];
  for (const other of placed) {
    if (other.matchId === candidate.matchId) {
      continue;
    }
    violations.push(...checkPair(candidate, other, config));
  }
  return violations;
}
