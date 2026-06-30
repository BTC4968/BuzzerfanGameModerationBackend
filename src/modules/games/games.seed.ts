import crypto from 'crypto';
import * as teamRepo from '../teams/team.repository';
import * as gameRepo from './game.repository';
import * as eventRepo from '../events/event.repository';
import * as clipRepo from '../clips/clip.repository';

interface SeedCreator {
  id: string;
  name: string;
}

interface PlayerSeed {
  id: string;
  squadNumber: number;
  displayName: string;
  position: string;
}

// Fixed seed ids. Every serverless instance runs auto-seed against its own
// ephemeral /tmp SQLite, so the ids must be hardcoded (not randomly generated)
// for a game/team/player id returned by one instance to resolve on another.
// Real v4-format UUIDs, just frozen as constants. Exported so other seed
// modules (e.g. the organisation arena link) can reference the same game.
export const PALM_CITY_TEAM_ID = 'ba9f8025-93db-4f93-8ed5-cd9ea461c627';
export const RIVERSIDE_TEAM_ID = 'afdc1327-8da6-442b-8d91-810447c0699e';
export const PALM_CITY_VS_RIVERSIDE_GAME_ID = '653d85ee-69cc-452b-b483-4be05f030013';
export const PALM_CITY_VS_RIVERSIDE_GAME_SLUG = 'fc-palm-city-vs-riverside-rovers';

// Filler-game club ids, exported so the tournament demo seed can build a
// tournament from clubs that already exist (each carries a full standard XI via
// deterministicPlayerId, so match events can reference real players).
export const COASTAL_UNITED_TEAM_ID = 'baa79ff3-4e85-41dd-808a-fd018fc1e8e8';
export const HARBOR_ATHLETIC_TEAM_ID = '7593b5b6-b698-4e22-b3b3-3d56207f5fcd';
export const SUMMIT_RANGERS_TEAM_ID = '2c00e8fd-a6ba-4c4b-9e66-3988c7cd751b';
export const VALLEY_FC_TEAM_ID = '5fbace9f-c058-48e8-b34a-bdf9537c57ac';
export const IRONSIDE_UNITED_TEAM_ID = 'bfbedfdf-5ca6-4760-8b7e-237d90e18bc7';
export const MEADOWBROOK_FC_TEAM_ID = 'c7281988-4571-42d0-a604-b7c716ac3110';

const EVENT_KDB_PASS_ID = '29be8616-9430-4806-b34b-0e74df0f8f07';
const EVENT_HAALAND_SHOT_ID = '2c1e5964-93d0-4ffe-9f9f-e6f9b19a9550';
const EVENT_FODEN_DRIBBLE_ID = '2dbef640-695a-4f43-b377-1c4b361162e3';
const EVENT_SALAH_SHOT_ID = 'edd83169-ffa3-4ea7-ba82-ae97b2387f81';

const CLIP_HAALAND_CHANCE_ID = 'dd2fdb62-e9f0-4250-ae29-c0cdc4ca1347';
const CLIP_FODEN_RUN_ID = 'd839d9ea-8ed9-45f6-9e46-c1cb6626bda0';

// Real, public, embeddable football footage: "45 Minutes of The Most Cinematic
// Moments in Football History" (creator channel upload, not a livestream/premiere
// and not a broadcaster/FIFA full match, which show a "Watch on YouTube" block on
// third-party embeds). duration matches the real video length so the scrubber and
// the seeded event/clip markers line up. Shared by the main fixture and the extra
// demo games below.
const DEMO_VIDEO_URL = 'https://www.youtube.com/watch?v=aUL3haqhg_8';
const DEMO_VIDEO_DURATION_SEC = 2848;

