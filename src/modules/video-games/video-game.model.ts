// 'ready' the moment upload returns (extraction is synchronous). Kept as a field
// so an async status could be added later without changing the response shape.
export type VideoGameStatus = 'ready';

export interface VideoGame {
  id: string;
  title: string;
  original_file_name: string;
  entry: string;
  file_count: number;
  size_bytes: number;
  status: VideoGameStatus;
  public_base_url: string; // game root URL (Blob CDN in prod, this host locally)
  original_url: string | null; // public URL of the retained .zip (Blob mode); null on filesystem
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface VideoGameSummary {
  gameId: string;
  title: string;
  playableUrl: string;
  status: VideoGameStatus;
  fileCount: number;
  sizeBytes: number;
  createdAt: string;
}

export interface UploadGameInput {
  buffer: Buffer;
  originalName: string;
  title?: string;
}

export interface ListVideoGamesQuery {
  page?: number;
  pageSize?: number;
}

export interface PaginatedVideoGames {
  data: VideoGameSummary[];
  page: number;
  pageSize: number;
  total: number;
  totalPages: number;
}

// How the original .zip should be returned: redirect to the Blob CDN URL (prod) or
// stream the file from disk (filesystem mode).
export type OriginalDownload =
  | { kind: 'redirect'; url: string }
  | { kind: 'file'; path: string; fileName: string };
