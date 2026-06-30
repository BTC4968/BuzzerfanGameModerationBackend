import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth.middleware';
import { requireRole } from '../../middleware/role.middleware';
import { updateHandler, deleteHandler } from './squad.controller';

// Top-level squad routes. The org-scoped list/create routes are wired onto the
// organisations router so they keep the /api/organisations/:id/squad shape.
const router = Router();

router.use(authMiddleware);

router.patch('/:squadMemberId', requireRole('admin'), updateHandler);
router.delete('/:squadMemberId', requireRole('admin'), deleteHandler);

export default router;
