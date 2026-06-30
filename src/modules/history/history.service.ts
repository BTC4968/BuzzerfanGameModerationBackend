import { HistoryLog } from '../../common/types';
import { toIsoUtc } from '../../common/datetime';
import * as historyRepo from './history.repository';
import { HistoryResponse } from './history.model';

function toResponse(log: HistoryLog): HistoryResponse {
  return {
    id: log.id,
    configurationId: log.configuration_id,
    action: log.action as HistoryResponse['action'],
    actorId: log.user_id,
    actorEmail: log.user_email,
    previousValue: log.previous_value,
    newValue: log.new_value,
    note: log.new_note ?? log.previous_note,
    createdAt: toIsoUtc(log.created_at) as string,
  };
}

export async function listHistory(configurationId?: string): Promise<HistoryResponse[]> {
  return (await historyRepo.findAll(configurationId)).map(toResponse);
}

export async function getHistoryByConfigId(configurationId: string): Promise<HistoryResponse[]> {
  return (await historyRepo.findByConfigId(configurationId)).map(toResponse);
}
