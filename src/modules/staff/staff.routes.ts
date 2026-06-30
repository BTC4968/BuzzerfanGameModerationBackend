import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth.middleware';
import { requireRole } from '../../middleware/role.middleware';
import { updateHandler, deleteHandler } from './staff.controller';

// Top-level staff routes. The org-scoped list/create routes are wired onto the
// organisations router so they keep the /api/organisations/:id/staff shape.
const router = Router();

router.use(authMiddleware);

router.patch('/:staffId', requireRole('admin'), updateHandler);
router.delete('/:staffId', requireRole('admin'), deleteHandler);

export default router;
