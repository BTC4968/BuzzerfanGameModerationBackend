import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth.middleware';
import { requireRole } from '../../middleware/role.middleware';
import { recordHandler, revenueReportHandler, studentsReportHandler } from './payment.controller';

// Payments and reporting are admin-only. The report routes are static paths, so
// they do not collide with the record route.
const router = Router();

router.use(authMiddleware);
router.use(requireRole('admin'));

router.post('/', recordHandler);
router.get('/reports/revenue', revenueReportHandler);
router.get('/reports/students', studentsReportHandler);

export default router;
