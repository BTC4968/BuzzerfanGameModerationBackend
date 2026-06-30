import { PaymentSettings } from '../../common/types';
import { ValidationError } from '../../common/errors';
import { toIsoUtc } from '../../common/datetime';
import { optionalNonNegativeInt, optionalString } from '../../common/validation';
import * as settingsRepo from './payment-settings.repository';
import {
  DEFAULT_CURRENCY,
  DEFAULT_MONTHLY_FEE_CENTS,
  PAYMENT_SETTINGS_ID,
  PaymentSettingsResponse,
  UpdatePaymentSettingsInput,
} from './payment.model';

function toResponse(settings: PaymentSettings): PaymentSettingsResponse {
  return {
    id: settings.id,
    monthlyFeeCents: settings.monthly_fee_cents,
    currency: settings.currency,
    createdAt: toIsoUtc(settings.created_at) as string,
    updatedAt: toIsoUtc(settings.updated_at) as string,
  };
}

// The settings row is a singleton. Lazily materialise the default so a database
// that only just gained the table (an existing Turso DB) still has one row.
export async function getSettingsRow(): Promise<PaymentSettings> {
  await settingsRepo.ensureDefault(PAYMENT_SETTINGS_ID, DEFAULT_MONTHLY_FEE_CENTS, DEFAULT_CURRENCY);
  return (await settingsRepo.findFirst()) as PaymentSettings;
}

export async function getSettings(): Promise<PaymentSettingsResponse> {
  return toResponse(await getSettingsRow());
}

export async function updateSettings(input: UpdatePaymentSettingsInput): Promise<PaymentSettingsResponse> {
  const current = await getSettingsRow();

  const fields: Partial<PaymentSettings> = {};
  if (input.monthlyFeeCents !== undefined) {
    const fee = optionalNonNegativeInt(input.monthlyFeeCents, 'monthlyFeeCents');
    if (fee === null) {
      throw new ValidationError('monthlyFeeCents must be a non-negative integer.');
    }
    fields.monthly_fee_cents = fee;
  }
  if (input.currency !== undefined) {
    const currency = optionalString(input.currency, 'currency');
    if (!currency) {
      throw new ValidationError('currency must be a non-empty string.');
    }
    fields.currency = currency;
  }

  return toResponse(await settingsRepo.update(current.id, fields));
}
