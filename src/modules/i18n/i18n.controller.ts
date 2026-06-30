import { Request, Response, NextFunction } from 'express';
import { getBundle, getSupportedLanguages } from './i18n.service';

export function listLanguagesHandler(_req: Request, res: Response, next: NextFunction) {
  try {
    res.json({ languages: getSupportedLanguages() });
  } catch (err) {
    next(err);
  }
}

export function getBundleHandler(req: Request, res: Response, next: NextFunction) {
  try {
    res.json(getBundle(req.params.lang as string));
  } catch (err) {
    next(err);
  }
}
