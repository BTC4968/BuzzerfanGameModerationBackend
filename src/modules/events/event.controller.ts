import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../../common/types.js';
import * as eventService from './event.service.js';
import { ListEventsQuery } from './event.model.js';

function listQuery(req: AuthenticatedRequest): ListEventsQuery {
  return {
    teamId: req.query.teamId as string | undefined,
    playerId: req.query.playerId as string | undefined,
    action: req.query.action as string | undefined,
    outcome: req.query.outcome as string | undefined,
    half: req.query.half as string | undefined,
    intensity: req.query.intensity as string | undefined,
    sort: req.query.sort as string | undefined,
  };
}

// Nested under /api/games/:id/events
export async function listForGameHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json(await eventService.listEvents(req.params.id as string, listQuery(req)));
  } catch (err) {
    next(err);
  }
}

export async function createForGameHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.status(201).json(await eventService.createEvent(req.params.id as string, req.body, req.user!));
  } catch (err) {
    next(err);
  }
}

// Nested under /api/games/:id/events/export
export async function exportForGameHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const gameId = req.params.id as string;
    const csv = await eventService.exportEventsCsv(gameId, listQuery(req));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="events-${gameId}.csv"`);
    res.send(csv);
  } catch (err) {
    next(err);
  }
}

// Top-level /api/events/:eventId
export async function updateHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json(await eventService.updateEvent(req.params.eventId as string, req.body));
  } catch (err) {
    next(err);
  }
}

export async function deleteHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    await eventService.deleteEvent(req.params.eventId as string);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}
