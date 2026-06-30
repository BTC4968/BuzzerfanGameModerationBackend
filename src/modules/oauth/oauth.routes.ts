import { Router } from 'express';
import { exchangeTokenHandler } from './oauth.controller';

// Publishing OAuth code-for-token exchange. Deliberately unauthenticated: the
// browser hits this straight off the provider redirect, before any app session
// is guaranteed to be rehydrated. It is a stateless proxy that only swaps a
// provider auth code for a token using server-held secrets.
const router = Router();

router.get('/', (_req, res) => {
  res.json({
    module: 'oauth',
    endpoints: {
      'POST /token': 'Exchange a provider authorization code for an access token',
    },
  });
});

router.post('/token', exchangeTokenHandler);

export default router;
