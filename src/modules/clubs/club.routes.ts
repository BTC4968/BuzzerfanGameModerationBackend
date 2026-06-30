import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth.middleware';
import { listHandler, listPlayersHandler } from './club.controller';

// Clubs are the Sports teams, read-only here so the tournament create flow has a
// club list to choose from, plus each club's players for the scorer/assist
// pickers. Any authenticated user may read.
const router = Router();

router.use(authMiddleware);
router.get('/', listHandler);
router.get('/:id/players', listPlayersHandler);

export default router;
