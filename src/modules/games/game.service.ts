import crypto from 'crypto';
import { Game } from '../../common/types';
import { ConflictError, NotFoundError, ValidationError } from '../../common/errors';
import { toIsoUtc } from '../../common/datetime';
import {
  optionalEnum,
  optionalNonNegativeInt,
  requireEnum,
  requireString,
} from '../../common/validation';
import * as gameRepo from './game.repository';
import { GameRow } from './game.repository';
import * as teamRepo from '../teams/team.repository';
import { getTeamWithPlayers } from '../teams/team.service';
import { LineupsResponse } from '../teams/team.model';
import {
  CreateGameInput,
  GAME_STATUSES,
  GameResponse,
  GameStatus,
  ListGamesQuery,
  PaginatedGames,
  UpdateGameInput,
} from './game.model';

function toResponse(row: GameRow): GameResponse {
  return {
    id: row.id,
    title: row.title,
    slug: row.slug,
    homeTeamId: row.home_team_id,
    awayTeamId: row.away_team_id,
    competition: row.competition,
    venueName: row.venue_name,
    venueLocation: row.venue_location,
    scheduledAt: toIsoUtc(row.scheduled_at) as string,
    status: row.status,
    coverImageUrl: row.cover_image_url,
    videoUrl: row.video_url,
    durationSec: row.duration_sec,
    organisationId: row.organisation_id ?? null,
    eventCount: row.event_count,
    clipCount: row.clip_count,
    createdAt: toIsoUtc(row.created_at) as string,
    updatedAt: toIsoUtc(row.updated_at) as string,
  };
}

// Normalizes a client-supplied ISO 8601 datetime to a canonical UTC string.
function normalizeScheduledAt(value: unknown, field = 'scheduledAt'): string {
  const raw = requireString(value, field);
  const date = new Date(raw);
  if (Number.isNaN(date.getTime())) {
    throw new ValidationError(`${field} must be a valid ISO 8601 datetime.`);
  }
  return date.toISOString();
}

async function assertTeamExists(teamId: string, field: string): Promise<void> {
  if (!(await teamRepo.findById(teamId))) {
    throw new ValidationError(`${field} does not reference an existing team.`);
  }
}

export async function listGames(query: ListGamesQuery): Promise<PaginatedGames> {
  const page = query.page && query.page > 0 ? Math.floor(query.page) : 1;
  const pageSize = query.pageSize && query.pageSize > 0 ? Math.min(Math.floor(query.pageSize), 100) : 20;
  const { column, dir } = gameRepo.resolveSort(query.sort);

  // An unknown status filter would simply match nothing; reject it for a clearer 400.
  if (query.status) {
    requireEnum(query.status, GAME_STATUSES, 'status');
  }

  const { rows, total } = await gameRepo.findPage({
    search: query.search?.trim() || undefined,
    status: query.status,
    sortColumn: column,
    sortDir: dir,
    limit: pageSize,
    offset: (page - 1) * pageSize,
  });

  return {
    data: rows.map(toResponse),
    page,
    pageSize,
    total,
    totalPages: Math.ceil(total / pageSize),
  };
}

export async function getGame(id: string): Promise<GameResponse> {
  const row = await gameRepo.findById(id);
  if (!row) {
    throw new NotFoundError('Game');
  }
  return toResponse(row);
}

export async function getGameRowOrThrow(id: string): Promise<GameRow> {
  const row = await gameRepo.findById(id);
  if (!row) {
    throw new NotFoundError('Game');
  }
  return row;
}

