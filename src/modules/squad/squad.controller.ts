import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../../common/types.js';
import * as squadService from './squad.service.js';

// Nested under /api/organisations/:id/squad
export async function listForOrgHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json(await squadService.listSquad(req.params.id as string, {
      sort: req.query.sort as string | undefined,
    }));
  } catch (err) {
    next(err);
  }
}

export async function createForOrgHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.status(201).json(await squadService.addSquadMember(req.params.id as string, req.body));
  } catch (err) {
    next(err);
  }
}

// Top-level /api/squad/:squadMemberId
export async function updateHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json(await squadService.updateSquadMember(req.params.squadMemberId as string, req.body));
  } catch (err) {
    next(err);
  }
}

export async function deleteHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    await squadService.deleteSquadMember(req.params.squadMemberId as string);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}
