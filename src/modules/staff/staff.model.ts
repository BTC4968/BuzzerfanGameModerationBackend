export const STAFF_CATEGORIES = [
  'club_president',
  'executive_management',
  'operations_administration',
] as const;
export type StaffCategory = (typeof STAFF_CATEGORIES)[number];

export interface StaffResponse {
  id: string;
  organisationId: string;
  name: string;
  roleTitle: string;
  category: StaffCategory;
  nationality: string | null;
  photoUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateStaffInput {
  name: string;
  roleTitle: string;
  category: string;
  nationality?: string | null;
  photoUrl?: string | null;
}

export interface UpdateStaffInput {
  name?: string;
  roleTitle?: string;
  category?: string;
  nationality?: string | null;
  photoUrl?: string | null;
}
