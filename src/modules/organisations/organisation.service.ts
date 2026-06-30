import { Organisation } from '../../common/types';
import { NotFoundError } from '../../common/errors';
import { toIsoUtc } from '../../common/datetime';
import * as orgRepo from './organisation.repository';
import { OrganisationResponse } from './organisation.model';

export function toResponse(org: Organisation): OrganisationResponse {
  return {
    id: org.id,
    name: org.name,
    type: org.type,
    crestUrl: org.crest_url,
    country: org.country,
    createdAt: toIsoUtc(org.created_at) as string,
    updatedAt: toIsoUtc(org.updated_at) as string,
  };
}

// The single seeded organisation backing GET /api/organisation.
export async function getOrganisation(): Promise<OrganisationResponse> {
  const org = await orgRepo.findFirst();
  if (!org) {
    throw new NotFoundError('Organisation');
  }
  return toResponse(org);
}

export async function getOrganisationRowOrThrow(id: string): Promise<Organisation> {
  const org = await orgRepo.findById(id);
  if (!org) {
    throw new NotFoundError('Organisation');
  }
  return org;
}