export async function createGame(input: CreateGameInput): Promise<GameResponse> {
  const title = requireString(input.title, 'title');
  const slug = requireString(input.slug, 'slug');
  const homeTeamId = requireString(input.homeTeamId, 'homeTeamId');
  const awayTeamId = requireString(input.awayTeamId, 'awayTeamId');
  const videoUrl = requireString(input.videoUrl, 'videoUrl');
  const scheduledAt = normalizeScheduledAt(input.scheduledAt);
  const status = optionalEnum(input.status, GAME_STATUSES, 'status') ?? 'in_queue';
  const durationSec = optionalNonNegativeInt(input.durationSec, 'durationSec');

  await assertTeamExists(homeTeamId, 'homeTeamId');
  await assertTeamExists(awayTeamId, 'awayTeamId');

  if (await gameRepo.findBySlug(slug)) {
    throw new ConflictError('A game with this slug already exists.');
  }

  const row = await gameRepo.create({
    id: crypto.randomUUID(),
    title,
    slug,
    home_team_id: homeTeamId,
    away_team_id: awayTeamId,
    competition: input.competition ?? null,
    venue_name: input.venueName ?? null,
    venue_location: input.venueLocation ?? null,
    scheduled_at: scheduledAt,
    status,
    cover_image_url: input.coverImageUrl ?? null,
    video_url: videoUrl,
    duration_sec: durationSec,
  });

  return toResponse(row);
}

export async function updateGame(id: string, input: UpdateGameInput): Promise<GameResponse> {
  const existing = await gameRepo.findById(id);
  if (!existing) {
    throw new NotFoundError('Game');
  }

  const fields: Partial<Game> = {};

  if (input.title !== undefined) fields.title = requireString(input.title, 'title');
  if (input.slug !== undefined) {
    const slug = requireString(input.slug, 'slug');
    const clash = await gameRepo.findBySlug(slug);
    if (clash && clash.id !== id) {
      throw new ConflictError('A game with this slug already exists.');
    }
    fields.slug = slug;
  }
  if (input.homeTeamId !== undefined) {
    const homeTeamId = requireString(input.homeTeamId, 'homeTeamId');
    await assertTeamExists(homeTeamId, 'homeTeamId');
    fields.home_team_id = homeTeamId;
  }
  if (input.awayTeamId !== undefined) {
    const awayTeamId = requireString(input.awayTeamId, 'awayTeamId');
    await assertTeamExists(awayTeamId, 'awayTeamId');
    fields.away_team_id = awayTeamId;
  }
  if (input.competition !== undefined) fields.competition = input.competition ?? null;
  if (input.venueName !== undefined) fields.venue_name = input.venueName ?? null;
  if (input.venueLocation !== undefined) fields.venue_location = input.venueLocation ?? null;
  if (input.scheduledAt !== undefined) fields.scheduled_at = normalizeScheduledAt(input.scheduledAt);
  if (input.status !== undefined) fields.status = requireEnum<GameStatus>(input.status, GAME_STATUSES, 'status');
  if (input.coverImageUrl !== undefined) fields.cover_image_url = input.coverImageUrl ?? null;
  if (input.videoUrl !== undefined) fields.video_url = requireString(input.videoUrl, 'videoUrl');
  if (input.durationSec !== undefined) fields.duration_sec = optionalNonNegativeInt(input.durationSec, 'durationSec');

  return toResponse(await gameRepo.update(id, fields));
}

export async function deleteGame(id: string): Promise<void> {
  const existing = await gameRepo.findById(id);
  if (!existing) {
    throw new NotFoundError('Game');
  }
  await gameRepo.remove(id);
}

// Organisation panel arenas: the org's games, served through the same serializer.
export async function listGamesByOrganisation(organisationId: string): Promise<GameResponse[]> {
  return (await gameRepo.findByOrganisation(organisationId)).map(toResponse);
}

export async function getLineups(gameId: string): Promise<LineupsResponse> {
  const game = await gameRepo.findById(gameId);
  if (!game) {
    throw new NotFoundError('Game');
  }

  const home = await getTeamWithPlayers(game.home_team_id);
  const away = await getTeamWithPlayers(game.away_team_id);
  if (!home || !away) {
    throw new NotFoundError('Team');
  }

  return { home, away };
}
