import crypto from 'crypto';
import {
  COASTAL_UNITED_TEAM_ID,
  HARBOR_ATHLETIC_TEAM_ID,
  SUMMIT_RANGERS_TEAM_ID,
  VALLEY_FC_TEAM_ID,
  IRONSIDE_UNITED_TEAM_ID,
  MEADOWBROOK_FC_TEAM_ID,
  deterministicPlayerId,
} from '../games/games.seed';
import * as tournamentRepo from './tournament.repository';
import { CardColour, MatchEventType } from '../../common/types';

interface SeedCreator {
  id: string;
  name: string;
}

// Frozen ids for the demo tournament. Like the rest of the seed data these are
// hardcoded so a tournament/group id returned by one serverless instance resolves
// on another. The per-team, per-match and per-event ids are derived
// deterministically from these, so reseeding always produces the same rows.
export const DEMO_TOURNAMENT_ID = 'd2a1c4e6-3b7f-4a90-9c12-8f5e0a1b2c3d';
export const DEMO_TOURNAMENT_SLUG = 'summer-invitational';
const GROUP_A_ID = 'a7e3f1b2-5c4d-4e8a-9b01-2c3d4e5f6a7b';
const GROUP_B_ID = 'b8f4a2c3-6d5e-4f9b-8a12-3d4e5f6a7b8c';

