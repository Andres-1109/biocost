import {
  ExecutionContext,
  ForbiddenException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { MembershipRole } from '../../modules/memberships/entities/membership.entity.js';
import type {
  AccessTokenPayload,
  AuthenticatedRequest,
} from '../auth/auth.types.js';
import {
  AllowSelectionToken,
  Public,
  Roles,
} from '../decorators/auth.decorators.js';
import { JwtAuthGuard } from './jwt-auth.guard.js';
import { MembershipGuard } from './membership.guard.js';
import { RolesGuard } from './roles.guard.js';

/**
 * Stage 11 — membership-based scoping at the edge. The company a request
 * acts on comes only from the verified token: a valid token for company B
 * cannot be pointed at company A, and the token itself cannot be edited.
 * (Service-level scoping — every query filtered by the token's companyId —
 * is covered in each service's spec and in the e2e suites.)
 */

const SECRET = 'unit-test-access-secret';
const COMPANY_A = '11111111-1111-4111-8111-111111111111';
const COMPANY_B = '22222222-2222-4222-8222-222222222222';

const jwt = new JwtService();
const config = { get: () => SECRET } as unknown as ConfigService;
const reflector = new Reflector();

class Controller {
  plain() {}
  @Public() open() {}
  @AllowSelectionToken() select() {}
  @Roles(MembershipRole.ADMIN) adminOnly() {}
}

function context(
  handler: keyof Controller,
  request: Partial<AuthenticatedRequest>,
): ExecutionContext {
  const req = { headers: {}, params: {}, query: {}, body: {}, ...request };
  return {
    getHandler: () => Controller.prototype[handler],
    getClass: () => Controller,
    switchToHttp: () => ({ getRequest: () => req }),
  } as unknown as ExecutionContext;
}

const accessPayload = (companyId: string): AccessTokenPayload => ({
  sub: 'user-1',
  membershipId: `membership-${companyId}`,
  companyId,
  role: MembershipRole.OPERADOR,
  sid: 'session-1',
  type: 'access',
});

const sign = (payload: object, secret = SECRET) =>
  jwt.signAsync(payload, { secret, expiresIn: '15m' });

const bearer = (token: string) => ({
  headers: { authorization: `Bearer ${token}` },
});

/** Runs both global guards in order, like the app does. */
async function pass(
  handler: keyof Controller,
  request: Partial<AuthenticatedRequest>,
) {
  const ctx = context(handler, request);
  await new JwtAuthGuard(reflector, jwt, config).canActivate(ctx);
  new MembershipGuard(reflector).canActivate(ctx);
  new RolesGuard(reflector).canActivate(ctx);
  return ctx.switchToHttp().getRequest<AuthenticatedRequest>();
}

describe('JwtAuthGuard', () => {
  it('scopes the request to the company inside the verified token', async () => {
    const token = await sign(accessPayload(COMPANY_B));
    const req = await pass('plain', bearer(token));
    expect(req.auth).toEqual({
      userId: 'user-1',
      sessionId: 'session-1',
      membership: {
        membershipId: `membership-${COMPANY_B}`,
        companyId: COMPANY_B,
        role: MembershipRole.OPERADOR,
      },
    });
  });

  it('rejects a token whose payload was edited to another company', async () => {
    const token = await sign(accessPayload(COMPANY_B));
    const [header, , signature] = token.split('.');
    const forged = Buffer.from(
      JSON.stringify(accessPayload(COMPANY_A)),
    ).toString('base64url');

    await expect(
      pass('plain', bearer(`${header}.${forged}.${signature}`)),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects tokens signed with another secret, expired, or missing', async () => {
    await expect(
      pass('plain', bearer(await sign(accessPayload(COMPANY_A), 'not-ours'))),
    ).rejects.toBeInstanceOf(UnauthorizedException);

    const expired = await jwt.signAsync(
      { ...accessPayload(COMPANY_A), exp: Math.floor(Date.now() / 1000) - 60 },
      { secret: SECRET },
    );
    await expect(pass('plain', bearer(expired))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    await expect(pass('plain', {})).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('a refresh token is not an access token', async () => {
    const refresh = await sign({
      sub: 'user-1',
      membershipId: 'm',
      sid: 's',
      type: 'refresh',
    });
    await expect(pass('plain', bearer(refresh))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
  });

  it('a pre-selection token only opens select-membership', async () => {
    const selection = await sign({ sub: 'user-1', type: 'selection' });
    await expect(pass('plain', bearer(selection))).rejects.toBeInstanceOf(
      UnauthorizedException,
    );
    const req = await pass('select', bearer(selection));
    expect(req.auth).toEqual({ userId: 'user-1' });
  });

  it('public routes need no token', async () => {
    await expect(pass('open', {})).resolves.toBeDefined();
  });
});

describe('MembershipGuard', () => {
  it('a valid token for company B cannot name company A anywhere in the request', async () => {
    const token = await sign(accessPayload(COMPANY_B));
    for (const where of ['params', 'query', 'body'] as const) {
      await expect(
        pass('plain', { ...bearer(token), [where]: { companyId: COMPANY_A } }),
      ).rejects.toBeInstanceOf(ForbiddenException);
    }
  });

  it('naming its own company is allowed', async () => {
    const token = await sign(accessPayload(COMPANY_B));
    await expect(
      pass('plain', { ...bearer(token), body: { companyId: COMPANY_B } }),
    ).resolves.toBeDefined();
  });

  it('requires a membership-scoped token for company resources', () => {
    const ctx = context('plain', { auth: { userId: 'user-1' } });
    expect(() => new MembershipGuard(reflector).canActivate(ctx)).toThrow(
      ForbiddenException,
    );
  });
});

describe('RolesGuard', () => {
  it('an OPERADOR token cannot reach ADMIN-only routes', async () => {
    const token = await sign(accessPayload(COMPANY_A));
    await expect(pass('adminOnly', bearer(token))).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('the role is per membership: ADMIN in one company is not ADMIN in another', async () => {
    const adminOfB = await sign({
      ...accessPayload(COMPANY_B),
      role: MembershipRole.ADMIN,
    });
    const req = await pass('adminOnly', bearer(adminOfB));
    expect(req.auth?.membership?.companyId).toBe(COMPANY_B);

    // The same admin naming company A is still stopped by MembershipGuard.
    await expect(
      pass('adminOnly', {
        ...bearer(adminOfB),
        params: { companyId: COMPANY_A },
      }),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});
