import crypto from 'crypto';
import { MappedEvent, TokenPayload } from '../../common/types';
import { NotFoundError, ValidationError } from '../../common/errors';
import { toIsoUtc } from '../../common/datetime';
import {
  optionalEnum,
  requireEnum,
  requireNonNegativeInt,
} from '../../common/validation';
import { findUserById } from '../auth/auth.model';
import * as gameRepo from '../games/game.repository';
import * as teamRepo from '../teams/team.repository';
import * as eventRepo from './event.repository';
import { EventRow } from './event.repository';
import {
  CreateEventInput,
  EVENT_ACTIONS,
  EVENT_HALVES,
  EVENT_INTENSITIES,
  EVENT_OUTCOMES,
  EventResponse,
  ListEventsQuery,
  UpdateEventInput,
  ZONE_REGEX,
} from './event.model';

function toResponse(row: EventRow): EventResponse {
  return {
    id: row.id,
    gameId: row.game_id,
    videoTimestampSec: row.video_timestamp_sec,
    half: row.half,
    teamId: row.team_id,
    teamName: row.team_name,
    teamCode: row.team_code,
    playerId: row.player_id,
    playerDisplayName: row.player_display_name,
    playerSquadNumber: row.player_squad_number,
    action: row.action as EventResponse['action'],
    outcome: row.outcome as EventResponse['outcome'],
    intensity: row.intensity,
    zone: row.zone,
    mappedByUserId: row.mapped_by_user_id,
    mappedByName: row.mapped_by_name,
    createdAt: toIsoUtc(row.created_at) as string,
    updatedAt: toIsoUtc(row.updated_at) as string,
  };
}

// The display name is resolved from the authenticated user record, never trusted
// from the request body. The token only carries id/email, so we look the name up
// and fall back to the email if the user row is gone.
async function resolveMapper(user: TokenPayload): Promise<{ id: string; name: string }> {
  const record = await findUserById(user.id);
  return { id: user.id, name: record?.name || user.email };
}

function requireZone(value: unknown): string {
  if (typeof value !== 'string' || !ZONE_REGEX.test(value)) {
    throw new ValidationError('zone must be a pitch cell code matching ^[A-E][1-8]$ (e.g. C4).');
  }
  return value;
}

async function assertGameExists(gameId: string): Promise<gameRepo.GameRow> {
  const game = await gameRepo.findById(gameId);
  if (!game) {
    throw new NotFoundError('Game');
  }
  return game;
}

// Reference integrity: the team must be one of the game's two teams, and the
// player must belong to that team.
async function assertReferences(game: gameRepo.GameRow, teamId: string, playerId: string): Promise<void> {
  if (teamId !== game.home_team_id && teamId !== game.away_team_id) {
    throw new ValidationError('teamId must be one of the two teams playing in this game.');
  }
  const player = await teamRepo.findPlayerById(playerId);
  if (!player) {
    throw new ValidationError('playerId does not reference an existing player.');
  }
  if (player.team_id !== teamId) {
    throw new ValidationError('playerId does not belong to the given teamId.');
  }
}

export async function listEvents(gameId: string, query: ListEventsQuery): Promise<EventResponse[]> {
  await assertGameExists(gameId);

  // Validate any provided enum filters up front so a typo returns a clear 400.
  optionalEnum(query.action, EVENT_ACTIONS, 'action');
  optionalEnum(query.outcome, EVENT_OUTCOMES, 'outcome');
  optionalEnum(query.half, EVENT_HALVES, 'half');
  optionalEnum(query.intensity, EVENT_INTENSITIES, 'intensity');

  const sort = eventRepo.resolveSort(query.sort);
  return (await eventRepo.findByGame(
    gameId,
    {
      teamId: query.teamId,
      playerId: query.playerId,
      action: query.action,
      outcome: query.outcome,
      half: query.half,
      intensity: query.intensity,
    },
    sort,
  )).map(toResponse);
}

