import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../../common/types';
import { SCHEDULING_RULES } from './scheduling.model';
import * as schedulingService from './scheduling.service';

// POST /api/scheduling/suggest — the solver. Takes matches, venues and referee
// availability and returns conflict-free time slots.
export async function suggestHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json(schedulingService.suggestSchedule(req.body ?? {}));
  } catch (err) {
    next(err);
  }
}

// GET /api/scheduling/rules — the validation contract. The frontend reads these
// rules to validate a drop locally before it reaches the backend.
export async function rulesHandler(_req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json(SCHEDULING_RULES);
  } catch (err) {
    next(err);
  }
}

// POST /api/scheduling/validate — authoritative re-check of proposed assignments
// against the same constraints the solver enforces.
export async function validateHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json(schedulingService.validateAssignments(req.body ?? {}));
  } catch (err) {
    next(err);
  }
}
