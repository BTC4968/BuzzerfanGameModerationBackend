import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth.middleware';
import { requireRole } from '../../middleware/role.middleware';
import {
  listHandler,
  getHandler,
  createHandler,
  listMatchesHandler,
  standingsHandler,
  leadersHandler,
  recordResultHandler,
  listEventsHandler,
  recordEventHandler,
  setScheduleHandler,
  advanceHandler,
} from './tournament.controller';

// Tournaments. Reading is open to any authenticated user; creating, recording
// results and events, and advancing the knockout are admin-only, matching the
// games router's split. Match, standings, leaders and event routes are hosted on
// this router to preserve the URL shape (the same pattern games uses for events).
const router = Router();

router.use(authMiddleware);

router.get('/', listHandler);
router.get('/:id', getHandler);
router.post('/', requireRole('admin'), createHandler);

router.get('/:id/matches', listMatchesHandler);
router.get('/:id/standings', standingsHandler);
router.get('/:id/leaders', leadersHandler);
router.post('/:id/advance', requireRole('admin'), advanceHandler);

router.get('/:id/matches/:matchId/events', listEventsHandler);
router.post('/:id/matches/:matchId/events', requireRole('admin'), recordEventHandler);
router.post('/:id/matches/:matchId/result', requireRole('admin'), recordResultHandler);
router.put('/:id/matches/:matchId/schedule', requireRole('admin'), setScheduleHandler);

export default router;
