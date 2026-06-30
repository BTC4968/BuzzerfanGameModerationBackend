import bcrypt from 'bcryptjs';
import { createUser } from '../auth/auth.model';
import * as orgRepo from './organisation.repository';
import * as athleteRepo from '../athletes/athlete.repository';
import * as squadRepo from '../squad/squad.repository';
import * as staffRepo from '../staff/staff.repository';
import * as gameRepo from '../games/game.repository';
import { PALM_CITY_VS_RIVERSIDE_GAME_SLUG } from '../games/games.seed';

// Fixed seed id. Each serverless instance seeds its own ephemeral /tmp SQLite,
// so the organisation (and every row hung off it) must use hardcoded ids to stay
// identical across instances. Real v4-format UUID, just frozen.
const FC_PALM_CITY_ORG_ID = '5afac178-a1e3-4d3b-aad2-3bc979a6b9ff';

interface CareerSeed {
  id: string;
  role: string;
  clubName: string;
  clubCrestUrl: string | null;
  startDate: string;
  endDate: string | null;
}

interface AthleteSeed {
  userId: string;
  profileId: string;
  squadMemberId: string;
  name: string;
  email: string;
  squadPosition: string;
  agreementEnd: string | null;
  photoUrl: string | null;
  birthDate: string;
  nationality: string | null;
  position: string;
  heightCm: number | null;
  weightKg: number | null;
  gameIq: string | null;
  health: string | null;
  experienceYears: number | null;
  caps: number | null;
  isProfessional: boolean;
  isVerified: boolean;
  awards: string[];
  careerHistory: CareerSeed[];
}

