import { HttpStatus, UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import type { DataSource, Repository } from 'typeorm';
import { vi } from 'vitest';
import type { EmailService } from '../email/email.service.js';
import {
  Membership,
  MembershipRole,
} from '../memberships/entities/membership.entity.js';
import type { User } from '../users/entities/user.entity.js';
import { AuthService } from './auth.service.js';
import {
  AttemptKind,
  type LoginAttempt,
} from './entities/login-attempt.entity.js';
import { hashPassword } from './password.js';
import { RateLimitService } from './rate-limit.service.js';
import type { TokenService } from './token.service.js';

/**
 * Stage 11 — rate limiting through the real login flow: the real
 * RateLimitService over an in-memory login_attempts table, driven by
 * AuthService.login exactly as POST /auth/login drives it. After 5 failed
 * logins the 6th attempt is refused (429) — even with the right password,
 * and before the password is even checked.
 */

const EMAIL = 'operador@demo.com';
const PASSWORD = 'Demo1234';
const T0 = new Date('2026-11-30T12:00:00Z');

let passwordHash: string;
beforeAll(async () => {
  passwordHash = await hashPassword(PASSWORD);
});

function setup() {
  // In-memory login_attempts, honouring the query RateLimitService sends.
  const rows: LoginAttempt[] = [];
  const attemptsRepo = {
    find: vi.fn(
      async (opts: {
        where: { email: string; kind: AttemptKind };
        take: number;
      }) =>
        rows
          .filter(
            (r) => r.email === opts.where.email && r.kind === opts.where.kind,
          )
          .sort((a, b) => b.timestamp.getTime() - a.timestamp.getTime())
          .slice(0, opts.take),
    ),
    insert: vi.fn(async (row: Omit<LoginAttempt, 'id' | 'timestamp'>) => {
      rows.push({ ...row, id: `${rows.length}`, timestamp: new Date() });
    }),
    count: vi.fn(async () => 0),
  };
  const rateLimit = new RateLimitService(
    attemptsRepo as unknown as Repository<LoginAttempt>,
  );

  const user = { id: 'user-1', name: 'Operador', email: EMAIL, passwordHash };
  const getOne = vi.fn(async () => user);
  const usersRepo = {
    createQueryBuilder: vi.fn(() => {
      const qb = {
        addSelect: () => qb,
        where: (_sql: string, params: { email: string }) => {
          getOne.mockImplementationOnce(async () =>
            params.email === EMAIL ? user : (null as never),
          );
          return qb;
        },
        getOne,
      };
      return qb;
    }),
  };
  const membership = {
    id: 'membership-1',
    companyId: 'company-a',
    role: MembershipRole.OPERADOR,
    puedeVerDashboard: false,
    company: { name: 'La Bendición' },
  } as Membership;
  const membershipsRepo = { find: vi.fn(async () => [membership]) };
  const tokens = {
    issueSession: vi.fn(async () => ({ accessToken: 'access' })),
  };

  const service = new AuthService(
    {} as DataSource,
    tokens as unknown as TokenService,
    rateLimit,
    {} as EmailService,
    {} as ConfigService,
    usersRepo as unknown as Repository<User>,
    membershipsRepo as unknown as Repository<Membership>,
  );
  return { service, rows, getOne, tokens };
}

const login = (service: AuthService, password: string, email = EMAIL) =>
  service.login({ email, password });

async function failTimes(service: AuthService, n: number) {
  for (let i = 0; i < n; i++) {
    vi.setSystemTime(new Date(Date.now() + 30_000));
    await expect(login(service, 'wrong-pass1')).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  }
}

async function expectBlocked(promise: Promise<unknown>) {
  const error = await promise.then(
    () => {
      throw new Error('expected the login to be blocked');
    },
    (e: { getStatus?: () => number }) => e,
  );
  expect(error.getStatus?.()).toBe(HttpStatus.TOO_MANY_REQUESTS);
}

// Each attempt runs a real bcrypt comparison (cost 12), so allow the time.
describe(
  'AuthService.login — rate limit (5 failures block the 6th)',
  {
    timeout: 30_000,
  },
  () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['Date'] });
      vi.setSystemTime(T0);
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it('blocks the 6th attempt after 5 failures, even with the right password', async () => {
      const { service, rows, getOne, tokens } = setup();
      await failTimes(service, 5);
      expect(rows.filter((r) => !r.success)).toHaveLength(5);
      getOne.mockClear();

      await expectBlocked(login(service, PASSWORD));

      // Refused before the credentials are looked up, and not recorded, so
      // hammering the endpoint does not extend the block.
      expect(getOne).not.toHaveBeenCalled();
      expect(tokens.issueSession).not.toHaveBeenCalled();
      expect(rows).toHaveLength(5);
    });

    it('4 failures still let the right password in', async () => {
      const { service, tokens } = setup();
      await failTimes(service, 4);

      const result = await login(service, PASSWORD);

      expect(result.requiresMembershipSelection).toBe(false);
      expect(tokens.issueSession).toHaveBeenCalledOnce();
    });

    it('the block lifts 15 minutes after the 5th failure', async () => {
      const { service } = setup();
      await failTimes(service, 5);

      vi.setSystemTime(new Date(Date.now() + 14 * 60_000));
      await expectBlocked(login(service, PASSWORD));

      vi.setSystemTime(new Date(Date.now() + 61_000));
      await expect(login(service, PASSWORD)).resolves.toMatchObject({
        requiresMembershipSelection: false,
      });
    });

    it('a successful login resets the streak', async () => {
      const { service } = setup();
      await failTimes(service, 3);
      vi.setSystemTime(new Date(Date.now() + 30_000));
      await login(service, PASSWORD);
      await failTimes(service, 4);

      // 7 failures in total, but never 5 in a row.
      await expect(login(service, PASSWORD)).resolves.toBeDefined();
    });

    it('the block is per email: another account is unaffected', async () => {
      const { service } = setup();
      await failTimes(service, 5);

      // Unknown email → 401 (bad credentials), not 429.
      await expect(
        login(service, PASSWORD, 'admin@demo.com'),
      ).rejects.toBeInstanceOf(UnauthorizedException);
    });

    it('failures spread over more than 15 minutes do not block', async () => {
      const { service } = setup();
      await failTimes(service, 1);
      vi.setSystemTime(new Date(Date.now() + 20 * 60_000));
      await failTimes(service, 4);

      await expect(login(service, PASSWORD)).resolves.toBeDefined();
    });
  },
);
