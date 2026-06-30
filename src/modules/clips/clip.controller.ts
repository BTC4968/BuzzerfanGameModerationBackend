import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../../common/types.js';
import * as clipService from './clip.service.js';

// Nested under /api/games/:id/clips
export async function listForGameHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json(await clipService.listClips(req.params.id as string));
  } catch (err) {
    next(err);
  }
}

export async function createForGameHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.status(201).json(await clipService.createClip(req.params.id as string, req.body, req.user!));
  } catch (err) {
    next(err);
  }
}

// Top-level /api/clips/:clipId
export async function updateHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json(await clipService.updateClip(req.params.clipId as string, req.body));
  } catch (err) {
    next(err);
  }
}

export async function deleteHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    await clipService.deleteClip(req.params.clipId as string);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}
