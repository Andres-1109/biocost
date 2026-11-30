import { isValidIsoDate, todayInAppTimeZone } from './dates.js';

describe('isValidIsoDate', () => {
  it('accepts real calendar dates', () => {
    expect(isValidIsoDate('2026-02-28')).toBe(true);
    expect(isValidIsoDate('2028-02-29')).toBe(true); // leap year
  });

  it('rejects impossible dates and wrong formats', () => {
    expect(isValidIsoDate('2026-02-30')).toBe(false);
    expect(isValidIsoDate('2027-02-29')).toBe(false);
    expect(isValidIsoDate('2026-13-01')).toBe(false);
    expect(isValidIsoDate('01/03/2026')).toBe(false);
    expect(isValidIsoDate('2026-3-1')).toBe(false);
    expect(isValidIsoDate('2026-03-01T00:00:00Z')).toBe(false);
    expect(isValidIsoDate('')).toBe(false);
  });
});

describe('todayInAppTimeZone', () => {
  it('uses the business time zone (UTC-5), not UTC', () => {
    // 03:00 UTC on the 2nd is still 22:00 on the 1st in Colombia.
    expect(todayInAppTimeZone(new Date('2026-03-02T03:00:00Z'))).toBe(
      '2026-03-01',
    );
    expect(todayInAppTimeZone(new Date('2026-03-02T05:00:00Z'))).toBe(
      '2026-03-02',
    );
  });
});
