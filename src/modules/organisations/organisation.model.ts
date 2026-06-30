export interface OrganisationResponse {
  id: string;
  name: string;
  type: string;
  crestUrl: string | null;
  country: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface UpdateOrganisationInput {
  name?: string;
  type?: string;
  crestUrl?: string | null;
  country?: string | null;
}
