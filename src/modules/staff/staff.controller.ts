import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../../common/types.js';
import * as staffService from './staff.service.js';

// Nested under /api/organisations/:id/staff
export async function listForOrgHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json(await staffService.listStaff(req.params.id as string));
  } catch (err) {
    next(err);
  }
}

export async function createForOrgHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.status(201).json(await staffService.addStaff(req.params.id as string, req.body));
  } catch (err) {
    next(err);
  }
}

// Top-level /api/staff/:staffId
export async function updateHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json(await staffService.updateStaff(req.params.staffId as string, req.body));
  } catch (err) {
    next(err);
  }
}

export async function deleteHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    await staffService.deleteStaff(req.params.staffId as string);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}
