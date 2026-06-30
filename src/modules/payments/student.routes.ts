import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth.middleware';
import { requireRole } from '../../middleware/role.middleware';
import { listHandler, getHandler, createHandler, updateHandler } from './student.controller';
import { historyHandler } from './payment.controller';

// Students are admin-only. Soft-delete is via the active flag (PATCH), no hard
// delete. The per-student payment history lives here to keep the /students/:id
// URL shape (same pattern the games router uses for nested events/clips).
const router = Router();

router.use(authMiddleware);
router.use(requireRole('admin'));

router.get('/', listHandler);
router.post('/', createHandler);
router.get('/:id', getHandler);
router.patch('/:id', updateHandler);
router.get('/:id/payments', historyHandler);

export default router;
