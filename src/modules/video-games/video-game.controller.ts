import { Request, Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../../common/types';
import { ValidationError } from '../../common/errors';
import { contentTypeForPath } from '../../common/mime';
import { ENV } from '../../config/env';
import * as repo from './video-game.repository';
import * as service from './video-game.service';

export async function uploadHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    if (!req.file) throw new ValidationError('Upload a .zip file in the "file" field.');
    const title = typeof req.body?.title === 'string' ? req.body.title : undefined;
    res.status(201).json(
      await service.uploadGame(
        { buffer: req.file.buffer, originalName: req.file.originalname, title },
        req.user!.id,
      ),
    );
  } catch (err) {
    next(err);
  }
}

export async function listHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json(
      await service.listGames({
        page: req.query.page ? Number(req.query.page) : undefined,
        pageSize: req.query.pageSize ? Number(req.query.pageSize) : undefined,
      }),
    );
  } catch (err) {
    next(err);
  }
}

export async function getHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    res.json(await service.getGame(req.params.id as string));
  } catch (err) {
    next(err);
  }
}

export async function deleteHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    await service.deleteGame(req.params.id as string);
    res.status(204).send();
  } catch (err) {
    next(err);
  }
}

export async function originalHandler(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  try {
    const dl = await service.getOriginalDownload(req.params.id as string);
    if (dl.kind === 'redirect') {
      res.redirect(dl.url);
      return;
    }
    res.download(dl.path, dl.fileName);

  } catch (err) {
    next(err);
  }
}
// Public play route, used only when games live in Vercel Blob (prod). Blob serves
// html/svg with Content-Disposition: attachment as an anti-XSS measure and gives no
// way to override it, so the raw CDN url downloads index.html instead of rendering
// it. We re-stream the bytes through the API with our own Content-Type (no
// attachment) so the game plays. Whole-file buffering is fine for game assets (a few
// MB each); the Range header is forwarded so audio/wasm seeking still gets a 206.
// Local/test filesystem mode is served by express.static instead (see app.ts).
// ponytail: every asset hits the function, but Blob's own long cache-control is
// passed through, so repeat loads are served from the browser/edge cache.
export async function serveGameFromBlob(req: Request, res: Response, next: NextFunction) {
  try {
    const match = req.path.match(/^\/([^/]+)(?:\/(.*))?$/);
    if (!match) {
      next();
      return;
    }
    const gameId = match[1] as string;
    const relPath = match[2] ?? '';
    if (relPath.includes('..')) {
      res.sendStatus(400);
      return;
    }
    const row = await repo.findById(gameId);
    if (!row) {
      res.sendStatus(404);
      return;
    }
    if (relPath === '') {
      res.redirect(301, `${ENV.PUBLIC_BASE_URL}/games/${gameId}/${row.entry}`);
      return;
    }

    const range = req.headers.range;
    const upstream = await fetch(`${row.public_base_url}/${relPath}`, range ? { headers: { Range: range } } : {});
    if (upstream.status === 404) {
      res.sendStatus(404);
      return;
    }
    if (!upstream.ok && upstream.status !== 206) {
      res.sendStatus(502);
      return;
    }
    res.status(upstream.status);
    res.setHeader('Content-Type', contentTypeForPath(relPath));
    for (const header of ['content-length', 'content-range', 'accept-ranges', 'cache-control']) {
      const value = upstream.headers.get(header);
      if (value) res.setHeader(header, value);
    }
    res.end(Buffer.from(await upstream.arrayBuffer()));
  } catch (err) {
    next(err);
  }
}
