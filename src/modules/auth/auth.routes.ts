import { Router } from 'express';
import { registerHandler, loginHandler, meHandler } from './auth.controller';
import { authMiddleware } from '../../middleware/auth.middleware';

const router = Router();

router.get('/', (_req, res) => {
  res.json({
    module: 'auth',
    endpoints: {
      'POST /register': 'Create a new account',
      'POST /login': 'Login and receive JWT token',
      'GET /me': 'Get current user info (requires auth)',
    },
  });
});

router.post('/register', registerHandler);
router.post('/login', loginHandler);
router.get('/me', authMiddleware, meHandler);

export default router;
