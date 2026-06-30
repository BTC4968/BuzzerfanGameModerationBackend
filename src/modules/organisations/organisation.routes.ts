import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth.middleware';
import { requireRole } from '../../middleware/role.middleware';
import { getSingleHandler, arenasHandler } from './organisation.controller';
import {
  listForOrgHandler as listSquadHandler,
  createForOrgHandler as createSquadHandler,
} from '../squad/squad.controller';
import {
  listForOrgHandler as listStaffHandler,
  createForOrgHandler as createStaffHandler,
} from '../staff/staff.controller';

// Plural router mounted at /api/organisations. It also hosts the org-scoped
// squad/staff/arena routes to preserve the URL shape (same pattern the games
// router uses for events/clips). Reads require auth; create is admin-only.
const router = Router();

router.use(authMiddleware);

router.get('/:id/squad', listSquadHandler);
router.post('/:id/squad', requireRole('admin'), createSquadHandler);

router.get('/:id/staff', listStaffHandler);
router.post('/:id/staff', requireRole('admin'), createStaffHandler);

router.get('/:id/arenas', arenasHandler);

export default router;

// Singular router mounted at /api/organisation for the single seeded org.
const singleRouter = Router();
singleRouter.use(authMiddleware);
singleRouter.get('/', getSingleHandler);

export { singleRouter as organisationSingleRouter };