const PALM_CITY_PLAYERS: PlayerSeed[] = [
  { id: '1d4592f2-973b-4e7f-a36e-c6195eb6143c', squadNumber: 1, displayName: 'Stefan Ortega', position: 'Goalkeeper' },
  { id: '63d10ea0-0046-440d-891c-fd8e3efb7076', squadNumber: 2, displayName: 'Kyle Walker', position: 'Right Back' },
  { id: 'ebff6a06-a029-487d-aa1a-ca7d9a9ca688', squadNumber: 3, displayName: 'Ruben Dias', position: 'Centre Back' },
  { id: 'eab40616-4a6a-489b-bced-54eb277896f7', squadNumber: 5, displayName: 'John Stones', position: 'Centre Back' },
  { id: '334dbe8d-40a4-4ec8-87cb-cffc6a21c852', squadNumber: 6, displayName: 'Nathan Ake', position: 'Left Back' },
  { id: 'c45f5897-7486-4de7-8c63-881c70b67e63', squadNumber: 16, displayName: 'Rodri', position: 'Defensive Midfield' },
  { id: 'c1525b0d-f751-49df-9244-8a283c5b21a0', squadNumber: 8, displayName: 'Mateo Kovacic', position: 'Central Midfield' },
  { id: 'ad38cb65-eadb-42ac-a96d-01e81e0486fd', squadNumber: 20, displayName: 'Bernardo Silva', position: 'Central Midfield' },
  { id: 'd4a29262-fd26-4737-9e0b-e2f5b7a9e600', squadNumber: 17, displayName: 'Kevin De Bruyne', position: 'Attacking Midfield' },
  { id: '9d92a7ae-8dcf-4af9-b4bc-2f5a7b4ca87e', squadNumber: 47, displayName: 'Phil Foden', position: 'Right Wing' },
  { id: '39e88417-88fb-4af0-b565-ee7946ceb914', squadNumber: 10, displayName: 'Jack Grealish', position: 'Left Wing' },
  { id: '728c6811-9e4d-496f-bbf0-a344c9979ead', squadNumber: 9, displayName: 'Erling Haaland', position: 'Striker' },
  { id: 'c26f967a-7ae3-49d7-bd8b-ba21e208ee9b', squadNumber: 26, displayName: 'Riyad Mahrez', position: 'Right Wing' },
  { id: '679b2013-24a9-4b9f-b8bd-2d182e747ea7', squadNumber: 24, displayName: 'Josko Gvardiol', position: 'Centre Back' },
  { id: 'ea676b15-bc43-40a0-87aa-cc4ead6ae97a', squadNumber: 21, displayName: 'Sergio Gomez', position: 'Left Back' },
];

const RIVERSIDE_PLAYERS: PlayerSeed[] = [
  { id: '670b1b9c-893a-47f2-ac07-455b151c53ba', squadNumber: 1, displayName: 'Alisson Becker', position: 'Goalkeeper' },
  { id: 'd95a22aa-94c2-4ccd-bddf-c6f2ed00feb6', squadNumber: 66, displayName: 'Trent Alexander-Arnold', position: 'Right Back' },
  { id: 'cbf3d0e6-a005-4c93-8362-025920f52b1d', squadNumber: 4, displayName: 'Virgil van Dijk', position: 'Centre Back' },
  { id: 'e6e79696-77e9-487d-a49d-d0db626e9973', squadNumber: 5, displayName: 'Ibrahima Konate', position: 'Centre Back' },
  { id: '3277448a-0407-4dbe-b46b-ca3876753a5f', squadNumber: 26, displayName: 'Andrew Robertson', position: 'Left Back' },
  { id: 'bd7a0425-c377-4f21-b732-a34c83cf3ced', squadNumber: 3, displayName: 'Wataru Endo', position: 'Defensive Midfield' },
  { id: 'fc2a0c6a-7f97-478d-81b7-11d653e8eefc', squadNumber: 8, displayName: 'Dominik Szoboszlai', position: 'Central Midfield' },
  { id: 'a3cc5c79-9ab2-4f5e-8b89-25f14810bf42', squadNumber: 10, displayName: 'Alexis Mac Allister', position: 'Central Midfield' },
  { id: '0b120e29-1eb8-45a5-8a20-a1aa7720b65c', squadNumber: 17, displayName: 'Curtis Jones', position: 'Central Midfield' },
  { id: 'b16a8a6c-3991-4bc6-b907-8770ea53867c', squadNumber: 7, displayName: 'Luis Diaz', position: 'Left Wing' },
  { id: '88534499-52f1-4335-b287-fa86bae8729b', squadNumber: 11, displayName: 'Mohamed Salah', position: 'Right Wing' },
  { id: '77b3f7cc-6c8f-4f1c-9408-929bf0212562', squadNumber: 9, displayName: 'Darwin Nunez', position: 'Striker' },
  { id: 'ebc429f2-46a7-4dac-88e9-f66dca82a9bb', squadNumber: 18, displayName: 'Cody Gakpo', position: 'Striker' },
  { id: 'e0dd3002-1e47-4f3d-a6c8-95ac55b7a5b0', squadNumber: 20, displayName: 'Diogo Jota', position: 'Striker' },
  { id: '67bf349c-e4c2-4de3-a237-ff99daaed1bc', squadNumber: 84, displayName: 'Conor Bradley', position: 'Right Back' },
];

