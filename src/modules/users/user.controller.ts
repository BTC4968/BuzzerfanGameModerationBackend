import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../../common/types';
import * as userService from './user.service';

export async function listHandler(_req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json(await userService.listUsers());
  } catch (err) {
    next(err);
  }
}
