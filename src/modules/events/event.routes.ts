import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth.middleware';
import { updateHandler, deleteHandler } from './event.controller';

// Top-level event routes. The game-scoped list/create/export routes are wired
// onto the games router so they keep the /api/games/:id/events shape.
const router = Router();

router.use(authMiddleware);

router.patch('/:eventId', updateHandler);
router.delete('/:eventId', deleteHandler);

export default router;
