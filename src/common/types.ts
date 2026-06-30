import { Request } from 'express';

export interface AuthenticatedRequest extends Request {
  user?: TokenPayload;
}

// Single source of truth for account roles. `admin` sees everything; the two
// scoped roles back the console RBAC (content_moderator -> Arena Set only,
// organisation -> Organisation portal only); `regular user` is the default for
// self-registered accounts. Unknown values are denied by the consuming guards.
export type UserRole = 'regular user' | 'admin' | 'content_moderator' | 'organisation';

export interface TokenPayload {
  id: string;
  email: string;
  role: UserRole;
}

export interface User {
  id: string;
  email: string;
  password: string;
  name: string;
  role: UserRole;
  created_at: string;
  updated_at: string;
}

export interface Configuration {
  id: string;
  type: string;
  value: string;
  note: string | null;
  available: number;
  pending_request_id: string | null;
  synced: number;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface ConfigRequest {
  id: string;
  configuration_id: string;
  requested_by: string;
  type: 'create' | 'update';
  status: 'pending' | 'approved' | 'rejected';
  new_value: string;
  new_note: string | null;
  previous_value: string | null;
  previous_note: string | null;
  rejection_reason: string | null;
  reviewed_by: string | null;
  created_at: string;
  updated_at: string;
}

export interface HistoryLog {
  id: string;
  configuration_id: string;
  action: string;
  user_id: string;
  user_name: string;
  user_email: string;
  previous_value: string | null;
  previous_note: string | null;
  new_value: string | null;
  new_note: string | null;
  metadata: string | null;
  created_at: string;
}

// --- Football Game Mapper V2 (snake_case DB rows) ---

export interface Team {
  id: string;
  name: string;
  short_name: string;
  code: string;
  crest_url: string | null;
  primary_color: string;
  accent_color: string;
  created_at: string;
  updated_at: string;
}

export interface Player {
  id: string;
  team_id: string;
  squad_number: number;
  display_name: string;
  position: string;
  created_at: string;
  updated_at: string;
}

export interface Game {
  id: string;
  title: string;
  slug: string;
  home_team_id: string;
  away_team_id: string;
  competition: string | null;
  venue_name: string | null;
  venue_location: string | null;
  scheduled_at: string;
  status: 'in_queue' | 'in_progress' | 'done';
  cover_image_url: string | null;
  video_url: string;
  duration_sec: number | null;
  // Organisation panel: nullable owning club. Optional on the type so existing
  // game create/seed call sites that predate the column keep compiling (the DB
  // column defaults to NULL).
  organisation_id?: string | null;
  created_at: string;
  updated_at: string;
}

export interface MappedEvent {
  id: string;
  game_id: string;
  video_timestamp_sec: number;
  half: 'first' | 'second' | 'extra_first' | 'extra_second';
  team_id: string;
  player_id: string;
  action: string;
  outcome: string;
  intensity: 'low' | 'medium' | 'high';
  zone: string;
  mapped_by_user_id: string;
  mapped_by_name: string;
  created_at: string;
  updated_at: string;
}

export interface Clip {
  id: string;
  game_id: string;
  start_sec: number;
  end_sec: number;
  title: string;
  comment: string | null;
  event_id: string | null;
  clipped_by_user_id: string;
  clipped_by_name: string;
  created_at: string;
  updated_at: string;
}

// --- Organisation panel v1 (snake_case DB rows) ---
// NOTE: the Game Mapper per-game Player (players table) and this AthleteProfile
// (tied 1:1 to a User) are intentionally separate concepts for v1; do not merge.

export interface Organisation {
  id: string;
  name: string;
  type: string;
  crest_url: string | null;
  country: string | null;
  created_at: string;
  updated_at: string;
}

export interface AthleteProfile {
  id: string;
  user_id: string;
  photo_url: string | null;
  birth_date: string;
  nationality: string | null;
  position: string;
  height_cm: number | null;
  weight_kg: number | null;
  game_iq: string | null;
  health: string | null;
  experience_years: number | null;
  caps: number | null;
  is_professional: number;
  is_verified: number;
  awards: string; // JSON-encoded string[]
  created_at: string;
  updated_at: string;
}

export interface CareerHistory {
  id: string;
  athlete_profile_id: string;
  role: string;
  club_name: string;
  club_crest_url: string | null;
  start_date: string;
  end_date: string | null; // null = current club
  created_at: string;
  updated_at: string;
}

export interface SquadMember {
  id: string;
  organisation_id: string;
  user_id: string;
  position: string;
  agreement_end: string | null;
  created_at: string;
  updated_at: string;
}

export interface Staff {
  id: string;
  organisation_id: string;
  name: string;
  role_title: string;
  category: 'club_president' | 'executive_management' | 'operations_administration';
  nationality: string | null;
  photo_url: string | null;
  created_at: string;
  updated_at: string;
}

// --- Football school payment tracking (snake_case DB rows) ---
// All money is stored as integer cents; format to euros only at the API boundary.

export interface PaymentSettings {
  id: string;
  monthly_fee_cents: number;
  currency: string;
  created_at: string;
  updated_at: string;
}

export interface Student {
  id: string;
  name: string;
  active: number;
  // Nullable link to a user account for a future student self-view; not wired yet.
  user_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface Payment {
  id: string;
  student_id: string;
  period: string; // 'YYYY-MM'
  amount_cents: number;
  currency: string;
  status: 'paid' | 'pending';
  paid_at: string | null;
  // Reserved for the later Stripe phase; unused for now.
  stripe_payment_intent_id: string | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

// --- Tournament feature v1 (snake_case DB rows) ---
// Clubs and players are the Sports Team/Player rows above; a tournament selects
// existing clubs into groups and matches.

export type TournamentFormat = 'group_knockout' | 'knockout';
export type TournamentStatus = 'draft' | 'group_stage' | 'knockout' | 'complete';
export type MatchStage =
  | 'group'
  | 'round_of_32'
  | 'round_of_16'
  | 'quarter_final'
  | 'semi_final'
  | 'final'
  | 'third_place';
export type MatchStatus = 'scheduled' | 'played';
export type MatchEventType = 'goal' | 'card' | 'save';
export type CardColour = 'yellow' | 'red';

export interface Tournament {
  id: string;
  name: string;
  slug: string;
  format: TournamentFormat;
  status: TournamentStatus;
  num_groups: number | null;
  advance_per_group: number | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}

export interface TournamentGroup {
  id: string;
  tournament_id: string;
  name: string;
  ordinal: number;
  created_at: string;
  updated_at: string;
}

export interface TournamentTeam {
  id: string;
  tournament_id: string;
  team_id: string;
  group_id: string | null;
  seed: number | null;
  created_at: string;
  updated_at: string;
}

export interface TournamentMatch {
  id: string;
  tournament_id: string;
  stage: MatchStage;
  group_id: string | null;
  round: number;
  bracket_slot: number | null;
  // Nullable while a knockout slot is still TBD, before the prior round resolves.
  home_team_id: string | null;
  away_team_id: string | null;
  home_score: number | null;
  away_score: number | null;
  winner_team_id: string | null;
  next_match_id: string | null;
  status: MatchStatus;
  scheduled_at: string | null;
  // Opaque client ids for the placed slot's venue (Arena Set) and referee
  // (staff). Null until the match is scheduled; cleared together with scheduled_at.
  venue_id: string | null;
  referee_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface TournamentMatchEvent {
  id: string;
  match_id: string;
  type: MatchEventType;
  team_id: string;
  player_id: string;
  assist_player_id: string | null;
  minute: number;
  card_colour: CardColour | null;
  created_by: string;
  created_at: string;
  updated_at: string;
}
