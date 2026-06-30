import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth.middleware';
import { requireRole } from '../../middleware/role.middleware';
import { listHandler, getHandler, createHandler, approveHandler, rejectHandler } from './request.controller';

const router = Router();

router.use(authMiddleware);

router.get('/', listHandler);
router.get('/:id', getHandler);
router.post('/', createHandler);
router.put('/:id/approve', requireRole('admin'), approveHandler);
router.put('/:id/reject', requireRole('admin'), rejectHandler);

export default router;