// Deterministic, UUID-shaped id derived from a stable key, so the demo's teams,
// matches and events keep the same ids across reseeds without hardcoding each.
function seedId(key: string): string {
  const bytes = crypto.createHash('sha1').update(key).digest();
  bytes[6] = (bytes[6] & 0x0f) | 0x50; // version 5
  bytes[8] = (bytes[8] & 0x3f) | 0x80; // variant
  const hex = bytes.subarray(0, 16).toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20, 32)}`;
}

interface PlannedEvent {
  type: MatchEventType;
  teamId: string;
  squad: number;
  assistSquad?: number;
  minute: number;
  cardColour?: CardColour;
}

interface PlannedMatch {
  key: string;
  groupId: string;
  homeTeamId: string;
  awayTeamId: string;
  homeScore?: number;
  awayScore?: number;
  events?: PlannedEvent[];
}

const GROUP_A_TEAMS = [COASTAL_UNITED_TEAM_ID, HARBOR_ATHLETIC_TEAM_ID, SUMMIT_RANGERS_TEAM_ID];
const GROUP_B_TEAMS = [VALLEY_FC_TEAM_ID, IRONSIDE_UNITED_TEAM_ID, MEADOWBROOK_FC_TEAM_ID];

// A part-played group stage: a few results with goal, card and save events so the
// standings and leaders are non-empty for the demo, with matches left scheduled
// so recording a result is also demoable.
const MATCHES: PlannedMatch[] = [
  {
    key: 'coastal-harbor',
    groupId: GROUP_A_ID,
    homeTeamId: COASTAL_UNITED_TEAM_ID,
    awayTeamId: HARBOR_ATHLETIC_TEAM_ID,
    homeScore: 2,
    awayScore: 1,
    events: [
      { type: 'goal', teamId: COASTAL_UNITED_TEAM_ID, squad: 9, assistSquad: 10, minute: 12 },
      { type: 'goal', teamId: COASTAL_UNITED_TEAM_ID, squad: 7, assistSquad: 9, minute: 54 },
      { type: 'goal', teamId: HARBOR_ATHLETIC_TEAM_ID, squad: 9, minute: 78 },
      { type: 'card', teamId: HARBOR_ATHLETIC_TEAM_ID, squad: 6, minute: 63, cardColour: 'yellow' },
      { type: 'save', teamId: COASTAL_UNITED_TEAM_ID, squad: 1, minute: 70 },
    ],
  },
  {
    key: 'coastal-summit',
    groupId: GROUP_A_ID,
    homeTeamId: COASTAL_UNITED_TEAM_ID,
    awayTeamId: SUMMIT_RANGERS_TEAM_ID,
    homeScore: 3,
    awayScore: 0,
    events: [
      { type: 'goal', teamId: COASTAL_UNITED_TEAM_ID, squad: 9, minute: 22 },
      { type: 'goal', teamId: COASTAL_UNITED_TEAM_ID, squad: 11, assistSquad: 10, minute: 41 },
      { type: 'goal', teamId: COASTAL_UNITED_TEAM_ID, squad: 9, minute: 66 },
      { type: 'save', teamId: SUMMIT_RANGERS_TEAM_ID, squad: 1, minute: 80 },
    ],
  },
  // Left scheduled so the record-result flow can be demonstrated.
  {
    key: 'harbor-summit',
    groupId: GROUP_A_ID,
    homeTeamId: HARBOR_ATHLETIC_TEAM_ID,
    awayTeamId: SUMMIT_RANGERS_TEAM_ID,
  },
  {
    key: 'valley-ironside',
    groupId: GROUP_B_ID,
    homeTeamId: VALLEY_FC_TEAM_ID,
    awayTeamId: IRONSIDE_UNITED_TEAM_ID,
    homeScore: 1,
    awayScore: 0,
    events: [
      { type: 'goal', teamId: VALLEY_FC_TEAM_ID, squad: 9, assistSquad: 10, minute: 33 },
      { type: 'card', teamId: IRONSIDE_UNITED_TEAM_ID, squad: 6, minute: 88, cardColour: 'red' },
      { type: 'save', teamId: VALLEY_FC_TEAM_ID, squad: 1, minute: 60 },
    ],
  },
  { key: 'valley-meadowbrook', groupId: GROUP_B_ID, homeTeamId: VALLEY_FC_TEAM_ID, awayTeamId: MEADOWBROOK_FC_TEAM_ID },
  { key: 'ironside-meadowbrook', groupId: GROUP_B_ID, homeTeamId: IRONSIDE_UNITED_TEAM_ID, awayTeamId: MEADOWBROOK_FC_TEAM_ID },
];

// Seeds a demo group_knockout tournament that is part-way through its group
// stage. Must run after the football mapper seed, which creates the clubs and
// their players this references. Idempotent guard lives in the callers (auto-seed
// only runs on an empty DB; the manual seed wipes first).
export async function seedTournamentDemo(creator: SeedCreator): Promise<void> {
  await tournamentRepo.create({
    id: DEMO_TOURNAMENT_ID,
    name: 'Summer Invitational',
    slug: DEMO_TOURNAMENT_SLUG,
    format: 'group_knockout',
    status: 'group_stage',
    num_groups: 2,
    advance_per_group: 2,
    created_by: creator.id,
  });

  await tournamentRepo.createGroup({ id: GROUP_A_ID, tournament_id: DEMO_TOURNAMENT_ID, name: 'Group A', ordinal: 1 });
  await tournamentRepo.createGroup({ id: GROUP_B_ID, tournament_id: DEMO_TOURNAMENT_ID, name: 'Group B', ordinal: 2 });

  for (const teamId of GROUP_A_TEAMS) {
    await tournamentRepo.addTeam({
      id: seedId(`${DEMO_TOURNAMENT_ID}:team:${teamId}`),
      tournament_id: DEMO_TOURNAMENT_ID,
      team_id: teamId,
      group_id: GROUP_A_ID,
      seed: null,
    });
  }
  for (const teamId of GROUP_B_TEAMS) {
    await tournamentRepo.addTeam({
      id: seedId(`${DEMO_TOURNAMENT_ID}:team:${teamId}`),
      tournament_id: DEMO_TOURNAMENT_ID,
      team_id: teamId,
      group_id: GROUP_B_ID,
      seed: null,
    });
  }

  for (const match of MATCHES) {
    const matchId = seedId(`${DEMO_TOURNAMENT_ID}:match:${match.key}`);
    const played = match.homeScore !== undefined && match.awayScore !== undefined;
    let winner: string | null = null;
    if (played) {
      if ((match.homeScore as number) > (match.awayScore as number)) {
        winner = match.homeTeamId;
      } else if ((match.awayScore as number) > (match.homeScore as number)) {
        winner = match.awayTeamId;
      }
    }

    await tournamentRepo.createMatch({
      id: matchId,
      tournament_id: DEMO_TOURNAMENT_ID,
      stage: 'group',
      group_id: match.groupId,
      round: 0,
      bracket_slot: null,
      home_team_id: match.homeTeamId,
      away_team_id: match.awayTeamId,
      home_score: played ? (match.homeScore as number) : null,
      away_score: played ? (match.awayScore as number) : null,
      winner_team_id: winner,
      next_match_id: null,
      status: played ? 'played' : 'scheduled',
      scheduled_at: null,
    });

    let eventIndex = 0;
    for (const event of match.events ?? []) {
      await tournamentRepo.createEvent({
        id: seedId(`${matchId}:event:${eventIndex}`),
        match_id: matchId,
        type: event.type,
        team_id: event.teamId,
        player_id: deterministicPlayerId(event.teamId, event.squad),
        assist_player_id: event.assistSquad !== undefined
          ? deterministicPlayerId(event.teamId, event.assistSquad)
          : null,
        minute: event.minute,
        card_colour: event.cardColour ?? null,
        created_by: creator.id,
      });
      eventIndex += 1;
    }
  }
}
