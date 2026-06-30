export interface CareerHistoryResponse {
  id: string;
  role: string;
  clubName: string;
  clubCrestUrl: string | null;
  startDate: string;
  endDate: string | null;
  isCurrent: boolean;
}

export interface AthleteProfileResponse {
  id: string;
  userId: string;
  displayName: string;
  email: string;
  photoUrl: string | null;
  birthDate: string;
  age: number | null;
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
  careerHistory: CareerHistoryResponse[];
  // v1: participations are not built yet. Always an empty array (TODO: wire up
  // once a participations source exists).
  participations: unknown[];
  createdAt: string;
  updatedAt: string;
}

export interface UpdateAthleteInput {
  photoUrl?: string | null;
  birthDate?: string;
  nationality?: string | null;
  position?: string;
  heightCm?: number | null;
  weightKg?: number | null;
  gameIq?: string | null;
  health?: string | null;
  experienceYears?: number | null;
  caps?: number | null;
  isProfessional?: boolean;
  isVerified?: boolean;
  awards?: string[];
}
