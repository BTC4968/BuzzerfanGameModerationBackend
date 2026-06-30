// Must stay identical to the client-side rule: lowercase, starts with a letter,
// only lowercase letters / digits / underscores.
export const CONFIG_KEY_REGEX = /^[a-z][a-z0-9_]*$/;

export interface CreateConfigInput {
  key: string;
  configuration: string;
  description?: string;
}

export interface UpdateConfigInput {
  configuration: string;
  description?: string;
}

export interface ConfigResponse {
  id: string;
  key: string;
  configuration: string;
  description: string | null;
  available: boolean;
  hasPendingRequest: boolean;
  pendingRequestId: string | null;
  synced: boolean;
  createdBy: string;
  createdAt: string;
  updatedAt: string;
}
