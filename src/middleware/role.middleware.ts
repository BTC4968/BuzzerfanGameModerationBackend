import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../common/types';
import { ForbiddenError } from '../common/errors';

export function requireRole(...roles: string[]) {
  return (req: AuthenticatedRequest, _res: Response, next: NextFunction): void => {
    if (!req.user || !roles.includes(req.user.role)) {
      throw new ForbiddenError('Insufficient permissions');
    }
    next();
  };
}
