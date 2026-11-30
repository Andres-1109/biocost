/** Business time zone: the first customers are in Colombia (UTC-5, no DST). */
export const APP_TIME_ZONE = 'America/Bogota';

export const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** Today's calendar date ('YYYY-MM-DD') in the business time zone. */
export function todayInAppTimeZone(now = new Date()): string {
  // The en-CA locale formats dates as YYYY-MM-DD.
  return now.toLocaleDateString('en-CA', { timeZone: APP_TIME_ZONE });
}

/** True for a real calendar date such as 2026-02-28 (not 2026-02-30). */
export function isValidIsoDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}
