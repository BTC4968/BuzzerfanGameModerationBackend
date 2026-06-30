import { Request, Response, NextFunction } from 'express';
import { exchangeOAuthCode } from './oauth.service';

export async function exchangeTokenHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const token = await exchangeOAuthCode(req.body ?? {});
    res.json(token);
  } catch (err) {
    next(err);
  }
}
