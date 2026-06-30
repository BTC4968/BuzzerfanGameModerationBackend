import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../../common/types.js';
import * as organisationService from './organisation.service.js';
import * as gameService from '../games/game.service.js';

// GET /api/organisation - the single seeded organisation.
export async function getSingleHandler(_req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json(await organisationService.getOrganisation());
  } catch (err) {
    next(err);
  }
}

// GET /api/organisations/:id/arenas - the org's games, via the games serializer.
export async function arenasHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const orgId = req.params.id as string;
    await organisationService.getOrganisationRowOrThrow(orgId);
    res.json(await gameService.listGamesByOrganisation(orgId));
  } catch (err) {
    next(err);
  }
}
