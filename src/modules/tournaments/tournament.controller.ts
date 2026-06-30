import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../../common/types';
import * as tournamentService from './tournament.service';
import * as matchService from './tournament-match.service';

export async function listHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const result = await tournamentService.listTournaments({
      search: req.query.search as string | undefined,
      status: req.query.status as string | undefined,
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
    res.json(await tournamentService.getTournament(req.params.id as string));
  } catch (err) {
    next(err);
  }
}

export async function createHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.status(201).json(await tournamentService.createTournament(req.body, req.user!.id));
  } catch (err) {
    next(err);
  }
}

export async function listMatchesHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json(await matchService.listMatches(req.params.id as string, {
      stage: req.query.stage as string | undefined,
      groupId: req.query.groupId as string | undefined,
    }));
  } catch (err) {
    next(err);
  }
}

export async function standingsHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json(await matchService.getStandings(req.params.id as string));
  } catch (err) {
    next(err);
  }
}

export async function leadersHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json(await matchService.getLeaders(req.params.id as string));
  } catch (err) {
    next(err);
  }
}

export async function recordResultHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json(await matchService.recordResult(
      req.params.id as string,
      req.params.matchId as string,
      req.body,
    ));
  } catch (err) {
    next(err);
  }
}

export async function setScheduleHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json(await matchService.setSchedule(
      req.params.id as string,
      req.params.matchId as string,
      req.body,
    ));
  } catch (err) {
    next(err);
  }
}

export async function listEventsHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json(await matchService.listEvents(req.params.id as string, req.params.matchId as string));
  } catch (err) {
    next(err);
  }
}

export async function recordEventHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.status(201).json(await matchService.recordEvent(
      req.params.id as string,
      req.params.matchId as string,
      req.body,
      req.user!.id,
    ));
  } catch (err) {
    next(err);
  }
}

export async function advanceHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json(await matchService.advanceTournament(req.params.id as string));
  } catch (err) {
    next(err);
  }
}
