export interface HistoryResponse {
  id: string;
  configurationId: string;
  action: 'create' | 'update' | 'delete' | 'approve' | 'reject' | 'request';
  actorId: string;
  actorEmail: string;
  previousValue: string | null;
  newValue: string | null;
  note: string | null;
  createdAt: string;
}
