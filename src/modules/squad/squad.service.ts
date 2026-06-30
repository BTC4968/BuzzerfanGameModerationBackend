import crypto from 'crypto';
import { SquadMember } from '../../common/types';
import { NotFoundError, ValidationError } from '../../common/errors';
import { toIsoUtc } from '../../common/datetime';
import { optionalDateString, requireString } from '../../common/validation';
import { findUserById } from '../auth/auth.model';
import { computeAge } from '../athletes/athlete.service';
import * as orgRepo from '../organisations/organisation.repository';
import * as squadRepo from './squad.repository';
import { SquadRow } from './squad.repository';
import {
  CreateSquadMemberInput,
  ListSquadQuery,
  SquadMemberResponse,
  UpdateSquadMemberInput,
} from './squad.model';

function toResponse(row: SquadRow): SquadMemberResponse {
  return {
    id: row.id,
    organisationId: row.organisation_id,
    userId: row.user_id,
    position: row.position,
    agreementEnd: row.agreement_end,
    displayName: row.display_name,
    photoUrl: row.photo_url,
    age: computeAge(row.birth_date),
    createdAt: toIsoUtc(row.created_at) as string,
    updatedAt: toIsoUtc(row.updated_at) as string,
  };
}

async function assertOrganisationExists(organisationId: string): Promise<void> {
  if (!(await orgRepo.findById(organisationId))) {
    throw new NotFoundError('Organisation');
  }
}

export async function listSquad(organisationId: string, query: ListSquadQuery): Promise<SquadMemberResponse[]> {
  await assertOrganisationExists(organisationId);
  const sort = squadRepo.resolveSort(query.sort);
  return (await squadRepo.findByOrganisation(organisationId, sort)).map(toResponse);
}

export async function addSquadMember(
  organisationId: string,
  input: CreateSquadMemberInput,
): Promise<SquadMemberResponse> {
  await assertOrganisationExists(organisationId);

  const userId = requireString(input.userId, 'userId');
  const position = requireString(input.position, 'position');
  const agreementEnd = optionalDateString(input.agreementEnd, 'agreementEnd');

  if (!(await findUserById(userId))) {
    throw new ValidationError('userId does not reference an existing user.');
  }

  const row = await squadRepo.create({
    id: crypto.randomUUID(),
    organisation_id: organisationId,
    user_id: userId,
    position,
    agreement_end: agreementEnd,
  });

  return toResponse(row);
}

export async function updateSquadMember(
  squadMemberId: string,
  input: UpdateSquadMemberInput,
): Promise<SquadMemberResponse> {
  const existing = await squadRepo.findById(squadMemberId);
  if (!existing) {
    throw new NotFoundError('Squad member');
  }

  const fields: Partial<SquadMember> = {};
  if (input.position !== undefined) fields.position = requireString(input.position, 'position');
  if (input.agreementEnd !== undefined) {
    fields.agreement_end = optionalDateString(input.agreementEnd, 'agreementEnd');
  }

  return toResponse(await squadRepo.update(squadMemberId, fields));
}

export async function deleteSquadMember(squadMemberId: string): Promise<void> {
  const existing = await squadRepo.findById(squadMemberId);
  if (!existing) {
    throw new NotFoundError('Squad member');
  }
  await squadRepo.remove(squadMemberId);
}
