import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth.middleware';
import { requireRole } from '../../middleware/role.middleware';
import {
  listHandler,
  getHandler,
  createHandler,
  updateHandler,
  deleteHandler,
  lineupsHandler,
} from './game.controller';
import {
  listForGameHandler as listEventsHandler,
  createForGameHandler as createEventHandler,
  exportForGameHandler as exportEventsHandler,
} from '../events/event.controller';
import {
  listForGameHandler as listClipsHandler,
  createForGameHandler as createClipHandler,
} from '../clips/clip.controller';

const router = Router();

router.use(authMiddleware);

// Games. Create and delete are admin-only; reading and status flips (PATCH) are
// open to any authenticated user (a "mapper" is any authed user; the repo has no
// dedicated mapper role).
router.get('/', listHandler);
router.get('/:id', getHandler);
router.post('/', requireRole('admin'), createHandler);
router.patch('/:id', updateHandler);
router.delete('/:id', requireRole('admin'), deleteHandler);

router.get('/:id/lineups', lineupsHandler);

// Game-scoped events (kept on the games router to preserve the URL shape).
router.get('/:id/events', listEventsHandler);
router.post('/:id/events', createEventHandler);
router.get('/:id/events/export', exportEventsHandler);

// Game-scoped clips.
router.get('/:id/clips', listClipsHandler);
router.post('/:id/clips', createClipHandler);

export default router;
