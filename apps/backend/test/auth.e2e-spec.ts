import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { vi } from 'vitest';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { EmailService } from '../src/modules/email/email.service.js';

/**
 * Stage 3 verification against a real Postgres (biocost_test): register,
 * login, membership selection, protected routes, cross-company rejection,
 * rate limiting, company switching, refresh rotation, and password flows.
 */

interface TokenClaims {
  sub: string;
  membershipId: string;
  companyId: string;
  role: string;
  sid: string;
  type: string;
}

const claims = (token: string): TokenClaims =>
  JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString());

const PASSWORD = 'Demo1234';

function refreshCookieOf(res: request.Response): string | undefined {
  const header = res.headers['set-cookie'] as unknown as string[] | undefined;
  return header
    ?.find((c) => c.startsWith('biocost_rt='))
    ?.split(';')[0]
    .slice('biocost_rt='.length);
}

describe('Auth & multi-tenancy (e2e)', () => {
  let app: INestApplication<App>;
  let server: App;
  let resetLinks: string[];

  // One "browser" per user: supertest agents keep the refresh cookie.
  let ana: ReturnType<typeof request.agent>;
  let beto: ReturnType<typeof request.agent>;

  const state: Record<string, string> = {};

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    server = app.getHttpServer();
    ana = request.agent(server);
    beto = request.agent(server);

    resetLinks = [];
    vi.spyOn(
      app.get(EmailService),
      'sendPasswordResetEmail',
    ).mockImplementation(async (_to, params) => {
      resetLinks.push(params.resetUrl);
      return 'test';
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('registers two owners, each with their own company (HU-01)', async () => {
    const a = await ana.post('/auth/register').send({
      name: 'Ana Admin',
      email: '  Ana@Demo.com ',
      password: PASSWORD,
      companyName: 'Empresa A',
    });
    expect(a.status).toBe(201);
    expect(a.headers['set-cookie']?.[0]).toMatch(/biocost_rt=.*HttpOnly/);
    expect(a.body.data.user.email).toBe('ana@demo.com');
    expect(a.body.data.membership).toMatchObject({
      companyName: 'Empresa A',
      role: 'ADMIN',
    });
    state.companyA = a.body.data.membership.companyId;
    state.anaMembershipA = a.body.data.membership.membershipId;

    const b = await beto.post('/auth/register').send({
      name: 'Beto Admin',
      email: 'beto@demo.com',
      password: PASSWORD,
      companyName: 'Empresa B',
    });
    expect(b.status).toBe(201);
    state.companyB = b.body.data.membership.companyId;
    state.betoMembershipB = b.body.data.membership.membershipId;
    state.betoToken = b.body.data.accessToken;

    const duplicate = await request(server).post('/auth/register').send({
      name: 'Otra',
      email: 'ana@demo.com',
      password: PASSWORD,
      companyName: 'X',
    });
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.success).toBe(false);
  });

  it('lets an admin add an existing user to their company (HU-06)', async () => {
    const res = await request(server)
      .post('/memberships')
      .set('Authorization', `Bearer ${state.betoToken}`)
      .send({ email: 'ana@demo.com', password: 'Ignored999' });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      email: 'ana@demo.com',
      role: 'OPERADOR',
      puedeVerDashboard: false,
    });
    state.anaMembershipB = res.body.data.id;

    // Existing user's password was NOT overwritten.
    const login = await request(server)
      .post('/auth/login')
      .send({ email: 'ana@demo.com', password: 'Ignored999' });
    expect(login.status).toBe(401);
  });

  it('returns the membership list on multi-membership login (HU-02)', async () => {
    const res = await ana
      .post('/auth/login')
      .send({ email: 'ana@demo.com', password: PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.data.requiresMembershipSelection).toBe(true);
    expect(res.body.data.accessToken).toBeUndefined();
    expect(res.headers['set-cookie']).toBeUndefined();
    expect(
      res.body.data.memberships.map(
        (m: { companyName: string }) => m.companyName,
      ),
    ).toEqual(['Empresa A', 'Empresa B']);
    state.selectionToken = res.body.data.selectionToken;

    // The selection token is not a session.
    const me = await request(server)
      .get('/auth/me')
      .set('Authorization', `Bearer ${state.selectionToken}`);
    expect(me.status).toBe(401);
  });

  it('issues a token scoped to the selected membership', async () => {
    const res = await ana
      .post('/auth/select-membership')
      .set('Authorization', `Bearer ${state.selectionToken}`)
      .send({ membershipId: state.anaMembershipA });
    expect(res.status).toBe(200);
    expect(claims(res.body.data.accessToken)).toMatchObject({
      companyId: state.companyA,
      membershipId: state.anaMembershipA,
      role: 'ADMIN',
      type: 'access',
    });
    state.anaTokenA = res.body.data.accessToken;

    const notMine = await request(server)
      .post('/auth/select-membership')
      .set('Authorization', `Bearer ${state.selectionToken}`)
      .send({ membershipId: state.betoMembershipB });
    expect(notMine.status).toBe(404);
  });

  it('protects routes and rejects cross-company access', async () => {
    expect((await request(server).get('/auth/me')).status).toBe(401);
    expect(
      (
        await request(server)
          .get('/auth/me')
          .set('Authorization', 'Bearer not-a-jwt')
      ).status,
    ).toBe(401);

    const me = await request(server)
      .get('/auth/me')
      .set('Authorization', `Bearer ${state.anaTokenA}`);
    expect(me.status).toBe(200);
    expect(me.body.data.membership.companyId).toBe(state.companyA);
    expect(me.body.data.memberships).toHaveLength(2);

    // Only company A's members are visible to a company-A token.
    const list = await request(server)
      .get('/memberships')
      .set('Authorization', `Bearer ${state.anaTokenA}`);
    expect(list.status).toBe(200);
    expect(list.body.data.map((m: { email: string }) => m.email)).toEqual([
      'ana@demo.com',
    ]);

    // Naming another company explicitly is rejected by MembershipGuard...
    const explicit = await request(server)
      .get(`/memberships?companyId=${state.companyB}`)
      .set('Authorization', `Bearer ${state.anaTokenA}`);
    expect(explicit.status).toBe(403);

    // ...and another company's membership id simply doesn't exist for A.
    const foreign = await request(server)
      .patch(`/memberships/${state.betoMembershipB}/deactivate`)
      .set('Authorization', `Bearer ${state.anaTokenA}`);
    expect(foreign.status).toBe(404);
  });

  it('re-scopes the token when switching company mid-session', async () => {
    const res = await ana
      .post('/auth/select-membership')
      .set('Authorization', `Bearer ${state.anaTokenA}`)
      .send({ membershipId: state.anaMembershipB });
    expect(res.status).toBe(200);
    const cookieB = refreshCookieOf(res);
    expect(cookieB).toBeDefined();
    state.anaRefreshCookieB = cookieB!;
    const tokenB = res.body.data.accessToken;
    expect(claims(tokenB)).toMatchObject({
      companyId: state.companyB,
      membershipId: state.anaMembershipB,
      role: 'OPERADOR',
    });
    state.anaTokenB = tokenB;

    // Operator role in B: admin-only routes are forbidden.
    const asOperator = await request(server)
      .get('/memberships')
      .set('Authorization', `Bearer ${tokenB}`);
    expect(asOperator.status).toBe(403);

    // The previous company's token keeps working independently.
    const stillA = await request(server)
      .get('/auth/me')
      .set('Authorization', `Bearer ${state.anaTokenA}`);
    expect(stillA.body.data.membership.companyId).toBe(state.companyA);
  });

  it('rotates the refresh token keeping the same membership (HU-03)', async () => {
    const oldCookie = state.anaRefreshCookieB;
    expect(oldCookie).toMatch(/^ey/);

    const res = await ana.post('/auth/refresh');
    expect(res.status).toBe(200);
    expect(claims(res.body.data.accessToken).companyId).toBe(state.companyB);
    expect(refreshCookieOf(res)).not.toBe(oldCookie);

    // The rotated-out token can't be used again.
    const replay = await request(server)
      .post('/auth/refresh')
      .set('Cookie', `biocost_rt=${oldCookie}`);
    expect(replay.status).toBe(401);
  });

  it('toggles dashboard access and deactivates without deleting (HU-07/08)', async () => {
    const toggle = await request(server)
      .patch(`/memberships/${state.anaMembershipB}/dashboard-access`)
      .set('Authorization', `Bearer ${state.betoToken}`)
      .send({ puedeVerDashboard: true });
    expect(toggle.body.data.puedeVerDashboard).toBe(true);

    const deactivate = await request(server)
      .patch(`/memberships/${state.anaMembershipB}/deactivate`)
      .set('Authorization', `Bearer ${state.betoToken}`);
    expect(deactivate.status).toBe(200);
    expect(deactivate.body.data.isActive).toBe(false);

    // Her session in company B is revoked on the server.
    expect((await ana.post('/auth/refresh')).status).toBe(401);

    const ds = app.get(DataSource);
    const [row] = await ds.query(
      'SELECT "isActive" FROM memberships WHERE id = $1',
      [state.anaMembershipB],
    );
    expect(row.isActive).toBe(false);
    const audit = await ds.query(
      `SELECT action FROM audit_logs WHERE "entityId" = $1 ORDER BY timestamp`,
      [state.anaMembershipB],
    );
    expect(audit.map((a: { action: string }) => a.action)).toEqual([
      'CREATE',
      'UPDATE',
      'DELETE',
    ]);

    // With one active membership left, login scopes the token directly.
    const login = await ana
      .post('/auth/login')
      .send({ email: 'ana@demo.com', password: PASSWORD });
    expect(login.body.data.requiresMembershipSelection).toBe(false);
    expect(claims(login.body.data.accessToken).companyId).toBe(state.companyA);
  });

  it('blocks the 6th login after 5 consecutive failures (rate limit)', async () => {
    for (let i = 0; i < 5; i++) {
      const res = await request(server)
        .post('/auth/login')
        .send({ email: 'ana@demo.com', password: 'Wrong1234' });
      expect(res.status).toBe(401);
    }
    const blocked = await request(server)
      .post('/auth/login')
      .send({ email: 'ana@demo.com', password: PASSWORD });
    expect(blocked.status).toBe(429);
    expect(blocked.body.message).toMatch(/15 minuto/);

    // Unknown emails are limited the same way (no enumeration).
    for (let i = 0; i < 5; i++) {
      await request(server)
        .post('/auth/login')
        .send({ email: 'ghost@demo.com', password: 'Wrong1234' });
    }
    expect(
      (
        await request(server)
          .post('/auth/login')
          .send({ email: 'ghost@demo.com', password: 'Wrong1234' })
      ).status,
    ).toBe(429);
  });

  it('resets a password with a one-time link, max 3 requests (HU-04)', async () => {
    for (let i = 0; i < 3; i++) {
      const res = await request(server)
        .post('/auth/forgot-password')
        .send({ email: 'beto@demo.com' });
      expect(res.status).toBe(200);
    }
    expect(
      (
        await request(server)
          .post('/auth/forgot-password')
          .send({ email: 'beto@demo.com' })
      ).status,
    ).toBe(429);
    expect(resetLinks).toHaveLength(3);

    const oldToken = new URL(resetLinks[0]).searchParams.get('token');
    const token = new URL(resetLinks[2]).searchParams.get('token');

    // Only the newest link is valid.
    expect(
      (
        await request(server)
          .post('/auth/reset-password')
          .send({ token: oldToken, password: 'Nueva1234' })
      ).status,
    ).toBe(400);

    const reset = await request(server)
      .post('/auth/reset-password')
      .send({ token, password: 'Nueva1234' });
    expect(reset.status).toBe(200);

    const reuse = await request(server)
      .post('/auth/reset-password')
      .send({ token, password: 'Otra12345' });
    expect(reuse.status).toBe(400);

    // Reset revoked Beto's existing session.
    expect((await beto.post('/auth/refresh')).status).toBe(401);

    const login = await beto
      .post('/auth/login')
      .send({ email: 'beto@demo.com', password: 'Nueva1234' });
    expect(login.status).toBe(200);
    state.betoToken = login.body.data.accessToken;
  });

  it('changes password and revokes only the other sessions (HU-05)', async () => {
    const otherDevice = request.agent(server);
    expect(
      (
        await otherDevice
          .post('/auth/login')
          .send({ email: 'beto@demo.com', password: 'Nueva1234' })
      ).status,
    ).toBe(200);

    const wrong = await request(server)
      .patch('/auth/change-password')
      .set('Authorization', `Bearer ${state.betoToken}`)
      .send({ currentPassword: 'Mala1234', newPassword: 'Cambio1234' });
    expect(wrong.status).toBe(400);

    const res = await request(server)
      .patch('/auth/change-password')
      .set('Authorization', `Bearer ${state.betoToken}`)
      .send({ currentPassword: 'Nueva1234', newPassword: 'Cambio1234' });
    expect(res.status).toBe(200);

    expect((await otherDevice.post('/auth/refresh')).status).toBe(401);
    expect((await beto.post('/auth/refresh')).status).toBe(200);
  });

  it('logs out by revoking the session and clearing the cookie', async () => {
    const res = await beto.post('/auth/logout');
    expect(res.status).toBe(204);
    expect(res.headers['set-cookie']?.[0]).toMatch(/biocost_rt=;/);
    expect((await beto.post('/auth/refresh')).status).toBe(401);
  });
});
