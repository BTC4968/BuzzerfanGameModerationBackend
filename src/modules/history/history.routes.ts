import { Router } from 'express';
import { authMiddleware } from '../../middleware/auth.middleware';
import { listHandler, getByConfigHandler } from './history.controller';

const router = Router();

router.use(authMiddleware);

router.get('/', listHandler);
router.get('/:configId', getByConfigHandler);

export default router;
