import crypto from 'crypto';
import { Staff } from '../../common/types';
import { NotFoundError } from '../../common/errors';
import { toIsoUtc } from '../../common/datetime';
import { optionalString, requireEnum, requireString } from '../../common/validation';
import * as orgRepo from '../organisations/organisation.repository';
import * as staffRepo from './staff.repository';
import {
  CreateStaffInput,
  STAFF_CATEGORIES,
  StaffCategory,
  StaffResponse,
  UpdateStaffInput,
} from './staff.model';

function toResponse(member: Staff): StaffResponse {
  return {
    id: member.id,
    organisationId: member.organisation_id,
    name: member.name,
    roleTitle: member.role_title,
    category: member.category,
    nationality: member.nationality,
    photoUrl: member.photo_url,
    createdAt: toIsoUtc(member.created_at) as string,
    updatedAt: toIsoUtc(member.updated_at) as string,
  };
}

async function assertOrganisationExists(organisationId: string): Promise<void> {
  if (!(await orgRepo.findById(organisationId))) {
    throw new NotFoundError('Organisation');
  }
}

export async function listStaff(organisationId: string): Promise<StaffResponse[]> {
  await assertOrganisationExists(organisationId);
  return (await staffRepo.findByOrganisation(organisationId)).map(toResponse);
}

export async function addStaff(organisationId: string, input: CreateStaffInput): Promise<StaffResponse> {
  await assertOrganisationExists(organisationId);

  const name = requireString(input.name, 'name');
  const roleTitle = requireString(input.roleTitle, 'roleTitle');
  const category = requireEnum<StaffCategory>(input.category, STAFF_CATEGORIES, 'category');
  const nationality = optionalString(input.nationality, 'nationality');
  const photoUrl = optionalString(input.photoUrl, 'photoUrl');

  const row = await staffRepo.create({
    id: crypto.randomUUID(),
    organisation_id: organisationId,
    name,
    role_title: roleTitle,
    category,
    nationality,
    photo_url: photoUrl,
  });

  return toResponse(row);
}

export async function updateStaff(staffId: string, input: UpdateStaffInput): Promise<StaffResponse> {
  const existing = await staffRepo.findById(staffId);
  if (!existing) {
    throw new NotFoundError('Staff');
  }

  const fields: Partial<Staff> = {};
  if (input.name !== undefined) fields.name = requireString(input.name, 'name');
  if (input.roleTitle !== undefined) fields.role_title = requireString(input.roleTitle, 'roleTitle');
  if (input.category !== undefined) {
    fields.category = requireEnum<StaffCategory>(input.category, STAFF_CATEGORIES, 'category');
  }
  if (input.nationality !== undefined) fields.nationality = optionalString(input.nationality, 'nationality');
  if (input.photoUrl !== undefined) fields.photo_url = optionalString(input.photoUrl, 'photoUrl');

  return toResponse(await staffRepo.update(staffId, fields));
}

export async function deleteStaff(staffId: string): Promise<void> {
  const existing = await staffRepo.findById(staffId);
  if (!existing) {
    throw new NotFoundError('Staff');
  }
  await staffRepo.remove(staffId);
}
