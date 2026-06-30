import { getDatabase } from '../../config/database';
import { AthleteProfile, CareerHistory } from '../../common/types';

export async function findById(id: string): Promise<AthleteProfile | undefined> {
  const db = getDatabase();
  return db.prepare('SELECT * FROM athlete_profiles WHERE id = ?').get<AthleteProfile>(id);
}

export async function findByUserId(userId: string): Promise<AthleteProfile | undefined> {
  const db = getDatabase();
  return db.prepare('SELECT * FROM athlete_profiles WHERE user_id = ?').get<AthleteProfile>(userId);
}

// Current club (end_date NULL) first, then most recent stints.
export async function findCareerHistory(athleteProfileId: string): Promise<CareerHistory[]> {
  const db = getDatabase();
  return db.prepare(
    `SELECT * FROM career_history WHERE athlete_profile_id = ?
     ORDER BY (end_date IS NULL) DESC, start_date DESC`,
  ).all<CareerHistory>(athleteProfileId);
}

export async function create(profile: Omit<AthleteProfile, 'created_at' | 'updated_at'>): Promise<AthleteProfile> {
  const db = getDatabase();
  await db.prepare(
    `INSERT INTO athlete_profiles (
       id, user_id, photo_url, birth_date, nationality, position, height_cm, weight_kg,
       game_iq, health, experience_years, caps, is_professional, is_verified, awards
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    profile.id, profile.user_id, profile.photo_url, profile.birth_date, profile.nationality,
    profile.position, profile.height_cm, profile.weight_kg, profile.game_iq, profile.health,
    profile.experience_years, profile.caps, profile.is_professional, profile.is_verified,
    profile.awards,
  );

  return (await findById(profile.id)) as AthleteProfile;
}

export async function update(id: string, fields: Partial<AthleteProfile>): Promise<AthleteProfile> {
  const db = getDatabase();
  const keys = Object.keys(fields);
  if (keys.length > 0) {
    const assignments = keys.map((k) => `${k} = ?`).join(', ');
    const values = keys.map((k) => (fields as Record<string, unknown>)[k]);
    await db.prepare(
      `UPDATE athlete_profiles SET ${assignments}, updated_at = datetime('now') WHERE id = ?`,
    ).run(...values, id);
  }

  return (await findById(id)) as AthleteProfile;
}

export async function createCareerHistory(
  entry: Omit<CareerHistory, 'created_at' | 'updated_at'>,
): Promise<CareerHistory> {
  const db = getDatabase();
  await db.prepare(
    `INSERT INTO career_history (id, athlete_profile_id, role, club_name, club_crest_url, start_date, end_date)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    entry.id, entry.athlete_profile_id, entry.role, entry.club_name,
    entry.club_crest_url, entry.start_date, entry.end_date,
  );

  return (await db.prepare('SELECT * FROM career_history WHERE id = ?').get<CareerHistory>(entry.id)) as CareerHistory;
}
