import { Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { ENV } from '../config/env';
import { AuthenticatedRequest, TokenPayload } from '../common/types';
import { UnauthorizedError } from '../common/errors';
import { ensureUserFromToken } from '../modules/auth/auth.model';

export async function authMiddleware(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction,
): Promise<void> {
  const header = req.headers.authorization;
  if (!header?.startsWith('Bearer ')) {
    throw new UnauthorizedError('Missing or invalid authorization header');
  }

  const token = header.slice(7);
  let payload: TokenPayload;
  try {
    payload = jwt.verify(token, ENV.JWT_SECRET) as TokenPayload;
  } catch {
    throw new UnauthorizedError('Invalid or expired token');
  }

  req.user = payload;

  // The ephemeral /tmp database can lose a runtime-created account on a cold
  // start, which used to surface as a forced relogin (/me 401) and failed
  // config changes (created_by / requested_by FK violations). The token is
  // trusted above, so rehydrate the row from its claims to keep the session and
  // those writes working. Never let a rehydration hiccup reject a valid token.
  try {
    await ensureUserFromToken(payload);
  } catch {
    // Ignore: a missing row only matters for the FK writes below, and surfacing
    // it as a 500 here would be worse than the original symptom.
  }

  next();
}
