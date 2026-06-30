import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth.middleware';
import { requireRole } from '../../middleware/role.middleware';
import { suggestHandler, rulesHandler, validateHandler } from './scheduling.controller';

// Smart Resource Allocator / Time-Slot Mapper. Stateless: every request carries
// its own matches, venues (Arena Set) and referee availability, so there is no
// repository and nothing is persisted. Reading the rule contract and validating
// a proposed drop are open to any authenticated user; running the solver is
// admin-only, matching the write split used by the games and tournaments routers.
const router = Router();

router.use(authMiddleware);

router.get('/rules', rulesHandler);
router.post('/validate', validateHandler);
router.post('/suggest', requireRole('admin'), suggestHandler);

export default router;
