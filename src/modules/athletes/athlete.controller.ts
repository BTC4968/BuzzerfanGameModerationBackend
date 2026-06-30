import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../../common/types.js';
import * as athleteService from './athlete.service.js';

export async function getHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json(await athleteService.getAthlete(req.params.userId as string));
  } catch (err) {
    next(err);
  }
}

export async function updateHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json(await athleteService.updateAthlete(req.params.userId as string, req.body));
  } catch (err) {
    next(err);
  }
}
