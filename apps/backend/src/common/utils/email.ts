/** Canonical form used for storage, lookups, and rate limiting. */
export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}
