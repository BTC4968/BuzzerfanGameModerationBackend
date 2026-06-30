import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../../common/types.js';
import * as gameService from './game.service.js';

export async function listHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const result = await gameService.listGames({
      search: req.query.search as string | undefined,
      status: req.query.status as string | undefined,
      sort: req.query.sort as string | undefined,
      page: req.query.page ? Number(req.query.page) : undefined,
      pageSize: req.query.pageSize ? Number(req.query.pageSize) : undefined,
    });
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function getHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json(await gameService.getGame(req.params.id as string));
  } catch (err) {
    next(err);
  }
}

export async function createHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.status(201).json(await gameService.createGame(req.body));
  } catch (err) {
    next(err);
  }
}

export async function updateHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json(await gameService.updateGame(req.params.id as string, req.body));
  } catch (err) {
    next(err);
  }
}

export async function deleteHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    await gameService.deleteGame(req.params.id as string);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

export async function lineupsHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json(await gameService.getLineups(req.params.id as string));
  } catch (err) {
    next(err);
  }
}
