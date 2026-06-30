import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth.middleware';
import { updateHandler, deleteHandler } from './clip.controller';

// Top-level clip routes. The game-scoped list/create routes are wired onto the
// games router so they keep the /api/games/:id/clips shape.
const router = Router();

router.use(authMiddleware);

router.patch('/:clipId', updateHandler);
router.delete('/:clipId', deleteHandler);

export default router;
