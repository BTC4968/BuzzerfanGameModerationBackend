export const GAME_STATUSES = ['in_queue', 'in_progress', 'done'] as const;
export type GameStatus = (typeof GAME_STATUSES)[number];

export interface CreateGameInput {
  title: string;
  slug: string;
  homeTeamId: string;
  awayTeamId: string;
  competition?: string | null;
  venueName?: string | null;
  venueLocation?: string | null;
  scheduledAt: string;
  status?: GameStatus;
  coverImageUrl?: string | null;
  videoUrl: string;
  durationSec?: number | null;
}

export interface UpdateGameInput {
  title?: string;
  slug?: string;
  homeTeamId?: string;
  awayTeamId?: string;
  competition?: string | null;
  venueName?: string | null;
  venueLocation?: string | null;
  scheduledAt?: string;
  status?: GameStatus;
  coverImageUrl?: string | null;
  videoUrl?: string;
  durationSec?: number | null;
}

export interface GameResponse {
  id: string;
  title: string;
  slug: string;
  homeTeamId: string;
  awayTeamId: string;
  competition: string | null;
  venueName: string | null;
  venueLocation: string | null;
  scheduledAt: string;
  status: GameStatus;
  coverImageUrl: string | null;
  videoUrl: string;
  durationSec: number | null;
  organisationId: string | null;
  eventCount: number;
  clipCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface ListGamesQuery {
  search?: string;
  status?: string;
  sort?: string;
  page?: number;
  pageSize?: number;
}

export interface PaginatedGames {
  data: GameResponse[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}
