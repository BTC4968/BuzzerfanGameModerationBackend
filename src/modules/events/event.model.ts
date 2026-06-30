export const EVENT_HALVES = ['first', 'second', 'extra_first', 'extra_second'] as const;
export type EventHalf = (typeof EVENT_HALVES)[number];

export const EVENT_ACTIONS = [
  'pass', 'shot', 'cross', 'dribble', 'tackle', 'interception', 'clearance', 'foul', 'other',
] as const;
export type EventAction = (typeof EVENT_ACTIONS)[number];

export const EVENT_OUTCOMES = [
  'complete', 'incomplete', 'on_target', 'off_target', 'won', 'lost',
] as const;
export type EventOutcome = (typeof EVENT_OUTCOMES)[number];

export const EVENT_INTENSITIES = ['low', 'medium', 'high'] as const;
export type EventIntensity = (typeof EVENT_INTENSITIES)[number];

// Pitch grid cell: 5 columns (A-E) x 8 rows (1-8). Must stay identical to the
// frontend overlay rule.
export const ZONE_REGEX = /^[A-E][1-8]$/;

export interface CreateEventInput {
  videoTimestampSec: number;
  half: EventHalf;
  teamId: string;
  playerId: string;
  action: EventAction;
  outcome: EventOutcome;
  intensity: EventIntensity;
  zone: string;
}

export interface UpdateEventInput {
  videoTimestampSec?: number;
  half?: EventHalf;
  teamId?: string;
  playerId?: string;
  action?: EventAction;
  outcome?: EventOutcome;
  intensity?: EventIntensity;
  zone?: string;
}

export interface EventResponse {
  id: string;
  gameId: string;
  videoTimestampSec: number;
  half: EventHalf;
  teamId: string;
  teamName: string;
  teamCode: string;
  playerId: string;
  playerDisplayName: string;
  playerSquadNumber: number;
  action: EventAction;
  outcome: EventOutcome;
  intensity: EventIntensity;
  zone: string;
  mappedByUserId: string;
  mappedByName: string;
  createdAt: string;
  updatedAt: string;
}

export interface ListEventsQuery {
  teamId?: string;
  playerId?: string;
  action?: string;
  outcome?: string;
  half?: string;
  intensity?: string;
  sort?: string;
}
