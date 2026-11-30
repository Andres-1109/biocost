import { HttpException } from '@nestjs/common';
import { Repository } from 'typeorm';
import { vi } from 'vitest';
import { LoginAttempt } from './entities/login-attempt.entity.js';
import { RateLimitService } from './rate-limit.service.js';

const MIN = 60_000;
const now = new Date('2026-11-30T12:00:00Z');

/** Builds attempts newest-first, `minutesAgo` relative to `now`. */
function attempts(...entries: Array<[minutesAgo: number, success: boolean]>) {
  return entries.map(([minutesAgo, success]) => ({
    success,
    timestamp: new Date(now.getTime() - minutesAgo * MIN),
  }));
}

function serviceWith(recent: Partial<LoginAttempt>[], count = 0) {
  const repo = {
    find: vi.fn(async () => recent),
    count: vi.fn(async () => count),
    insert: vi.fn(async () => undefined),
  };
  return {
    service: new RateLimitService(repo as unknown as Repository<LoginAttempt>),
    repo,
  };
}

describe('RateLimitService', () => {
  it('blocks after 5 consecutive failures within 15 minutes', async () => {
    const { service } = serviceWith(
      attempts([1, false], [2, false], [3, false], [4, false], [5, false]),
    );
    await expect(
      service.assertLoginAllowed('a@b.co', now),
    ).rejects.toBeInstanceOf(HttpException);
  });

  it('allows 4 failures', async () => {
    const { service } = serviceWith(
      attempts([1, false], [2, false], [3, false], [4, false]),
    );
    await expect(
      service.assertLoginAllowed('a@b.co', now),
    ).resolves.toBeUndefined();
  });

  it('a success breaks the streak', async () => {
    const { service } = serviceWith(
      attempts([1, false], [2, false], [3, true], [4, false], [5, false]),
    );
    await expect(
      service.assertLoginAllowed('a@b.co', now),
    ).resolves.toBeUndefined();
  });

  it('lifts the block 15 minutes after the 5th failure', async () => {
    const { service } = serviceWith(
      attempts(
        [15.5, false],
        [16, false],
        [17, false],
        [18, false],
        [19, false],
      ),
    );
    await expect(
      service.assertLoginAllowed('a@b.co', now),
    ).resolves.toBeUndefined();
  });

  it('ignores failures spread over more than 15 minutes', async () => {
    const { service } = serviceWith(
      attempts([1, false], [2, false], [3, false], [4, false], [40, false]),
    );
    await expect(
      service.assertLoginAllowed('a@b.co', now),
    ).resolves.toBeUndefined();
  });

  it('allows 3 password-reset requests per 15 minutes, then refuses', async () => {
    const allowed = serviceWith([], 2);
    await allowed.service.consumePasswordResetRequest('a@b.co', now);
    expect(allowed.repo.insert).toHaveBeenCalledOnce();

    const refused = serviceWith([], 3);
    await expect(
      refused.service.consumePasswordResetRequest('a@b.co', now),
    ).rejects.toBeInstanceOf(HttpException);
    expect(refused.repo.insert).not.toHaveBeenCalled();
  });
});
