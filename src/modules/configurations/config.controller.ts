import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../../common/types.js';
import * as configService from './config.service.js';

export async function listHandler(_req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const configs = await configService.listConfigs();
    res.json(configs);
  } catch (err) {
    next(err);
  }
}

export async function getHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const config = await configService.getConfig(req.params.id as string);
    res.json(config);
  } catch (err) {
    next(err);
  }
}

export async function createHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const config = await configService.createConfig(req.body, req.user!);
    res.status(201).json(config);
  } catch (err) {
    next(err);
  }
}

export async function updateHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const config = await configService.updateConfig(req.params.id as string, req.body, req.user!);
    res.json(config);
  } catch (err) {
    next(err);
  }
}

export async function deleteHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    await configService.deleteConfig(req.params.id as string, req.user!);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}
