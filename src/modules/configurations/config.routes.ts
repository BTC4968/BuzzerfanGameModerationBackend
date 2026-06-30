import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth.middleware';
import { requireRole } from '../../middleware/role.middleware';
import { listHandler, getHandler, createHandler, updateHandler, deleteHandler } from './config.controller';

const router = Router();

router.use(authMiddleware);

router.get('/', listHandler);
router.get('/:id', getHandler);
// Create and edit are open to any authenticated user: both produce a pending
// request rather than changing the live value. Only delete stays admin-only.
router.post('/', createHandler);
router.put('/:id', updateHandler);
router.delete('/:id', requireRole('admin'), deleteHandler);

export default router;