// Squad athletes. These are Users with 1:1 AthleteProfiles, deliberately
// separate from the Game Mapper players table. Elijah Stone is the rich example.
const SQUAD: AthleteSeed[] = [
  {
    userId: '1c5507e9-b175-4bf9-a237-332373350404',
    profileId: 'eb9346de-7bcd-4dd6-8974-0db4a0837219',
    squadMemberId: '08f3f0a6-1a15-48ca-902c-c3f44110367e',
    name: 'Elijah Stone',
    email: 'elijah.stone@palmcity.dev',
    squadPosition: 'Striker',
    agreementEnd: '2027-06-30',
    photoUrl: null,
    birthDate: '1995-09-30',
    nationality: 'Mauritius',
    position: 'Striker',
    heightCm: 195,
    weightKg: 95,
    gameIq: 'Proficient',
    health: 'Fit',
    experienceYears: 6,
    caps: 137,
    isProfessional: true,
    isVerified: true,
    awards: ['Golden Boot 2024', 'Player of the Season 2023'],
    careerHistory: [
      { id: 'f95b089c-fc20-4b8a-8e38-9377ec5813b4', role: 'Striker', clubName: 'FC Palm City', clubCrestUrl: null, startDate: '2022-07-01', endDate: null },
      { id: 'db6b9186-08d1-446f-9c9c-fa044ce90845', role: 'Striker', clubName: 'Coastal United', clubCrestUrl: null, startDate: '2019-08-01', endDate: '2022-06-30' },
      { id: 'f8d28f82-c8d2-454b-9615-5224715c439c', role: 'Forward', clubName: 'Harbour Town Youth', clubCrestUrl: null, startDate: '2016-09-01', endDate: '2019-07-31' },
    ],
  },
  {
    userId: 'b579302a-2579-4056-8f85-d3dbc712833f',
    profileId: 'affd42cc-35f0-4e0f-9e6f-b94fa52f042e',
    squadMemberId: '667a8b39-3a57-41de-b061-16e2e64edf28',
    name: 'Marco Vitale',
    email: 'marco.vitale@palmcity.dev',
    squadPosition: 'Goalkeeper',
    agreementEnd: '2026-06-30',
    photoUrl: null,
    birthDate: '1992-03-12',
    nationality: 'Italy',
    position: 'Goalkeeper',
    heightCm: 191,
    weightKg: 86,
    gameIq: 'Advanced',
    health: 'Fit',
    experienceYears: 9,
    caps: 210,
    isProfessional: true,
    isVerified: true,
    awards: ['Golden Glove 2022'],
    careerHistory: [
      { id: '389d1289-c787-4f5f-b86b-d7988ddc5356', role: 'Goalkeeper', clubName: 'FC Palm City', clubCrestUrl: null, startDate: '2021-07-01', endDate: null },
    ],
  },
  {
    userId: '93a17401-b2b2-42fe-b297-0f4856f560b7',
    profileId: '9393c7e6-cf16-452c-ba4e-1ec11fa58861',
    squadMemberId: 'c591eeb5-ebbd-4c93-af11-7a1f79c85e33',
    name: 'Diego Ramos',
    email: 'diego.ramos@palmcity.dev',
    squadPosition: 'Right Back',
    agreementEnd: '2026-06-30',
    photoUrl: null,
    birthDate: '1998-11-05',
    nationality: 'Spain',
    position: 'Right Back',
    heightCm: 178,
    weightKg: 73,
    gameIq: 'Proficient',
    health: 'Fit',
    experienceYears: 4,
    caps: 88,
    isProfessional: true,
    isVerified: true,
    awards: [],
    careerHistory: [],
  },
  {
    userId: '05b4b1f5-aa88-46ca-8b85-ec0f717214be',
    profileId: '68e766aa-e72c-41e0-a08c-eb1b5e6a5292',
    squadMemberId: '6ce18975-a286-49d9-bf64-70c8d473969c',
    name: 'Noah Berg',
    email: 'noah.berg@palmcity.dev',
    squadPosition: 'Centre Back',
    agreementEnd: '2028-06-30',
    photoUrl: null,
    birthDate: '1996-01-22',
    nationality: 'Norway',
    position: 'Centre Back',
    heightCm: 189,
    weightKg: 84,
    gameIq: 'Advanced',
    health: 'Fit',
    experienceYears: 7,
    caps: 152,
    isProfessional: true,
    isVerified: true,
    awards: [],
    careerHistory: [
      { id: '13c95ebc-dd66-467e-938e-dc900a10b6e5', role: 'Centre Back', clubName: 'FC Palm City', clubCrestUrl: null, startDate: '2020-07-01', endDate: null },
    ],
  },
  {
    userId: '893b41bc-11b6-45dd-a935-d1f123a6a6cd',
    profileId: '103dbca9-2163-4ffe-8025-7ee3a8414d9a',
    squadMemberId: '85c6eecf-b79a-4e84-a98f-896fdfdbca4b',
    name: 'Samir Haddad',
    email: 'samir.haddad@palmcity.dev',
    squadPosition: 'Centre Back',
    agreementEnd: '2026-06-30',
    photoUrl: null,
    birthDate: '1999-07-18',
    nationality: 'Morocco',
    position: 'Centre Back',
    heightCm: 186,
    weightKg: 80,
    gameIq: 'Developing',
    health: 'Fit',
    experienceYears: 3,
    caps: 54,
    isProfessional: true,
    isVerified: false,
    awards: [],
    careerHistory: [],
  },
  {
    userId: 'fd6f4f2f-9664-462d-85b6-60826a66fcdc',
    profileId: '08603216-160b-40af-b7ab-698568ef6666',
    squadMemberId: 'a515c813-dc9c-473c-9ade-7c08a675bdf5',
    name: 'Luca Moretti',
    email: 'luca.moretti@palmcity.dev',
    squadPosition: 'Left Back',
    agreementEnd: '2027-06-30',
    photoUrl: null,
    birthDate: '1997-04-09',
    nationality: 'Italy',
    position: 'Left Back',
    heightCm: 180,
    weightKg: 75,
    gameIq: 'Proficient',
    health: 'Fit',
    experienceYears: 5,
    caps: 101,
    isProfessional: true,
    isVerified: true,
    awards: [],
    careerHistory: [],
  },
  {
    userId: '2182c91d-d701-45b4-9ef3-cd0aba26814e',
    profileId: '89059606-e255-4c9f-9f52-77d878f370f8',
    squadMemberId: 'e9980a36-d51c-4d23-a7d8-4494f6dc5f05',
    name: 'Kojo Mensah',
    email: 'kojo.mensah@palmcity.dev',
    squadPosition: 'Defensive Midfield',
    agreementEnd: '2027-06-30',
    photoUrl: null,
    birthDate: '1994-12-02',
    nationality: 'Ghana',
    position: 'Defensive Midfield',
    heightCm: 183,
    weightKg: 78,
    gameIq: 'Advanced',
    health: 'Fit',
    experienceYears: 8,
    caps: 176,
    isProfessional: true,
    isVerified: true,
    awards: ['Midfielder of the Year 2021'],
    careerHistory: [
      { id: '1b4774f1-73e9-4201-b831-2c1068779e2f', role: 'Defensive Midfield', clubName: 'FC Palm City', clubCrestUrl: null, startDate: '2019-07-01', endDate: null },
    ],
  },
  {
    userId: 'c5880794-c3b8-4742-9f28-ebda38667b4f',
    profileId: 'fb93be0d-b245-47bd-bbe1-ea0cffa743ca',
    squadMemberId: '13b0bb6a-7d9f-4f5f-b8b5-bbc6327dca1c',
    name: 'Toby Hart',
    email: 'toby.hart@palmcity.dev',
    squadPosition: 'Central Midfield',
    agreementEnd: '2026-06-30',
    photoUrl: null,
    birthDate: '2000-02-14',
    nationality: 'England',
    position: 'Central Midfield',
    heightCm: 176,
    weightKg: 70,
    gameIq: 'Developing',
    health: 'Fit',
    experienceYears: 2,
    caps: 33,
    isProfessional: true,
    isVerified: false,
    awards: [],
    careerHistory: [],
  },
  {
    userId: '877c99c0-1c0c-4daa-a575-c5e9a37fe0d5',
    profileId: 'abf7e50b-6b24-4b67-baae-4d13fca4de8d',
    squadMemberId: '469ba55b-d6bd-42e5-9975-b07be5b06dfd',
    name: 'Andre Costa',
    email: 'andre.costa@palmcity.dev',
    squadPosition: 'Attacking Midfield',
    agreementEnd: '2028-06-30',
    photoUrl: null,
    birthDate: '1996-08-27',
    nationality: 'Portugal',
    position: 'Attacking Midfield',
    heightCm: 179,
    weightKg: 72,
    gameIq: 'Advanced',
    health: 'Minor knock',
    experienceYears: 7,
    caps: 144,
    isProfessional: true,
    isVerified: true,
    awards: [],
    careerHistory: [],
  },
  {
    userId: '9818fcc3-f68b-4ea7-b087-28232836da51',
    profileId: 'a07c0bdf-7281-480e-9a8a-173a500ef043',
    squadMemberId: 'e11857dd-ccbc-478c-bb44-302d778bf2cd',
    name: 'Yuki Tanaka',
    email: 'yuki.tanaka@palmcity.dev',
    squadPosition: 'Right Wing',
    agreementEnd: '2027-06-30',
    photoUrl: null,
    birthDate: '1998-05-30',
    nationality: 'Japan',
    position: 'Right Wing',
    heightCm: 172,
    weightKg: 67,
    gameIq: 'Proficient',
    health: 'Fit',
    experienceYears: 5,
    caps: 97,
    isProfessional: true,
    isVerified: true,
    awards: [],
    careerHistory: [],
  },
  {
    userId: '19068c01-c731-4e68-a166-f7dfdd3402b7',
    profileId: 'c0346ccc-b6d6-498b-9a19-4bed7d7a8c53',
    squadMemberId: '7c55f6d3-c3b7-4e20-8153-cbc2faab441a',
    name: 'Pierre Dubois',
    email: 'pierre.dubois@palmcity.dev',
    squadPosition: 'Left Wing',
    agreementEnd: '2026-06-30',
    photoUrl: null,
    birthDate: '1997-10-11',
    nationality: 'France',
    position: 'Left Wing',
    heightCm: 177,
    weightKg: 71,
    gameIq: 'Proficient',
    health: 'Fit',
    experienceYears: 6,
    caps: 119,
    isProfessional: true,
    isVerified: true,
    awards: [],
    careerHistory: [],
  },
  {
    userId: 'eda1abf7-7e30-4428-bbe3-469236ad0b40',
    profileId: 'b9b3219a-d9e3-46f7-a534-b73c082733df',
    squadMemberId: '11173e73-31ec-472b-859b-f254314e8fe7',
    name: 'Mateus Silva',
    email: 'mateus.silva@palmcity.dev',
    squadPosition: 'Striker',
    agreementEnd: null,
    photoUrl: null,
    birthDate: '2001-06-03',
    nationality: 'Brazil',
    position: 'Striker',
    heightCm: 184,
    weightKg: 79,
    gameIq: 'Developing',
    health: 'Fit',
    experienceYears: 2,
    caps: 21,
    isProfessional: false,
    isVerified: false,
    awards: [],
    careerHistory: [],
  },
];

