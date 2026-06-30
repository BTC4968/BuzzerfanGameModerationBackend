import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../../common/types';
import * as settingsService from './payment-settings.service';

export async function getHandler(_req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json(await settingsService.getSettings());
  } catch (err) {
    next(err);
  }
}

export async function updateHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json(await settingsService.updateSettings(req.body));
  } catch (err) {
    next(err);
  }
}