async function seedTeam(
  teamId: string,
  name: string,
  shortName: string,
  code: string,
  primaryColor: string,
  accentColor: string,
  players: PlayerSeed[],
): Promise<{ teamId: string; playerIds: Record<number, string> }> {
  await teamRepo.createTeam({
    id: teamId,
    name,
    short_name: shortName,
    code,
    crest_url: null,
    primary_color: primaryColor,
    accent_color: accentColor,
  });

  const playerIds: Record<number, string> = {};
  for (const p of players) {
    await teamRepo.createPlayer({
      id: p.id,
      team_id: teamId,
      squad_number: p.squadNumber,
      display_name: p.displayName,
      position: p.position,
    });
    playerIds[p.squadNumber] = p.id;
  }

  return { teamId, playerIds };
}

// Seeds the demo Football Game Mapper data: two teams (~15 players each), one
// in-progress game, sample events, and clips. Idempotent guard lives in the
// callers (auto-seed only runs on an empty DB; the manual seed wipes first).
export async function seedFootballMapper(creator: SeedCreator): Promise<void> {
  const home = await seedTeam(PALM_CITY_TEAM_ID, 'FC Palm City', 'Palm City', 'PLM', '#0a7d4b', '#ffffff', PALM_CITY_PLAYERS);
  const away = await seedTeam(RIVERSIDE_TEAM_ID, 'Riverside Rovers', 'Rovers', 'RIV', '#1f4fd8', '#ffd400', RIVERSIDE_PLAYERS);

  const gameId = PALM_CITY_VS_RIVERSIDE_GAME_ID;
  await gameRepo.create({
    id: gameId,
    title: 'FC Palm City vs Riverside Rovers',
    slug: PALM_CITY_VS_RIVERSIDE_GAME_SLUG,
    home_team_id: home.teamId,
    away_team_id: away.teamId,
    competition: 'Premier Invitational',
    venue_name: 'Palm City Arena',
    venue_location: 'Palm City',
    scheduled_at: '2026-05-30T18:30:00.000Z',
    status: 'in_progress',
    cover_image_url: null,
    video_url: DEMO_VIDEO_URL,
    duration_sec: DEMO_VIDEO_DURATION_SEC,
  });

  // Events mirror the design data: 27:43, 32:15, 35:50 (seconds), plus one away event.
  const kdbEventId = EVENT_KDB_PASS_ID;
  await eventRepo.create({
    id: kdbEventId,
    game_id: gameId,
    video_timestamp_sec: 1663,
    half: 'first',
    team_id: home.teamId,
    player_id: home.playerIds[17],
    action: 'pass',
    outcome: 'complete',
    intensity: 'medium',
    zone: 'C5',
    mapped_by_user_id: creator.id,
    mapped_by_name: creator.name,
  });

  const haalandEventId = EVENT_HAALAND_SHOT_ID;
  await eventRepo.create({
    id: haalandEventId,
    game_id: gameId,
    video_timestamp_sec: 1935,
    half: 'first',
    team_id: home.teamId,
    player_id: home.playerIds[9],
    action: 'shot',
    outcome: 'on_target',
    intensity: 'high',
    zone: 'D7',
    mapped_by_user_id: creator.id,
    mapped_by_name: creator.name,
  });

  const fodenEventId = EVENT_FODEN_DRIBBLE_ID;
  await eventRepo.create({
    id: fodenEventId,
    game_id: gameId,
    video_timestamp_sec: 2150,
    half: 'first',
    team_id: home.teamId,
    player_id: home.playerIds[47],
    action: 'dribble',
    outcome: 'complete',
    intensity: 'high',
    zone: 'D6',
    mapped_by_user_id: creator.id,
    mapped_by_name: creator.name,
  });

  await eventRepo.create({
    id: EVENT_SALAH_SHOT_ID,
    game_id: gameId,
    video_timestamp_sec: 2470,
    half: 'first',
    team_id: away.teamId,
    player_id: away.playerIds[11],
    action: 'shot',
    outcome: 'off_target',
    intensity: 'high',
    zone: 'B6',
    mapped_by_user_id: creator.id,
    mapped_by_name: creator.name,
  });

  // Clips: start/end spans on the YouTube timeline, cut from the events above.
  await clipRepo.create({
    id: CLIP_HAALAND_CHANCE_ID,
    game_id: gameId,
    start_sec: 1925,
    end_sec: 1965,
    title: 'Haaland chance',
    comment: 'On target, big save by the keeper.',
    event_id: haalandEventId,
    clipped_by_user_id: creator.id,
    clipped_by_name: creator.name,
  });

  await clipRepo.create({
    id: CLIP_FODEN_RUN_ID,
    game_id: gameId,
    start_sec: 2140,
    end_sec: 2175,
    title: 'Foden run',
    comment: null,
    event_id: fodenEventId,
    clipped_by_user_id: creator.id,
    clipped_by_name: creator.name,
  });

  await seedExtraDemoGames();
}

