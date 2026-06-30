import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../../common/types.js';
import * as requestService from './request.service.js';

export async function listHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const status = req.query.status as string | undefined;
    const requests = await requestService.listRequests(status);
    res.json(requests);
  } catch (err) {
    next(err);
  }
}

export async function getHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const request = await requestService.getRequest(req.params.id as string);
    res.json(request);
  } catch (err) {
    next(err);
  }
}

export async function createHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const result = await requestService.createRequest(req.body, req.user!);
    res.status(201).json(result);
  } catch (err) {
    next(err);
  }
}

export async function approveHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const result = await requestService.approveRequest(req.params.id as string, req.user!);
    res.json(result);
  } catch (err) {
    next(err);
  }
}

export async function rejectHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const { reason } = req.body;
    const result = await requestService.rejectRequest(req.params.id as string, reason, req.user!);
    res.json(result);
  } catch (err) {
    next(err);
  }
}
