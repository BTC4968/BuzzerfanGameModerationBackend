import crypto from 'crypto';
import { Clip, TokenPayload } from '../../common/types';
import { NotFoundError, ValidationError } from '../../common/errors';
import { toIsoUtc } from '../../common/datetime';
import { requireNonNegativeInt, requireString } from '../../common/validation';
import { findUserById } from '../auth/auth.model';
import * as gameRepo from '../games/game.repository';
import * as eventRepo from '../events/event.repository';
import * as clipRepo from './clip.repository';
import { ClipResponse, CreateClipInput, UpdateClipInput } from './clip.model';

function toResponse(clip: Clip): ClipResponse {
  return {
    id: clip.id,
    gameId: clip.game_id,
    startSec: clip.start_sec,
    endSec: clip.end_sec,
    title: clip.title,
    comment: clip.comment,
    eventId: clip.event_id,
    clippedByUserId: clip.clipped_by_user_id,
    clippedByName: clip.clipped_by_name,
    createdAt: toIsoUtc(clip.created_at) as string,
    updatedAt: toIsoUtc(clip.updated_at) as string,
  };
}

// Display name from the authenticated user record, never the request body.
async function resolveClipper(user: TokenPayload): Promise<{ id: string; name: string }> {
  const record = await findUserById(user.id);
  return { id: user.id, name: record?.name || user.email };
}

async function assertGameExists(gameId: string): Promise<gameRepo.GameRow> {
  const game = await gameRepo.findById(gameId);
  if (!game) {
    throw new NotFoundError('Game');
  }
  return game;
}

// A clip is a start/end span on the YouTube timeline. endSec must be after
// startSec, and (when the game's duration is known) both must sit within it.
function assertSpan(game: gameRepo.GameRow, startSec: number, endSec: number): void {
  if (endSec <= startSec) {
    throw new ValidationError('endSec must be greater than startSec.');
  }
  if (game.duration_sec !== null && endSec > game.duration_sec) {
    throw new ValidationError(`startSec and endSec must be within the game duration (${game.duration_sec}s).`);
  }
}

// If an event is linked, it must exist and belong to the same game.
async function assertEventLink(gameId: string, eventId: string): Promise<void> {
  const event = await eventRepo.findById(eventId);
  if (!event || event.game_id !== gameId) {
    throw new ValidationError('eventId does not reference an event in this game.');
  }
}

export async function listClips(gameId: string): Promise<ClipResponse[]> {
  await assertGameExists(gameId);
  return (await clipRepo.findByGame(gameId)).map(toResponse);
}

export async function createClip(gameId: string, input: CreateClipInput, user: TokenPayload): Promise<ClipResponse> {
  const game = await assertGameExists(gameId);

  const startSec = requireNonNegativeInt(input.startSec, 'startSec');
  const endSec = requireNonNegativeInt(input.endSec, 'endSec');
  const title = requireString(input.title, 'title');
  assertSpan(game, startSec, endSec);

  if (input.eventId) {
    await assertEventLink(gameId, input.eventId);
  }

  const clipper = await resolveClipper(user);
  const clip = await clipRepo.create({
    id: crypto.randomUUID(),
    game_id: gameId,
    start_sec: startSec,
    end_sec: endSec,
    title,
    comment: input.comment ?? null,
    event_id: input.eventId ?? null,
    clipped_by_user_id: clipper.id,
    clipped_by_name: clipper.name,
  });

  return toResponse(clip);
}

export async function updateClip(clipId: string, input: UpdateClipInput): Promise<ClipResponse> {
  const existing = await clipRepo.findById(clipId);
  if (!existing) {
    throw new NotFoundError('Clip');
  }

  const fields: Partial<Clip> = {};

  const startSec = input.startSec !== undefined
    ? requireNonNegativeInt(input.startSec, 'startSec')
    : existing.start_sec;
  const endSec = input.endSec !== undefined
    ? requireNonNegativeInt(input.endSec, 'endSec')
    : existing.end_sec;

  // Re-validate the span whenever either bound changes.
  if (input.startSec !== undefined || input.endSec !== undefined) {
    const game = await assertGameExists(existing.game_id);
    assertSpan(game, startSec, endSec);
    fields.start_sec = startSec;
    fields.end_sec = endSec;
  }

  if (input.title !== undefined) fields.title = requireString(input.title, 'title');
  if (input.comment !== undefined) fields.comment = input.comment ?? null;
  if (input.eventId !== undefined) {
    if (input.eventId) {
      await assertEventLink(existing.game_id, input.eventId);
    }
    fields.event_id = input.eventId ?? null;
  }

  return toResponse(await clipRepo.update(clipId, fields));
}

export async function deleteClip(clipId: string): Promise<void> {
  const existing = await clipRepo.findById(clipId);
  if (!existing) {
    throw new NotFoundError('Clip');
  }
  await clipRepo.remove(clipId);
}