interface ExtraTeamSeed {
  id: string;
  name: string;
  shortName: string;
  code: string;
  primaryColor: string;
  accentColor: string;
}

interface ExtraGameSeed {
  id: string;
  slug: string;
  title: string;
  competition: string;
  home: ExtraTeamSeed;
  away: ExtraTeamSeed;
  venueName: string;
  venueLocation: string;
  scheduledAt: string;
  status: 'in_queue' | 'in_progress' | 'done';
  coverImageUrl: string;
}

const COVER_IMG_PARAMS = '?w=1200&q=80&auto=format&fit=crop';

// Extra demo games so the Game Mapper list looks populated. Each has its own two
// teams (fixed ids, no lineups, events/clips are only seeded for the main fixture
// above), a real public cover photo, and a status spread across the three states.
// All reuse the proven-embeddable demo video. Same cold-start rationale: ids are
// hardcoded so a game/team id from one serverless instance resolves on another.
const EXTRA_GAMES: ExtraGameSeed[] = [
  {
    id: 'a4b96b36-640b-4f0d-aa49-68ad0e526a2e',
    slug: 'coastal-united-vs-harbor-athletic',
    title: 'Coastal United VS Harbor Athletic - FA Community Shield',
    competition: 'FA Community Shield',
    home: { id: COASTAL_UNITED_TEAM_ID, name: 'Coastal United', shortName: 'Coastal', code: 'COA', primaryColor: '#0d6efd', accentColor: '#ffffff' },
    away: { id: HARBOR_ATHLETIC_TEAM_ID, name: 'Harbor Athletic', shortName: 'Harbor', code: 'HAR', primaryColor: '#d62828', accentColor: '#1d1d1d' },
    venueName: 'Coastal Stadium',
    venueLocation: 'Bayport',
    scheduledAt: '2026-05-24T16:00:00.000Z',
    status: 'done',
    coverImageUrl: `https://images.unsplash.com/photo-1522778119026-d647f0596c20${COVER_IMG_PARAMS}`,
  },
  {
    id: 'a07899ff-2447-4456-b8a8-930874607c71',
    slug: 'northgate-city-vs-eastfield-town',
    title: 'Northgate City VS Eastfield Town - League Cup',
    competition: 'League Cup',
    home: { id: '22e13989-b7f1-466a-b848-34cc4bdad74b', name: 'Northgate City', shortName: 'Northgate', code: 'NOR', primaryColor: '#6f42c1', accentColor: '#f8f9fa' },
    away: { id: '7c5f0ae8-3c0b-4a82-9246-938b1cfbfab3', name: 'Eastfield Town', shortName: 'Eastfield', code: 'EAS', primaryColor: '#198754', accentColor: '#ffd400' },
    venueName: 'Northgate Park',
    venueLocation: 'Northgate',
    scheduledAt: '2026-05-28T19:45:00.000Z',
    status: 'done',
    coverImageUrl: `https://images.unsplash.com/photo-1574629810360-7efbbe195018${COVER_IMG_PARAMS}`,
  },
  {
    id: 'a1047bab-eb89-41cf-bde2-be087dea1e11',
    slug: 'summit-rangers-vs-valley-fc',
    title: 'Summit Rangers VS Valley FC - Premier Invitational',
    competition: 'Premier Invitational',
    home: { id: SUMMIT_RANGERS_TEAM_ID, name: 'Summit Rangers', shortName: 'Summit', code: 'SUM', primaryColor: '#fd7e14', accentColor: '#212529' },
    away: { id: VALLEY_FC_TEAM_ID, name: 'Valley FC', shortName: 'Valley', code: 'VAL', primaryColor: '#0dcaf0', accentColor: '#003049' },
    venueName: 'Summit Arena',
    venueLocation: 'Highview',
    scheduledAt: '2026-06-04T18:00:00.000Z',
    status: 'in_progress',
    coverImageUrl: `https://images.unsplash.com/photo-1551958219-acbc608c6377${COVER_IMG_PARAMS}`,
  },
  {
    id: '5750f39f-f46b-4b7c-9aad-df37a0c1ed32',
    slug: 'ironside-united-vs-meadowbrook-fc',
    title: 'Ironside United VS Meadowbrook FC - Champions Series',
    competition: 'Champions Series',
    home: { id: IRONSIDE_UNITED_TEAM_ID, name: 'Ironside United', shortName: 'Ironside', code: 'IRO', primaryColor: '#495057', accentColor: '#ff6b00' },
    away: { id: MEADOWBROOK_FC_TEAM_ID, name: 'Meadowbrook FC', shortName: 'Meadowbrook', code: 'MEA', primaryColor: '#2a9d8f', accentColor: '#ffffff' },
    venueName: 'Ironside Ground',
    venueLocation: 'Forgeton',
    scheduledAt: '2026-06-08T20:00:00.000Z',
    status: 'in_queue',
    coverImageUrl: `https://images.unsplash.com/photo-1431324155629-1a6deb1dec8d${COVER_IMG_PARAMS}`,
  },
  {
    id: '85d40466-57ac-4b57-9d8d-65bd1b009003',
    slug: 'lakeside-athletic-vs-foxhill-wanderers',
    title: 'Lakeside Athletic VS Foxhill Wanderers - Continental Cup',
    competition: 'Continental Cup',
    home: { id: 'ef85a9ec-2403-4936-8d72-5a7a0428e979', name: 'Lakeside Athletic', shortName: 'Lakeside', code: 'LAK', primaryColor: '#e63946', accentColor: '#f1faee' },
    away: { id: '5bed196b-b0d9-476f-a3b9-c65ad2e07f25', name: 'Foxhill Wanderers', shortName: 'Foxhill', code: 'FOX', primaryColor: '#ffb703', accentColor: '#023047' },
    venueName: 'Lakeside Park',
    venueLocation: 'Lakeside',
    scheduledAt: '2026-06-12T17:30:00.000Z',
    status: 'in_queue',
    coverImageUrl: `https://images.unsplash.com/photo-1459865264687-595d652de67e${COVER_IMG_PARAMS}`,
  },
];

