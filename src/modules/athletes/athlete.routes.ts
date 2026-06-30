import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth.middleware';
import { requireRole } from '../../middleware/role.middleware';
import { getHandler, updateHandler } from './athlete.controller';

// /api/athletes. Reads require auth; updates are admin-only.
const router = Router();

router.use(authMiddleware);

router.get('/:userId', getHandler);
router.patch('/:userId', requireRole('admin'), updateHandler);

export default router;
