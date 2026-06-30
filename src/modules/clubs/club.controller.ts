import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../../common/types';
import { listClubs, listClubPlayers } from '../teams/team.service';

// Read-only list of clubs (Sports teams) for the tournament club picker. The
// teams table itself has no router; this exposes just the selectable list.
export async function listHandler(_req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json(await listClubs());
  } catch (err) {
    next(err);
  }
}

// A single club's players, for the tournament scorer/assist pickers that the
// result/event entry UI needs. Returns 404 for an unknown club id.
export async function listPlayersHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json(await listClubPlayers(req.params.id as string));
  } catch (err) {
    next(err);
  }
}