export async function createEvent(gameId: string, input: CreateEventInput, user: TokenPayload): Promise<EventResponse> {
  const game = await assertGameExists(gameId);

  const videoTimestampSec = requireNonNegativeInt(input.videoTimestampSec, 'videoTimestampSec');
  const half = requireEnum(input.half, EVENT_HALVES, 'half');
  const action = requireEnum(input.action, EVENT_ACTIONS, 'action');
  const outcome = requireEnum(input.outcome, EVENT_OUTCOMES, 'outcome');
  const intensity = requireEnum(input.intensity, EVENT_INTENSITIES, 'intensity');
  const zone = requireZone(input.zone);

  if (typeof input.teamId !== 'string' || typeof input.playerId !== 'string') {
    throw new ValidationError('teamId and playerId are required.');
  }
  await assertReferences(game, input.teamId, input.playerId);

  const mapper = await resolveMapper(user);
  const row = await eventRepo.create({
    id: crypto.randomUUID(),
    game_id: gameId,
    video_timestamp_sec: videoTimestampSec,
    half,
    team_id: input.teamId,
    player_id: input.playerId,
    action,
    outcome,
    intensity,
    zone,
    mapped_by_user_id: mapper.id,
    mapped_by_name: mapper.name,
  });

  return toResponse(row);
}

export async function updateEvent(eventId: string, input: UpdateEventInput): Promise<EventResponse> {
  const existing = await eventRepo.findById(eventId);
  if (!existing) {
    throw new NotFoundError('Event');
  }

  const fields: Partial<MappedEvent> = {};

  if (input.videoTimestampSec !== undefined) {
    fields.video_timestamp_sec = requireNonNegativeInt(input.videoTimestampSec, 'videoTimestampSec');
  }
  if (input.half !== undefined) fields.half = requireEnum(input.half, EVENT_HALVES, 'half');
  if (input.action !== undefined) fields.action = requireEnum(input.action, EVENT_ACTIONS, 'action');
  if (input.outcome !== undefined) fields.outcome = requireEnum(input.outcome, EVENT_OUTCOMES, 'outcome');
  if (input.intensity !== undefined) fields.intensity = requireEnum(input.intensity, EVENT_INTENSITIES, 'intensity');
  if (input.zone !== undefined) fields.zone = requireZone(input.zone);

  // If the team or player is being changed, re-check reference integrity against
  // the resulting pair (within the event's existing game).
  if (input.teamId !== undefined || input.playerId !== undefined) {
    const game = await assertGameExists(existing.game_id);
    const teamId = input.teamId ?? existing.team_id;
    const playerId = input.playerId ?? existing.player_id;
    await assertReferences(game, teamId, playerId);
    fields.team_id = teamId;
    fields.player_id = playerId;
  }

  return toResponse(await eventRepo.update(eventId, fields));
}

export async function deleteEvent(eventId: string): Promise<void> {
  const existing = await eventRepo.findById(eventId);
  if (!existing) {
    throw new NotFoundError('Event');
  }
  await eventRepo.remove(eventId);
}

function formatTime(totalSec: number): string {
  const minutes = Math.floor(totalSec / 60);
  const seconds = totalSec % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}

function csvCell(value: string | number): string {
  const text = String(value);
  // Quote when the cell contains a comma, quote, or newline; escape inner quotes.
  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

// Builds the CSV for a game's events, respecting the same list filters.
export async function exportEventsCsv(gameId: string, query: ListEventsQuery): Promise<string> {
  const events = await listEvents(gameId, query);
  const header = ['Time', 'Half', 'Team', 'Player', 'Action', 'Outcome', 'Intensity', 'Zone', 'Mapped By', 'Created At'];

  const lines = [header.join(',')];
  for (const e of events) {
    lines.push([
      formatTime(e.videoTimestampSec),
      e.half,
      e.teamName,
      `#${e.playerSquadNumber} ${e.playerDisplayName}`,
      e.action,
      e.outcome,
      e.intensity,
      e.zone,
      e.mappedByName,
      e.createdAt,
    ].map(csvCell).join(','));
  }

  return `${lines.join('\r\n')}\r\n`;
}
