import { describe, it, expect, beforeEach } from 'vitest';
import supertest from 'supertest';
import app from '../../src/app';
import { getDatabase } from '../../src/config/database';
import { seedFootballMapper } from '../../src/modules/games/games.seed';
import { seedTournamentDemo, DEMO_TOURNAMENT_ID } from '../../src/modules/tournaments/tournaments.seed';

const request = supertest(app);

let adminToken: string;
let adminId: string;
let userToken: string;

function auth(token: string) {
  return { Authorization: `Bearer ${token}` };
}

// The test database is never auto-seeded (NODE_ENV=test), so the Sports clubs a
// tournament selects from must be inserted here. Each club gets a small squad so
// match events can reference real players.
async function seedClubs(count: number): Promise<string[]> {
  const db = getDatabase();
  const ids: string[] = [];
  for (let i = 0; i < count; i += 1) {
    const teamId = `club-${i}`;
    await db.prepare(
      `INSERT INTO teams (id, name, short_name, code, primary_color, accent_color)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(teamId, `Club ${i}`, `C${i}`, `C${i}`, '#101010', '#fefefe');
    for (let n = 1; n <= 11; n += 1) {
      await db.prepare(
        `INSERT INTO players (id, team_id, squad_number, display_name, position)
         VALUES (?, ?, ?, ?, ?)`,
      ).run(`${teamId}-p${n}`, teamId, n, `Player ${i}-${n}`, 'Midfield');
    }
    ids.push(teamId);
  }
  return ids;
}

async function setupAccounts() {
  await request.post('/api/auth/register').send({
    email: 'admin@buzzer.dev',
    password: 'password123',
    name: 'Admin User',
  });
  const db = getDatabase();
  await db.prepare("UPDATE users SET role = 'admin' WHERE email = 'admin@buzzer.dev'").run();
  adminId = (await db.prepare("SELECT id FROM users WHERE email = 'admin@buzzer.dev'").get<{ id: string }>())!.id;
  const adminRes = await request.post('/api/auth/login').send({
    email: 'admin@buzzer.dev',
    password: 'password123',
  });
  adminToken = adminRes.body.token;

  const userRes = await request.post('/api/auth/register').send({
    email: 'user@buzzer.dev',
    password: 'password123',
    name: 'Regular User',
  });
  userToken = userRes.body.token;
}

describe('Tournament feature', () => {
  beforeEach(async () => {
    const db = getDatabase();
    // Children first. Prior test files may leave games/events referencing the
    // teams this suite also uses, so clear the full graph (seed wipe order).
    await db.exec('DELETE FROM tournament_match_events');
    await db.exec('DELETE FROM tournament_matches');
    await db.exec('DELETE FROM tournament_teams');
    await db.exec('DELETE FROM tournament_groups');
    await db.exec('DELETE FROM tournaments');
    await db.exec('DELETE FROM clips');
    await db.exec('DELETE FROM mapped_events');
    await db.exec('DELETE FROM games');
    await db.exec('DELETE FROM players');
    await db.exec('DELETE FROM teams');
    await db.exec('DELETE FROM history_logs');
    await db.exec('DELETE FROM config_requests');
    await db.exec('DELETE FROM configurations');
    await db.exec('DELETE FROM users');
    await setupAccounts();
  });

  describe('GET /api/clubs', () => {
    it('lists the clubs for the picker', async () => {
      await seedClubs(3);
      const res = await request.get('/api/clubs').set(auth(adminToken));
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(3);
      expect(res.body[0]).toHaveProperty('id');
      expect(res.body[0]).toHaveProperty('name');
    });

    it('requires authentication', async () => {
      const res = await request.get('/api/clubs');
      expect(res.status).toBe(401);
    });
  });

  describe('GET /api/clubs/:id/players', () => {
    it("lists a club's players for the scorer pickers, ordered by squad number", async () => {
      const db = getDatabase();
      await db.prepare(
        `INSERT INTO teams (id, name, short_name, code, primary_color, accent_color)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).run('club-x', 'Club X', 'CX', 'CX', '#101010', '#fefefe');
      // Insert deliberately out of squad order so the ORDER BY (not the insert
      // order) is what sorts the response.
      for (const n of [7, 1, 10, 3]) {
        await db.prepare(
          `INSERT INTO players (id, team_id, squad_number, display_name, position)
           VALUES (?, ?, ?, ?, ?)`,
        ).run(`club-x-p${n}`, 'club-x', n, `Player X-${n}`, 'Goalkeeper');
      }

      const res = await request.get('/api/clubs/club-x/players').set(auth(adminToken));
      expect(res.status).toBe(200);
      expect(res.body).toHaveLength(4);
      expect(res.body.map((p: { squadNumber: number }) => p.squadNumber)).toEqual([1, 3, 7, 10]);
      expect(res.body[0]).toMatchObject({
        id: 'club-x-p1',
        teamId: 'club-x',
        squadNumber: 1,
        displayName: 'Player X-1',
        position: 'Goalkeeper',
      });
    });

    it('returns 404 for an unknown club', async () => {
      const res = await request.get('/api/clubs/does-not-exist/players').set(auth(adminToken));
      expect(res.status).toBe(404);
    });

    it('requires authentication', async () => {
      const res = await request.get('/api/clubs/club-0/players');
      expect(res.status).toBe(401);
    });
  });

  describe('Knockout creation and generation', () => {
    it('creates a four-club knockout with semis, final and third place', async () => {
      const clubs = await seedClubs(4);
      const res = await request
        .post('/api/tournaments')
        .set(auth(adminToken))
        .send({ name: 'Spring Cup', format: 'knockout', clubIds: clubs });

      expect(res.status).toBe(201);
      expect(res.body.slug).toBe('spring-cup');
      expect(res.body.status).toBe('knockout');
      expect(res.body.teamCount).toBe(4);

      const matches = await request
        .get(`/api/tournaments/${res.body.id}/matches`)
        .set(auth(adminToken));
      const stages = matches.body.map((m: { stage: string }) => m.stage).sort();
      expect(stages).toEqual(['final', 'semi_final', 'semi_final', 'third_place']);
    });

    it('gives byes to the top seeds for a non-power-of-two field', async () => {
      const clubs = await seedClubs(3);
      const res = await request
        .post('/api/tournaments')
        .set(auth(adminToken))
        .send({ name: 'Bye Cup', format: 'knockout', clubIds: clubs });

      const matches = await request
        .get(`/api/tournaments/${res.body.id}/matches`)
        .set(auth(adminToken));
      const semis = matches.body.filter((m: { stage: string }) => m.stage === 'semi_final');
      // One semi is a resolved bye (already played), the other is a real fixture.
      const byes = semis.filter((m: { status: string }) => m.status === 'played');
      expect(byes).toHaveLength(1);
      expect(byes[0].winnerTeamId).toBe(clubs[0]);
    });

    it('rejects creation by a non-admin', async () => {
      const clubs = await seedClubs(4);
      const res = await request
        .post('/api/tournaments')
        .set(auth(userToken))
        .send({ name: 'Nope Cup', format: 'knockout', clubIds: clubs });
      expect(res.status).toBe(403);
    });

    it('rejects an unknown club', async () => {
      await seedClubs(2);
      const res = await request
        .post('/api/tournaments')
        .set(auth(adminToken))
        .send({ name: 'Bad Cup', format: 'knockout', clubIds: ['club-0', 'ghost'] });
      expect(res.status).toBe(400);
    });
  });

  describe('Recording results and advancing a knockout', () => {
    it('plays out a four-club knockout to completion', async () => {
      const clubs = await seedClubs(4);
      const created = await request
        .post('/api/tournaments')
        .set(auth(adminToken))
        .send({ name: 'Cup Run', format: 'knockout', clubIds: clubs });
      const tournamentId = created.body.id;

      const matches = await request
        .get(`/api/tournaments/${tournamentId}/matches`)
        .set(auth(adminToken));
      const semis = matches.body.filter((m: { stage: string }) => m.stage === 'semi_final');

      // Record both semi-finals (home wins each).
      for (const semi of semis) {
        const res = await request
          .post(`/api/tournaments/${tournamentId}/matches/${semi.id}/result`)
          .set(auth(adminToken))
          .send({ homeScore: 2, awayScore: 1 });
        expect(res.status).toBe(200);
        expect(res.body.winnerTeamId).toBe(semi.homeTeamId);
      }

      // Advance fills the final and third-place slots.
      const advanced = await request
        .post(`/api/tournaments/${tournamentId}/advance`)
        .set(auth(adminToken));
      expect(advanced.status).toBe(200);

      const after = await request
        .get(`/api/tournaments/${tournamentId}/matches`)
        .set(auth(adminToken));
      const final = after.body.find((m: { stage: string }) => m.stage === 'final');
      const third = after.body.find((m: { stage: string }) => m.stage === 'third_place');
      expect(final.homeTeamId).not.toBeNull();
      expect(final.awayTeamId).not.toBeNull();
      expect(third.homeTeamId).not.toBeNull();
      expect(third.awayTeamId).not.toBeNull();

      // Record the final and third-place, then a final advance completes it.
      await request
        .post(`/api/tournaments/${tournamentId}/matches/${final.id}/result`)
        .set(auth(adminToken))
        .send({ homeScore: 1, awayScore: 0 });
      await request
        .post(`/api/tournaments/${tournamentId}/matches/${third.id}/result`)
        .set(auth(adminToken))
        .send({ homeScore: 3, awayScore: 2 });

      const done = await request
        .post(`/api/tournaments/${tournamentId}/advance`)
        .set(auth(adminToken));
      expect(done.body.status).toBe('complete');
    });

    it('rejects a drawn knockout result and advancing with results outstanding', async () => {
      const clubs = await seedClubs(4);
      const created = await request
        .post('/api/tournaments')
        .set(auth(adminToken))
        .send({ name: 'Strict Cup', format: 'knockout', clubIds: clubs });
      const tournamentId = created.body.id;
      const matches = await request
        .get(`/api/tournaments/${tournamentId}/matches`)
        .set(auth(adminToken));
      const semi = matches.body.find((m: { stage: string }) => m.stage === 'semi_final');

      const draw = await request
        .post(`/api/tournaments/${tournamentId}/matches/${semi.id}/result`)
        .set(auth(adminToken))
        .send({ homeScore: 1, awayScore: 1 });
      expect(draw.status).toBe(400);

      const early = await request
        .post(`/api/tournaments/${tournamentId}/advance`)
        .set(auth(adminToken));
      expect(early.status).toBe(409);
    });
  });

  describe('Match events and leaders', () => {
    it('records goal, card and save events and computes leaders', async () => {
      const clubs = await seedClubs(2);
      const created = await request
        .post('/api/tournaments')
        .set(auth(adminToken))
        .send({ name: 'Event Cup', format: 'knockout', clubIds: clubs });
      const tournamentId = created.body.id;
      const matches = await request
        .get(`/api/tournaments/${tournamentId}/matches`)
        .set(auth(adminToken));
      const final = matches.body[0];

      const goal = await request
        .post(`/api/tournaments/${tournamentId}/matches/${final.id}/events`)
        .set(auth(adminToken))
        .send({
          type: 'goal',
          teamId: 'club-0',
          playerId: 'club-0-p9',
          assistPlayerId: 'club-0-p10',
          minute: 23,
        });
      expect(goal.status).toBe(201);
      expect(goal.body.playerDisplayName).toBe('Player 0-9');
      expect(goal.body.assistPlayerName).toBe('Player 0-10');

      await request
        .post(`/api/tournaments/${tournamentId}/matches/${final.id}/events`)
        .set(auth(adminToken))
        .send({ type: 'card', teamId: 'club-1', playerId: 'club-1-p4', minute: 40, cardColour: 'yellow' });
      await request
        .post(`/api/tournaments/${tournamentId}/matches/${final.id}/events`)
        .set(auth(adminToken))
        .send({ type: 'save', teamId: 'club-1', playerId: 'club-1-p1', minute: 55 });

      const leaders = await request
        .get(`/api/tournaments/${tournamentId}/leaders`)
        .set(auth(adminToken));
      expect(leaders.body.topScorers[0]).toMatchObject({ playerId: 'club-0-p9', count: 1 });
      expect(leaders.body.topAssists[0]).toMatchObject({ playerId: 'club-0-p10', count: 1 });
      expect(leaders.body.topSaves[0]).toMatchObject({ playerId: 'club-1-p1', count: 1 });
      expect(leaders.body.cards[0]).toMatchObject({ playerId: 'club-1-p4', yellow: 1 });
      // No result was recorded for this match, so the keeper's save counts but the
      // conceded/clean-sheet figures stay zero with matches: 0 (the data gap: a
      // save with no recorded result tells us nothing about goals against).
      expect(leaders.body.bestGoalkeepers[0]).toMatchObject({
        playerId: 'club-1-p1',
        saves: 1,
        goalsConceded: 0,
        cleanSheets: 0,
        matches: 0,
      });
    });

    it('enriches best goalkeepers with conceded and clean sheets from recorded results', async () => {
      const clubs = await seedClubs(2);
      const created = await request
        .post('/api/tournaments')
        .set(auth(adminToken))
        .send({ name: 'Keeper Cup', format: 'knockout', clubIds: clubs });
      const tournamentId = created.body.id;
      const matches = await request
        .get(`/api/tournaments/${tournamentId}/matches`)
        .set(auth(adminToken));
      const final = matches.body[0];
      const homeId = final.homeTeamId as string;
      const awayId = final.awayTeamId as string;

      // Home win 2-0: the home keeper keeps a clean sheet, the away keeper concedes 2.
      await request
        .post(`/api/tournaments/${tournamentId}/matches/${final.id}/result`)
        .set(auth(adminToken))
        .send({ homeScore: 2, awayScore: 0 });

      // Home keeper makes two saves, away keeper one.
      for (const minute of [30, 70]) {
        await request
          .post(`/api/tournaments/${tournamentId}/matches/${final.id}/events`)
          .set(auth(adminToken))
          .send({ type: 'save', teamId: homeId, playerId: `${homeId}-p1`, minute });
      }
      await request
        .post(`/api/tournaments/${tournamentId}/matches/${final.id}/events`)
        .set(auth(adminToken))
        .send({ type: 'save', teamId: awayId, playerId: `${awayId}-p1`, minute: 80 });

      const leaders = await request
        .get(`/api/tournaments/${tournamentId}/leaders`)
        .set(auth(adminToken));
      const gks = leaders.body.bestGoalkeepers as Array<{
        playerId: string;
        saves: number;
        goalsConceded: number;
        cleanSheets: number;
        matches: number;
      }>;
      const homeGk = gks.find((g) => g.playerId === `${homeId}-p1`);
      const awayGk = gks.find((g) => g.playerId === `${awayId}-p1`);
      expect(homeGk).toMatchObject({ saves: 2, goalsConceded: 0, cleanSheets: 1, matches: 1 });
      expect(awayGk).toMatchObject({ saves: 1, goalsConceded: 2, cleanSheets: 0, matches: 1 });
      // Ranked by saves, so the home keeper leads.
      expect(gks[0].playerId).toBe(`${homeId}-p1`);
    });

    it('rejects an event whose player is not in the named club', async () => {
      const clubs = await seedClubs(2);
      const created = await request
        .post('/api/tournaments')
        .set(auth(adminToken))
        .send({ name: 'Ref Cup', format: 'knockout', clubIds: clubs });
      const tournamentId = created.body.id;
      const matches = await request
        .get(`/api/tournaments/${tournamentId}/matches`)
        .set(auth(adminToken));
      const final = matches.body[0];

      const res = await request
        .post(`/api/tournaments/${tournamentId}/matches/${final.id}/events`)
        .set(auth(adminToken))
        // club-1's player attributed to club-0.
        .send({ type: 'goal', teamId: 'club-0', playerId: 'club-1-p9', minute: 10 });
      expect(res.status).toBe(400);
    });
  });

  describe('Group stage standings and advancing', () => {
    it('computes standings and advances qualifiers into a knockout', async () => {
      const clubs = await seedClubs(4);
      const created = await request
        .post('/api/tournaments')
        .set(auth(adminToken))
        .send({
          name: 'League Cup',
          format: 'group_knockout',
          clubIds: clubs,
          numGroups: 2,
          advancePerGroup: 1,
        });
      const tournamentId = created.body.id;
      expect(created.body.status).toBe('group_stage');
      expect(created.body.groups).toHaveLength(2);

      const matches = await request
        .get(`/api/tournaments/${tournamentId}/matches?stage=group`)
        .set(auth(adminToken));
      // Two groups of two clubs => one match each.
      expect(matches.body).toHaveLength(2);

      for (const m of matches.body) {
        await request
          .post(`/api/tournaments/${tournamentId}/matches/${m.id}/result`)
          .set(auth(adminToken))
          .send({ homeScore: 2, awayScore: 0 });
      }

      const standings = await request
        .get(`/api/tournaments/${tournamentId}/standings`)
        .set(auth(adminToken));
      expect(standings.body).toHaveLength(2);
      const firstGroup = standings.body[0];
      expect(firstGroup.standings[0].points).toBe(3);
      expect(firstGroup.standings[0].played).toBe(1);
      expect(firstGroup.standings[1].points).toBe(0);

      const advanced = await request
        .post(`/api/tournaments/${tournamentId}/advance`)
        .set(auth(adminToken));
      expect(advanced.body.status).toBe('knockout');

      const knockoutMatches = await request
        .get(`/api/tournaments/${tournamentId}/matches?stage=final`)
        .set(auth(adminToken));
      // Two qualifiers => a single final, populated with both group winners.
      expect(knockoutMatches.body).toHaveLength(1);
      expect(knockoutMatches.body[0].homeTeamId).not.toBeNull();
      expect(knockoutMatches.body[0].awayTeamId).not.toBeNull();
    });

    it('refuses to advance the group stage with matches unplayed', async () => {
      const clubs = await seedClubs(4);
      const created = await request
        .post('/api/tournaments')
        .set(auth(adminToken))
        .send({
          name: 'Unfinished Cup',
          format: 'group_knockout',
          clubIds: clubs,
          numGroups: 2,
          advancePerGroup: 1,
        });
      const res = await request
        .post(`/api/tournaments/${created.body.id}/advance`)
        .set(auth(adminToken));
      expect(res.status).toBe(409);
    });
  });

  describe('Match scheduling persistence', () => {
    // A single group of four clubs yields a six-match round robin, giving both
    // team-sharing pairs (e.g. 0v1 and 0v2 share club-0) and disjoint pairs
    // (0v1 and 2v3), which the conflict tests below rely on.
    async function createGroupOfFour(): Promise<{ tournamentId: string; matches: any[] }> {
      const clubs = await seedClubs(4);
      const created = await request
        .post('/api/tournaments')
        .set(auth(adminToken))
        .send({
          name: 'Schedule Cup',
          format: 'group_knockout',
          clubIds: clubs,
          numGroups: 1,
          advancePerGroup: 2,
        });
      const tournamentId = created.body.id as string;
      const matches = await request
        .get(`/api/tournaments/${tournamentId}/matches?stage=group`)
        .set(auth(adminToken));
      expect(matches.body).toHaveLength(6);
      return { tournamentId, matches: matches.body };
    }

    // Finds the group match between two specific clubs regardless of home/away order.
    function matchFor(matches: any[], a: string, b: string): any {
      const found = matches.find(
        (m) =>
          (m.homeTeamId === a && m.awayTeamId === b) ||
          (m.homeTeamId === b && m.awayTeamId === a),
      );
      expect(found, `expected a match between ${a} and ${b}`).toBeTruthy();
      return found;
    }

    it('saves a schedule on the match and rehydrates it on reload', async () => {
      const { tournamentId, matches } = await createGroupOfFour();
      const match = matches[0];

      const res = await request
        .put(`/api/tournaments/${tournamentId}/matches/${match.id}/schedule`)
        .set(auth(adminToken))
        .send({ scheduledAt: '2026-07-01T14:00:00.000Z', venueId: 'venue-1', refereeId: 'ref-1' });

      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        id: match.id,
        scheduledAt: '2026-07-01T14:00:00.000Z',
        venueId: 'venue-1',
        refereeId: 'ref-1',
      });

      // Reload through the list endpoint: the saved values come back.
      const reload = await request
        .get(`/api/tournaments/${tournamentId}/matches?stage=group`)
        .set(auth(adminToken));
      const reloaded = reload.body.find((m: { id: string }) => m.id === match.id);
      expect(reloaded).toMatchObject({
        scheduledAt: '2026-07-01T14:00:00.000Z',
        venueId: 'venue-1',
        refereeId: 'ref-1',
      });
    });

    it('clears a schedule when scheduledAt is null', async () => {
      const { tournamentId, matches } = await createGroupOfFour();
      const match = matches[0];

      await request
        .put(`/api/tournaments/${tournamentId}/matches/${match.id}/schedule`)
        .set(auth(adminToken))
        .send({ scheduledAt: '2026-07-01T14:00:00.000Z', venueId: 'venue-1', refereeId: 'ref-1' });

      const cleared = await request
        .put(`/api/tournaments/${tournamentId}/matches/${match.id}/schedule`)
        .set(auth(adminToken))
        .send({ scheduledAt: null });

      expect(cleared.status).toBe(200);
      expect(cleared.body).toMatchObject({ scheduledAt: null, venueId: null, refereeId: null });

      const reload = await request
        .get(`/api/tournaments/${tournamentId}/matches?stage=group`)
        .set(auth(adminToken));
      const reloaded = reload.body.find((m: { id: string }) => m.id === match.id);
      expect(reloaded.scheduledAt).toBeNull();
      expect(reloaded.venueId).toBeNull();
      expect(reloaded.refereeId).toBeNull();
    });

    it('rejects a slot that puts a team in two matches on the same day', async () => {
      const { tournamentId, matches } = await createGroupOfFour();
      const first = matchFor(matches, 'club-0', 'club-1');
      const second = matchFor(matches, 'club-0', 'club-2'); // shares club-0

      await request
        .put(`/api/tournaments/${tournamentId}/matches/${first.id}/schedule`)
        .set(auth(adminToken))
        .send({ scheduledAt: '2026-07-01T10:00:00.000Z', venueId: 'venue-1', refereeId: 'ref-1' });

      // Same calendar day, different venue and referee, far apart in time: only the
      // team-per-day rule should bite.
      const res = await request
        .put(`/api/tournaments/${tournamentId}/matches/${second.id}/schedule`)
        .set(auth(adminToken))
        .send({ scheduledAt: '2026-07-01T18:00:00.000Z', venueId: 'venue-2', refereeId: 'ref-2' });

      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/already scheduled to play on this day/i);
    });

    it('rejects a referee double-booked across overlapping matches', async () => {
      const { tournamentId, matches } = await createGroupOfFour();
      const first = matchFor(matches, 'club-0', 'club-1');
      const second = matchFor(matches, 'club-2', 'club-3'); // disjoint teams

      await request
        .put(`/api/tournaments/${tournamentId}/matches/${first.id}/schedule`)
        .set(auth(adminToken))
        .send({ scheduledAt: '2026-07-01T10:00:00.000Z', venueId: 'venue-1', refereeId: 'ref-1' });

      // Overlapping time (90-min default duration), same referee, different venue:
      // isolates the referee-overlap rule from the team and venue rules.
      const res = await request
        .put(`/api/tournaments/${tournamentId}/matches/${second.id}/schedule`)
        .set(auth(adminToken))
        .send({ scheduledAt: '2026-07-01T11:00:00.000Z', venueId: 'venue-2', refereeId: 'ref-1' });

      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/officiating an overlapping match/i);
    });

    it('rejects a slot inside the same-venue buffer', async () => {
      const { tournamentId, matches } = await createGroupOfFour();
      const first = matchFor(matches, 'club-0', 'club-1');
      const second = matchFor(matches, 'club-2', 'club-3'); // disjoint teams

      await request
        .put(`/api/tournaments/${tournamentId}/matches/${first.id}/schedule`)
        .set(auth(adminToken))
        .send({ scheduledAt: '2026-07-01T10:00:00.000Z', venueId: 'venue-1', refereeId: 'ref-1' });

      // Same venue, different referee, starts 15 min after the first ends — inside
      // the 30-minute buffer. Isolates the venue-buffer rule.
      const res = await request
        .put(`/api/tournaments/${tournamentId}/matches/${second.id}/schedule`)
        .set(auth(adminToken))
        .send({ scheduledAt: '2026-07-01T11:45:00.000Z', venueId: 'venue-1', refereeId: 'ref-2' });

      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/buffer/i);
    });

    it('allows a conflict-free second placement', async () => {
      const { tournamentId, matches } = await createGroupOfFour();
      const first = matchFor(matches, 'club-0', 'club-1');
      const second = matchFor(matches, 'club-2', 'club-3');

      await request
        .put(`/api/tournaments/${tournamentId}/matches/${first.id}/schedule`)
        .set(auth(adminToken))
        .send({ scheduledAt: '2026-07-01T10:00:00.000Z', venueId: 'venue-1', refereeId: 'ref-1' });

      // Different day, venue and referee: no rule applies.
      const res = await request
        .put(`/api/tournaments/${tournamentId}/matches/${second.id}/schedule`)
        .set(auth(adminToken))
        .send({ scheduledAt: '2026-07-02T10:00:00.000Z', venueId: 'venue-2', refereeId: 'ref-2' });

      expect(res.status).toBe(200);
      expect(res.body.venueId).toBe('venue-2');
    });

    it('rejects scheduling by a non-admin', async () => {
      const { tournamentId, matches } = await createGroupOfFour();
      const res = await request
        .put(`/api/tournaments/${tournamentId}/matches/${matches[0].id}/schedule`)
        .set(auth(userToken))
        .send({ scheduledAt: '2026-07-01T14:00:00.000Z', venueId: 'venue-1', refereeId: 'ref-1' });
      expect(res.status).toBe(403);
    });

    it('requires authentication', async () => {
      const { tournamentId, matches } = await createGroupOfFour();
      const res = await request
        .put(`/api/tournaments/${tournamentId}/matches/${matches[0].id}/schedule`)
        .send({ scheduledAt: '2026-07-01T14:00:00.000Z', venueId: 'venue-1', refereeId: 'ref-1' });
      expect(res.status).toBe(401);
    });
  });

  describe('Demo seed', () => {
    it('produces a part-played tournament with non-empty standings and leaders', async () => {
      // The clubs and players the demo references come from the football mapper
      // seed; the test database is never auto-seeded.
      await seedFootballMapper({ id: adminId, name: 'Admin User' });
      await seedTournamentDemo({ id: adminId, name: 'Admin User' });

      const detail = await request.get(`/api/tournaments/${DEMO_TOURNAMENT_ID}`).set(auth(adminToken));
      expect(detail.status).toBe(200);
      expect(detail.body.status).toBe('group_stage');
      expect(detail.body.teamCount).toBe(6);
      expect(detail.body.groups).toHaveLength(2);

      const matches = await request
        .get(`/api/tournaments/${DEMO_TOURNAMENT_ID}/matches?stage=group`)
        .set(auth(adminToken));
      expect(matches.body).toHaveLength(6);
      const scheduled = matches.body.filter((m: { status: string }) => m.status === 'scheduled');
      const played = matches.body.filter((m: { status: string }) => m.status === 'played');
      expect(scheduled.length).toBeGreaterThan(0);
      expect(played.length).toBeGreaterThan(0);

      const standings = await request
        .get(`/api/tournaments/${DEMO_TOURNAMENT_ID}/standings`)
        .set(auth(adminToken));
      const leader = standings.body[0].standings[0];
      expect(leader.points).toBe(6);
      expect(leader.played).toBe(2);

      const leaders = await request
        .get(`/api/tournaments/${DEMO_TOURNAMENT_ID}/leaders`)
        .set(auth(adminToken));
      expect(leaders.body.topScorers[0].count).toBe(3);
      expect(leaders.body.topAssists.length).toBeGreaterThan(0);
      expect(leaders.body.topSaves.length).toBeGreaterThan(0);
      expect(leaders.body.bestGoalkeepers.length).toBeGreaterThan(0);
      expect(leaders.body.bestGoalkeepers[0]).toHaveProperty('cleanSheets');
      expect(leaders.body.cards.length).toBeGreaterThan(0);
    });
  });
});
