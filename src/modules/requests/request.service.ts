import crypto from 'crypto';
import { ConfigRequest, TokenPayload } from '../../common/types';
import { ConflictError, NotFoundError, ValidationError } from '../../common/errors';
import * as requestRepo from './request.repository';
import * as configRepo from '../configurations/config.repository';
import * as historyRepo from '../history/history.repository';
import { toIsoUtc } from '../../common/datetime';
import { findUserById } from '../auth/auth.model';
import { CreateRequestInput, RequestResponse } from './request.model';

async function emailFor(userId: string): Promise<string> {
  const user = await findUserById(userId);
  return user ? user.email : userId;
}

async function toResponse(request: ConfigRequest): Promise<RequestResponse> {
  return {
    id: request.id,
    configurationId: request.configuration_id,
    type: request.type,
    requestedBy: await emailFor(request.requested_by),
    status: request.status,
    newValue: request.new_value,
    newNote: request.new_note,
    previousValue: request.previous_value,
    previousNote: request.previous_note,
    rejectionReason: request.rejection_reason,
    reviewedBy: request.reviewed_by ? await emailFor(request.reviewed_by) : null,
    createdAt: toIsoUtc(request.created_at) as string,
    updatedAt: toIsoUtc(request.updated_at) as string,
  };
}

export async function listRequests(status?: string): Promise<RequestResponse[]> {
  const requests = await requestRepo.findAll(status);
  return Promise.all(requests.map(toResponse));
}

export async function getRequest(id: string): Promise<RequestResponse> {
  const request = await requestRepo.findById(id);
  if (!request) {
    throw new NotFoundError('Request');
  }
  return toResponse(request);
}

// Raises the create-type request that accompanies a brand-new (draft) configuration.
// The live value is not yet available; an admin must approve this request first.
// The caller (config service) writes the matching 'create' history entry.
export async function createInitialRequest(
  configurationId: string,
  value: string,
  note: string | null,
  user: TokenPayload,
): Promise<ConfigRequest> {
  const id = crypto.randomUUID();
  const request = await requestRepo.create({
    id,
    configuration_id: configurationId,
    requested_by: user.id,
    type: 'create',
    status: 'pending',
    new_value: value,
    new_note: note,
    previous_value: null,
    previous_note: null,
    rejection_reason: null,
    reviewed_by: null,
  });

  await configRepo.setPendingRequest(configurationId, id);

  return request;
}

// Raises an update-type request against an existing configuration. The live value
// is never mutated here; it only changes when an admin approves.
export async function createRequest(input: CreateRequestInput, user: TokenPayload): Promise<RequestResponse> {
  if (!input.configurationId || !input.configuration) {
    throw new ValidationError('Configuration ID and new configuration value are required');
  }

  const config = await configRepo.findById(input.configurationId);
  if (!config) {
    throw new NotFoundError('Configuration');
  }

  if (config.pending_request_id) {
    throw new ConflictError('A pending request already exists for this configuration.');
  }

  const id = crypto.randomUUID();
  const request = await requestRepo.create({
    id,
    configuration_id: input.configurationId,
    requested_by: user.id,
    type: 'update',
    status: 'pending',
    new_value: input.configuration,
    new_note: input.description ?? config.note,
    previous_value: config.value,
    previous_note: config.note,
    rejection_reason: null,
    reviewed_by: null,
  });

  await configRepo.setPendingRequest(input.configurationId, id);

  await historyRepo.create({
    id: crypto.randomUUID(),
    configuration_id: input.configurationId,
    action: 'request',
    user_id: user.id,
    user_name: '',
    user_email: user.email,
    previous_value: config.value,
    previous_note: config.note,
    new_value: input.configuration,
    new_note: input.description ?? config.note,
    metadata: JSON.stringify({ request_id: id, type: 'update' }),
  });

  return toResponse(request);
}

export async function approveRequest(id: string, user: TokenPayload): Promise<RequestResponse> {
  const request = await requestRepo.findById(id);
  if (!request) {
    throw new NotFoundError('Request');
  }

  if (request.status !== 'pending') {
    throw new ConflictError(`Request is already ${request.status}`);
  }

  // Apply the proposed value to the live configuration and make it available.
  await configRepo.applyApproved(request.configuration_id, request.new_value, request.new_note);
  const updated = await requestRepo.updateStatus(id, 'approved', user.id);

  await historyRepo.create({
    id: crypto.randomUUID(),
    configuration_id: request.configuration_id,
    action: 'approve',
    user_id: user.id,
    user_name: '',
    user_email: user.email,
    previous_value: request.previous_value,
    previous_note: request.previous_note,
    new_value: request.new_value,
    new_note: request.new_note,
    metadata: JSON.stringify({ request_id: id, type: request.type }),
  });

  return toResponse(updated);
}

export async function rejectRequest(id: string, reason: string, user: TokenPayload): Promise<RequestResponse> {
  const request = await requestRepo.findById(id);
  if (!request) {
    throw new NotFoundError('Request');
  }

  if (request.status !== 'pending') {
    throw new ConflictError(`Request is already ${request.status}`);
  }

  if (!reason) {
    throw new ValidationError('Rejection reason is required');
  }

  const updated = await requestRepo.updateStatus(id, 'rejected', user.id, reason);
  // Leave the live config untouched; just clear the pending flag.
  await configRepo.clearPendingRequest(request.configuration_id);

  await historyRepo.create({
    id: crypto.randomUUID(),
    configuration_id: request.configuration_id,
    action: 'reject',
    user_id: user.id,
    user_name: '',
    user_email: user.email,
    previous_value: request.previous_value,
    previous_note: request.previous_note,
    new_value: request.new_value,
    new_note: request.new_note,
    metadata: JSON.stringify({ request_id: id, type: request.type, reason }),
  });

  return toResponse(updated);
}
