import { Router } from 'express';
import multer, { MulterError } from 'multer';
import { authMiddleware } from '../../middleware/auth.middleware';
import { ENV } from '../../config/env';
import { ValidationError } from '../../common/errors';
import { uploadHandler, listHandler, getHandler, deleteHandler, originalHandler } from './video-game.controller';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: ENV.MAX_UPLOAD_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    const isZip =
      /\.zip$/i.test(file.originalname) ||
      ['application/zip', 'application/x-zip-compressed', 'application/octet-stream'].includes(file.mimetype);
    if (!isZip) {
      cb(new ValidationError('Only .zip uploads are accepted.'));
      return;
    }
    cb(null, true);
  },
});

// ponytail: map multer's own errors to 400 (reuse ValidationError) rather than add
// a 413 class; otherwise they surface as a generic 500.
function uploadErr(err: unknown): Error {
  if (err instanceof MulterError) {
    const mb = Math.floor(ENV.MAX_UPLOAD_BYTES / (1024 * 1024));
    return new ValidationError(err.code === 'LIMIT_FILE_SIZE' ? `File exceeds the ${mb}MB limit.` : err.message);
  }
  return err instanceof Error ? err : new ValidationError('Upload failed.');
}

const router = Router();
router.use(authMiddleware);

router.post('/', (req, res, next) => {
  upload.single('file')(req, res, (err: unknown) => (err ? next(uploadErr(err)) : next()));
}, uploadHandler);
router.get('/', listHandler);
router.get('/:id', getHandler);
router.get('/:id/original', originalHandler);
router.delete('/:id', deleteHandler);

export default router;
