import { ValidationError } from './errors';

// Small shared guards for the Football Game Mapper modules. They throw the
// repo-standard ValidationError (400), so the error middleware renders the
// readable { message, error } body the console frontend reads.

export function requireString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ValidationError(`${field} is required.`);
  }
  return value;
}

export function requireEnum<T extends string>(value: unknown, allowed: readonly T[], field: string): T {
  if (typeof value !== 'string' || !allowed.includes(value as T)) {
    throw new ValidationError(`${field} must be one of: ${allowed.join(', ')}.`);
  }
  return value as T;
}

export function optionalEnum<T extends string>(value: unknown, allowed: readonly T[], field: string): T | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  return requireEnum(value, allowed, field);
}

export function requireNonNegativeInt(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new ValidationError(`${field} must be a non-negative integer.`);
  }
  return value;
}

export function optionalNonNegativeInt(value: unknown, field: string): number | null {
  if (value === undefined || value === null) {
    return null;
  }
  return requireNonNegativeInt(value, field);
}

// Nullable free-text. Unlike requireString this allows the empty string and maps
// undefined/null to null, for fields like nationality/photoUrl/country.
export function optionalString(value: unknown, field: string): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (typeof value !== 'string') {
    throw new ValidationError(`${field} must be a string.`);
  }
  return value;
}

export function optionalBoolean(value: unknown, field: string): boolean | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (typeof value !== 'boolean') {
    throw new ValidationError(`${field} must be a boolean.`);
  }
  return value;
}

// Validates an ISO date and canonicalizes it to a YYYY-MM-DD date string.
export function requireDateString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ValidationError(`${field} is required.`);
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new ValidationError(`${field} must be a valid ISO date (YYYY-MM-DD).`);
  }
  return date.toISOString().slice(0, 10);
}

export function optionalDateString(value: unknown, field: string): string | null {
  if (value === undefined || value === null || value === '') {
    return null;
  }
  return requireDateString(value, field);
}

// Validates an ISO datetime (date AND time) and canonicalizes it to a fully
// qualified UTC ISO 8601 string (…Z). Unlike requireDateString this preserves
// the time-of-day, which match scheduling needs.
export function requireIsoDateTime(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new ValidationError(`${field} is required.`);
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new ValidationError(`${field} must be a valid ISO datetime.`);
  }
  return date.toISOString();
}

export function optionalStringArray(value: unknown, field: string): string[] | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }
  if (!Array.isArray(value) || value.some((v) => typeof v !== 'string')) {
    throw new ValidationError(`${field} must be an array of strings.`);
  }
  return value as string[];
}