// A standard 4-3-3 starting XI reused for the extra demo teams, so every game in
// the list has a usable lineup. Names repeat across teams (fine for demo data);
// ids are derived deterministically from the team id below, so they stay stable
// across reseeds.
const STANDARD_XI: Omit<PlayerSeed, 'id'>[] = [
  { squadNumber: 1, displayName: 'Lucas Meyer', position: 'Goalkeeper' },
  { squadNumber: 2, displayName: 'Tom Becker', position: 'Right Back' },
  { squadNumber: 4, displayName: 'Oscar Lindqvist', position: 'Centre Back' },
  { squadNumber: 5, displayName: 'Noah Fischer', position: 'Centre Back' },
  { squadNumber: 3, displayName: 'Leo Andersson', position: 'Left Back' },
  { squadNumber: 6, displayName: 'Hugo Moreau', position: 'Defensive Midfield' },
  { squadNumber: 8, displayName: 'Felix Bauer', position: 'Central Midfield' },
  { squadNumber: 10, displayName: 'Marco Russo', position: 'Attacking Midfield' },
  { squadNumber: 7, displayName: 'Diego Torres', position: 'Right Wing' },
  { squadNumber: 9, displayName: 'Viktor Novak', position: 'Striker' },
  { squadNumber: 11, displayName: 'Aaron Walsh', position: 'Left Wing' },
];