interface StaffSeed {
  id: string;
  name: string;
  roleTitle: string;
  category: 'club_president' | 'executive_management' | 'operations_administration';
  nationality: string | null;
}

const STAFF: StaffSeed[] = [
  { id: 'b1c869e1-0582-40d6-ba14-4b8250a8f890', name: 'Marcus Bellweather', roleTitle: 'Club President', category: 'club_president', nationality: 'England' },
  { id: '7126b8fc-7199-455d-a0a9-19df3cd82ecb', name: 'Sofia Marchetti', roleTitle: 'Chief Executive Officer', category: 'executive_management', nationality: 'Italy' },
  { id: 'cbdafbe9-2486-40fe-9e17-f7dab1abdaca', name: 'Daniel Okoro', roleTitle: 'Sporting Director', category: 'executive_management', nationality: 'Nigeria' },
  { id: '807885bf-86b0-4188-9d58-c16ff7185435', name: 'Aisha Rahman', roleTitle: 'Head of Operations', category: 'operations_administration', nationality: 'UAE' },
  { id: '923b75c0-beb5-48cc-af3d-d630b64fe1e0', name: 'Tom Fletcher', roleTitle: 'Team Administrator', category: 'operations_administration', nationality: 'England' },
];

// Seeds the Organisation panel: one club, its squad (Users + AthleteProfiles +
// career history), staff across the three categories, and links the existing
// seeded game(s) to the org so the arenas list is populated. Idempotency is the
// callers' responsibility (auto-seed runs only on an empty DB; manual seed wipes).
export async function seedOrganisationPanel(): Promise<void> {
  const orgId = FC_PALM_CITY_ORG_ID;
  await orgRepo.create({
    id: orgId,
    name: 'FC Palm City',
    type: 'Football Club',
    crest_url: null,
    country: 'England',
  });

  const athletePassword = await bcrypt.hash('athlete123', 10);

  for (const athlete of SQUAD) {
    const userId = athlete.userId;
    await createUser({
      id: userId,
      email: athlete.email,
      password: athletePassword,
      name: athlete.name,
      role: 'regular user',
    });

    const profileId = athlete.profileId;
    await athleteRepo.create({
      id: profileId,
      user_id: userId,
      photo_url: athlete.photoUrl,
      birth_date: athlete.birthDate,
      nationality: athlete.nationality,
      position: athlete.position,
      height_cm: athlete.heightCm,
      weight_kg: athlete.weightKg,
      game_iq: athlete.gameIq,
      health: athlete.health,
      experience_years: athlete.experienceYears,
      caps: athlete.caps,
      is_professional: athlete.isProfessional ? 1 : 0,
      is_verified: athlete.isVerified ? 1 : 0,
      awards: JSON.stringify(athlete.awards),
    });

    for (const entry of athlete.careerHistory) {
      await athleteRepo.createCareerHistory({
        id: entry.id,
        athlete_profile_id: profileId,
        role: entry.role,
        club_name: entry.clubName,
        club_crest_url: entry.clubCrestUrl,
        start_date: entry.startDate,
        end_date: entry.endDate,
      });
    }

    await squadRepo.create({
      id: athlete.squadMemberId,
      organisation_id: orgId,
      user_id: userId,
      position: athlete.squadPosition,
      agreement_end: athlete.agreementEnd,
    });
  }

  for (const member of STAFF) {
    await staffRepo.create({
      id: member.id,
      organisation_id: orgId,
      name: member.name,
      role_title: member.roleTitle,
      category: member.category,
      nationality: member.nationality,
      photo_url: null,
    });
  }

  // Link the existing seeded Game Mapper match to this org so it shows as an arena.
  const seededGame = await gameRepo.findBySlug(PALM_CITY_VS_RIVERSIDE_GAME_SLUG);
  if (seededGame) {
    await gameRepo.setOrganisation(seededGame.id, orgId);
  }
}
