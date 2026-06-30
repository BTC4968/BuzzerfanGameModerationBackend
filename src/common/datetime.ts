// Timestamps are stored by SQLite's datetime('now'), which yields a UTC instant
// in the naive format "YYYY-MM-DD HH:MM:SS" (no 'T', no 'Z'). Returned as-is, a
// browser's new Date(...) parses it as LOCAL time and skips the UTC conversion.
// This helper reinterprets the stored value as UTC and re-serializes it as a
// fully-qualified ISO 8601 string with the 'Z' suffix (e.g. ...T11:25:46.000Z),
// so the instant is correct, not merely relabelled.
export function toIsoUtc(value: string | null): string | null {
  if (!value) {
    return value;
  }

  // Already a fully-qualified ISO string (has a timezone designator)? Normalize
  // it through Date so the output shape is consistent.
  const hasZone = /[zZ]$/.test(value) || /[+-]\d{2}:?\d{2}$/.test(value);
  const isoLike = value.includes('T') ? value : value.replace(' ', 'T');
  const candidate = hasZone ? isoLike : `${isoLike}Z`;

  const date = new Date(candidate);
  if (Number.isNaN(date.getTime())) {
    // Unparseable: return the original rather than throwing away data.
    return value;
  }

  return date.toISOString();
}
