import crypto from 'crypto';
import { Configuration, TokenPayload } from '../../common/types';
import { ConflictError, NotFoundError, ValidationError } from '../../common/errors';
import { toIsoUtc } from '../../common/datetime';
import * as configRepo from './config.repository';
import * as historyRepo from '../history/history.repository';
import { deleteByConfigId as deleteRequestsByConfigId } from '../requests/request.repository';
import { createInitialRequest, createRequest } from '../requests/request.service';
import { CONFIG_KEY_REGEX, ConfigResponse, CreateConfigInput, UpdateConfigInput } from './config.model';

function toResponse(config: Configuration): ConfigResponse {
  return {
    id: config.id,
    key: config.type,
    configuration: config.value,
    description: config.note,
    available: config.available === 1,
    hasPendingRequest: config.pending_request_id !== null,
    pendingRequestId: config.pending_request_id,
    synced: config.synced === 1,
    createdBy: config.created_by,
    createdAt: toIsoUtc(config.created_at) as string,
    updatedAt: toIsoUtc(config.updated_at) as string,
  };
}

export async function listConfigs(): Promise<ConfigResponse[]> {
  return (await configRepo.findAll()).map(toResponse);
}

export async function getConfig(id: string): Promise<ConfigResponse> {
  const config = await configRepo.findById(id);
  if (!config) {
    throw new NotFoundError('Configuration');
  }
  return toResponse(config);
}

// Creates a configuration as a draft (available = false) and raises a create-type
// request. The configuration only becomes available once an admin approves it.
export async function createConfig(input: CreateConfigInput, user: TokenPayload): Promise<ConfigResponse> {
  if (!input.key) {
    throw new ValidationError('Configuration key is required.');
  }

  if (!CONFIG_KEY_REGEX.test(input.key)) {
    throw new ValidationError(
      'Configuration key must start with a lowercase letter and contain only lowercase letters, digits, and underscores.',
    );
  }

  if (!input.configuration) {
    throw new ValidationError('Configuration value is required.');
  }

  const existing = await configRepo.findByType(input.key);
  if (existing) {
    throw new ConflictError('A configuration with this key already exists.');
  }

  const id = crypto.randomUUID();
  await configRepo.create({
    id,
    type: input.key,
    value: input.configuration,
    note: input.description || null,
    available: 0,
    pending_request_id: null,
    synced: 0,
    created_by: user.id,
  });

  await createInitialRequest(id, input.configuration, input.description || null, user);

  await historyRepo.create({
    id: crypto.randomUUID(),
    configuration_id: id,
    action: 'create',
    user_id: user.id,
    user_name: '',
    user_email: user.email,
    previous_value: null,
    previous_note: null,
    new_value: input.configuration,
    new_note: input.description || null,
    metadata: null,
  });

  return toResponse((await configRepo.findById(id)) as Configuration);
}

// Editing an existing configuration does not change the live value. It raises an
// update-type request that an admin must approve.
export async function updateConfig(id: string, input: UpdateConfigInput, user: TokenPayload): Promise<ConfigResponse> {
  if (!input.configuration) {
    throw new ValidationError('Configuration value is required.');
  }

  const existing = await configRepo.findById(id);
  if (!existing) {
    throw new NotFoundError('Configuration');
  }

  await createRequest(
    { configurationId: id, configuration: input.configuration, description: input.description },
    user,
  );

  return toResponse((await configRepo.findById(id)) as Configuration);
}

export async function deleteConfig(id: string, user: TokenPayload): Promise<void> {
  const existing = await configRepo.findById(id);
  if (!existing) {
    throw new NotFoundError('Configuration');
  }

  await historyRepo.create({
    id: crypto.randomUUID(),
    configuration_id: id,
    action: 'delete',
    user_id: user.id,
    user_name: '',
    user_email: user.email,
    previous_value: existing.value,
    previous_note: existing.note,
    new_value: null,
    new_note: null,
    metadata: null,
  });

  await deleteRequestsByConfigId(id);
  await configRepo.remove(id);
}
