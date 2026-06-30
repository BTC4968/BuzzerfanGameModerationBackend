import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth.middleware';
import { listHandler } from './user.controller';

const router = Router();

router.use(authMiddleware);

// GET /api/users -> all auth users for the squad member picker.
router.get('/', listHandler);

export default router;
