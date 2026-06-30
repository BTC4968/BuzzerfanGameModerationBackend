import { Router } from 'express';
import { getBundleHandler, listLanguagesHandler } from './i18n.controller';

// Per-language UI string bundles for the console frontend. Deliberately
// unauthenticated and stateless: the client fetches strings on load, before any
// app session is guaranteed. Bundles are committed JSON served from memory, with
// no database access.
const router = Router();

router.get('/', listLanguagesHandler);
router.get('/:lang', getBundleHandler);

export default router;
