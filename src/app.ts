import path from 'path';
import express from 'express';
import cors from 'cors';
import { ENV } from './config/env';
import { runMigrations } from './config/database';
import { autoSeedIfEmpty } from './config/auto-seed';
import { errorMiddleware } from './middleware/error.middleware';
import authRoutes from './modules/auth/auth.routes';
import userRoutes from './modules/users/user.routes';
import configRoutes from './modules/configurations/config.routes';
import requestRoutes from './modules/requests/request.routes';
import historyRoutes from './modules/history/history.routes';
import gameRoutes from './modules/games/game.routes';
import eventRoutes from './modules/events/event.routes';
import clipRoutes from './modules/clips/clip.routes';
import organisationRoutes, { organisationSingleRouter } from './modules/organisations/organisation.routes';
import athleteRoutes from './modules/athletes/athlete.routes';
import squadRoutes from './modules/squad/squad.routes';
import staffRoutes from './modules/staff/staff.routes';
import oauthRoutes from './modules/oauth/oauth.routes';
import i18nRoutes from './modules/i18n/i18n.routes';
import studentRoutes from './modules/payments/student.routes';
import paymentSettingsRoutes from './modules/payments/payment-settings.routes';
import paymentRoutes from './modules/payments/payment.routes';
import clubRoutes from './modules/clubs/club.routes';
import tournamentRoutes from './modules/tournaments/tournament.routes';
import schedulingRoutes from './modules/scheduling/scheduling.routes';
import videoGameRoutes from './modules/video-games/video-game.routes';
import { serveGameFromBlob } from './modules/video-games/video-game.controller';
import { useBlob } from './modules/video-games/video-game.service';

const app = express();

app.use(cors({
  origin: ENV.CORS_ALLOWED_ORIGINS,
  credentials: true,
}));
app.use(express.json());

// Public play route for uploaded games. On the filesystem (local/test) express.static
// handles MIME (incl. application/wasm), range and path-traversal. In Blob mode (prod)
// we cannot link the raw CDN url because Blob serves html with a forced attachment
// disposition, so we proxy the bytes through the API with corrected headers instead.
app.use(
  '/games',
  useBlob ? serveGameFromBlob : express.static(path.join(ENV.STORAGE_DIR, 'games'), { index: 'index.html' }),
);

// The data layer is async (libSQL/Turso), so schema setup and seeding run as a
// single bootstrap promise. The seed gate below awaits it before any DB route.
const seedReady = (async () => {
  await runMigrations();
  await autoSeedIfEmpty();
})();

app.get('/', (_req, res) => {
  res.json({
    name: 'Buzzer Game Moderation API',
    version: '1.0.0',
    endpoints: {
      health: '/api/health',
      auth: '/api/auth',
      users: '/api/users',
      configurations: '/api/configurations',
      requests: '/api/requests',
      history: '/api/history',
      games: '/api/games',
      events: '/api/events',
      clips: '/api/clips',
      organisation: '/api/organisation',
      organisations: '/api/organisations',
      athletes: '/api/athletes',
      squad: '/api/squad',
      staff: '/api/staff',
      oauth: '/api/oauth',
      i18n: '/api/i18n',
      students: '/api/students',
      paymentSettings: '/api/payment-settings',
      payments: '/api/payments',
      clubs: '/api/clubs',
      tournaments: '/api/tournaments',
      scheduling: '/api/scheduling',
    },
  });
});

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});

// Publishing OAuth token exchange is a stateless proxy with no database access,
// so it is mounted ahead of the seed gate below.
app.use('/api/oauth', oauthRoutes);

// Localisation bundles are committed JSON served from memory, stateless and with
// no database access, so they are mounted ahead of the seed gate too.
app.use('/api/i18n', i18nRoutes);

app.use(async (_req, _res, next) => {
  await seedReady;
  next();
});

app.use('/api/auth', authRoutes);
app.use('/api/users', userRoutes);
app.use('/api/configurations', configRoutes);
app.use('/api/requests', requestRoutes);
app.use('/api/history', historyRoutes);
app.use('/api/games', gameRoutes);
app.use('/api/events', eventRoutes);
app.use('/api/clips', clipRoutes);
app.use('/api/organisation', organisationSingleRouter);
app.use('/api/organisations', organisationRoutes);
app.use('/api/athletes', athleteRoutes);
app.use('/api/squad', squadRoutes);
app.use('/api/staff', staffRoutes);
app.use('/api/students', studentRoutes);
app.use('/api/payment-settings', paymentSettingsRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/clubs', clubRoutes);
app.use('/api/tournaments', tournamentRoutes);
app.use('/api/scheduling', schedulingRoutes);
app.use('/api/video-games', videoGameRoutes);

app.use(errorMiddleware);

export { seedReady };
export default app;