// Deterministic, UUID-shaped player id derived from the team id and squad number,
// so reseeding produces the same ids without hardcoding one per player. Exported
// so the tournament demo seed can reference a filler club's players by squad
// number.
export function deterministicPlayerId(teamId: string, squadNumber: number): string {
  const bytes = crypto.createHash('sha1').update(`${teamId}:${squadNumber}`).digest();
  bytes[6] = (bytes[6] & 0x0f) | 0x50; // version 5
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // variant
  const hex = bytes.subarray(0, 16).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

function standardSquad(teamId: string): PlayerSeed[] {
  return STANDARD_XI.map((p) => ({ ...p, id: deterministicPlayerId(teamId, p.squadNumber) }));
}

// Seeds the filler games. Each carries its own home/away team with a full starting
// XI so the lineups endpoint returns real players for every game in the list.
async function seedExtraDemoGames(): Promise<void> {
  for (const g of EXTRA_GAMES) {
    await seedTeam(g.home.id, g.home.name, g.home.shortName, g.home.code, g.home.primaryColor, g.home.accentColor, standardSquad(g.home.id));
    await seedTeam(g.away.id, g.away.name, g.away.shortName, g.away.code, g.away.primaryColor, g.away.accentColor, standardSquad(g.away.id));

    await gameRepo.create({
      id: g.id,
      title: g.title,
      slug: g.slug,
      home_team_id: g.home.id,
      away_team_id: g.away.id,
      competition: g.competition,
      venue_name: g.venueName,
      venue_location: g.venueLocation,
      scheduled_at: g.scheduledAt,
      status: g.status,
      cover_image_url: g.coverImageUrl,
      video_url: DEMO_VIDEO_URL,
      duration_sec: DEMO_VIDEO_DURATION_SEC,
    });
  }
}
