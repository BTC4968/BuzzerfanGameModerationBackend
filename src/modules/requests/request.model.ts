export interface CreateRequestInput {
  configurationId: string;
  configuration: string;
  description?: string;
}

export interface RequestResponse {
  id: string;
  configurationId: string;
  type: 'create' | 'update';
  requestedBy: string;
  status: string;
  newValue: string;
  newNote: string | null;
  previousValue: string | null;
  previousNote: string | null;
  rejectionReason: string | null;
  reviewedBy: string | null;
  createdAt: string;
  updatedAt: string;
}
