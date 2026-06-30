import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth.middleware';
import { requireRole } from '../../middleware/role.middleware';
import { getHandler, updateHandler } from './payment-settings.controller';

// The flat monthly fee. Admin-only, single settings row.
const router = Router();

router.use(authMiddleware);
router.use(requireRole('admin'));

router.get('/', getHandler);
router.patch('/', updateHandler);

export default router;
