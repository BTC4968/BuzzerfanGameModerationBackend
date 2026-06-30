export interface SquadMemberResponse {
  id: string;
  organisationId: string;
  userId: string;
  position: string;
  agreementEnd: string | null;
  // Denormalized from the linked user + athlete profile for the squad list.
  displayName: string;
  photoUrl: string | null;
  age: number | null;
  createdAt: string;
  updatedAt: string;
}

export interface CreateSquadMemberInput {
  userId: string;
  position: string;
  agreementEnd?: string | null;
}

export interface UpdateSquadMemberInput {
  position?: string;
  agreementEnd?: string | null;
}

export interface ListSquadQuery {
  sort?: string;
}
