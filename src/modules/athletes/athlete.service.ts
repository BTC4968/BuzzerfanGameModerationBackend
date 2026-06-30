import { AthleteProfile, CareerHistory } from '../../common/types';
import { NotFoundError } from '../../common/errors';
import { toIsoUtc } from '../../common/datetime';
import {
  optionalBoolean,
  optionalNonNegativeInt,
  optionalString,
  optionalStringArray,
  requireDateString,
  requireString,
} from '../../common/validation';
import { findUserById } from '../auth/auth.model';
import * as athleteRepo from './athlete.repository';
import {
  AthleteProfileResponse,
  CareerHistoryResponse,
  UpdateAthleteInput,
} from './athlete.model';

// Whole years between birthDate and today (UTC). Shared with the squad module,
// which denormalizes the same value.
export function computeAge(birthDate: string | null): number | null {
  if (!birthDate) {
    return null;
  }
  const dob = new Date(birthDate);
  if (Number.isNaN(dob.getTime())) {
    return null;
  }
  const now = new Date();
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const monthDelta = now.getUTCMonth() - dob.getUTCMonth();
  if (monthDelta < 0 || (monthDelta === 0 && now.getUTCDate() < dob.getUTCDate())) {
    age -= 1;
  }
  return age;
}

function parseAwards(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((v) => typeof v === 'string') : [];
  } catch {
    return [];
  }
}

function toCareerResponse(entry: CareerHistory): CareerHistoryResponse {
  return {
    id: entry.id,
    role: entry.role,
    clubName: entry.club_name,
    clubCrestUrl: entry.club_crest_url,
    startDate: entry.start_date,
    endDate: entry.end_date,
    isCurrent: entry.end_date === null,
  };
}

async function toResponse(profile: AthleteProfile): Promise<AthleteProfileResponse> {
  const user = await findUserById(profile.user_id);
  const career = (await athleteRepo.findCareerHistory(profile.id)).map(toCareerResponse);

  return {
    id: profile.id,
    userId: profile.user_id,
    displayName: user?.name ?? '',
    email: user?.email ?? '',
    photoUrl: profile.photo_url,
    birthDate: profile.birth_date,
    age: computeAge(profile.birth_date),
    nationality: profile.nationality,
    position: profile.position,
    heightCm: profile.height_cm,
    weightKg: profile.weight_kg,
    gameIq: profile.game_iq,
    health: profile.health,
    experienceYears: profile.experience_years,
    caps: profile.caps,
    isProfessional: profile.is_professional === 1,
    isVerified: profile.is_verified === 1,
    awards: parseAwards(profile.awards),
    careerHistory: career,
    participations: [],
    createdAt: toIsoUtc(profile.created_at) as string,
    updatedAt: toIsoUtc(profile.updated_at) as string,
  };
}

// GET /api/athletes/:userId - keyed by the user id (1:1 user <-> profile).
export async function getAthlete(userId: string): Promise<AthleteProfileResponse> {
  const profile = await athleteRepo.findByUserId(userId);
  if (!profile) {
    throw new NotFoundError('Athlete profile');
  }
  return toResponse(profile);
}

export async function updateAthlete(userId: string, input: UpdateAthleteInput): Promise<AthleteProfileResponse> {
  const existing = await athleteRepo.findByUserId(userId);
  if (!existing) {
    throw new NotFoundError('Athlete profile');
  }

  const fields: Partial<AthleteProfile> = {};

  if (input.photoUrl !== undefined) fields.photo_url = optionalString(input.photoUrl, 'photoUrl');
  if (input.birthDate !== undefined) fields.birth_date = requireDateString(input.birthDate, 'birthDate');
  if (input.nationality !== undefined) fields.nationality = optionalString(input.nationality, 'nationality');
  if (input.position !== undefined) fields.position = requireString(input.position, 'position');
  if (input.heightCm !== undefined) fields.height_cm = optionalNonNegativeInt(input.heightCm, 'heightCm');
  if (input.weightKg !== undefined) fields.weight_kg = optionalNonNegativeInt(input.weightKg, 'weightKg');
  if (input.gameIq !== undefined) fields.game_iq = optionalString(input.gameIq, 'gameIq');
  if (input.health !== undefined) fields.health = optionalString(input.health, 'health');
  if (input.experienceYears !== undefined) {
    fields.experience_years = optionalNonNegativeInt(input.experienceYears, 'experienceYears');
  }
  if (input.caps !== undefined) fields.caps = optionalNonNegativeInt(input.caps, 'caps');
  if (input.isProfessional !== undefined) {
    fields.is_professional = optionalBoolean(input.isProfessional, 'isProfessional') ? 1 : 0;
  }
  if (input.isVerified !== undefined) {
    fields.is_verified = optionalBoolean(input.isVerified, 'isVerified') ? 1 : 0;
  }
  if (input.awards !== undefined) {
    const awards = optionalStringArray(input.awards, 'awards') ?? [];
    fields.awards = JSON.stringify(awards);
  }

  return toResponse(await athleteRepo.update(existing.id, fields));
}
