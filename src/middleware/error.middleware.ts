import { Request, Response, NextFunction } from 'express';
import { AppError } from '../common/errors';

export function errorMiddleware(
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      message: err.message,
      error: err.message,
    });
    return;
  }

  console.error('Unexpected error:', err);
  res.status(500).json({
    message: 'Internal server error',
    error: 'Internal server error',
  });
}
