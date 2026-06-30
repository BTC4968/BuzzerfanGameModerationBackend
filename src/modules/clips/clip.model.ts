export interface CreateClipInput {
  startSec: number;
  endSec: number;
  title: string;
  comment?: string | null;
  eventId?: string | null;
}

export interface UpdateClipInput {
  startSec?: number;
  endSec?: number;
  title?: string;
  comment?: string | null;
  eventId?: string | null;
}

export interface ClipResponse {
  id: string;
  gameId: string;
  startSec: number;
  endSec: number;
  title: string;
  comment: string | null;
  eventId: string | null;
  clippedByUserId: string;
  clippedByName: string;
  createdAt: string;
  updatedAt: string;
}
