import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../../common/types.js';
import * as historyService from './history.service.js';

export async function listHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const configId = req.query.configId as string | undefined;
    const history = await historyService.listHistory(configId);
    res.json(history);
  } catch (err) {
    next(err);
  }
}

export async function getByConfigHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const history = await historyService.getHistoryByConfigId(req.params.configId as string);
    res.json(history);
  } catch (err) {
    next(err);
  }
}
