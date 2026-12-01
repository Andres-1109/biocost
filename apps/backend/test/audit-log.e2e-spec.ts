import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';

/**
 * Stage 10 (HU-32): the audit trail endpoint — admin only, scoped to the
 * active company, filterable, with before/after values.
 */
const PASSWORD = 'Demo1234';

interface Row {
  userId: string;
  userName: string;
  action: string;
  entityName: string;
  entityId: string;
  previousValue: Record<string, unknown> | null;
  newValue: Record<string, unknown> | null;
  timestamp: string;
}

describe('Audit log (e2e)', () => {
  let app: INestApplication<App>;
  let server: App;
  const s: Record<string, string> = {};
  const get = (token: string, path: string) =>
    request(server).get(path).set('Authorization', `Bearer ${token}`);
  const send = (
    token: string,
    method: 'post' | 'patch',
    path: string,
    body: object,
  ) =>
    request(server)
      [method](path)
      .set('Authorization', `Bearer ${token}`)
      .send(body);
  const audit = async (qs = '') => {
    const res = await get(s.tokenA, `/audit-log${qs}`);
    expect(res.status, JSON.stringify(res.body)).toBe(200);
    return res.body.data as {
      items: Row[];
      total: number;
      entityNames: string[];
    };
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    server = app.getHttpServer();

    const register = async (name: string, email: string, companyName: string) =>
      (
        await request(server)
          .post('/auth/register')
          .send({ name, email, password: PASSWORD, companyName })
      ).body.data;
    const a = await register('Ana', 'ana@audit.test', 'Empresa A');
    s.tokenA = a.accessToken;
    s.userA = a.user.id;
    s.tokenB = (
      await register('Beto', 'beto@audit.test', 'Empresa B')
    ).accessToken;

    await send(s.tokenA, 'post', '/memberships', {
      email: 'op@audit.test',
      name: 'Olga',
      password: PASSWORD,
    });
    s.tokenOp = (
      await request(server)
        .post('/auth/login')
        .send({ email: 'op@audit.test', password: PASSWORD })
    ).body.data.accessToken;

    s.farm = (
      await send(s.tokenA, 'post', '/farms', {
        name: 'Estanque',
        location: 'X',
      })
    ).body.data.id;
    await send(s.tokenA, 'patch', `/farms/${s.farm}`, {
      name: 'Estanque Norte',
    });
    s.cycle = (
      await send(s.tokenOp, 'post', '/cycles', {
        farmId: s.farm,
        name: 'Ciclo 1',
        fechaSiembra: '2026-01-01',
      })
    ).body.data.id;
    // Company B's activity must never show up for A.
    await send(s.tokenB, 'post', '/farms', { name: 'Finca B', location: 'Y' });
  });

  afterAll(async () => {
    await app.close();
  });

  it('lists only the active company, newest first, with who did it', async () => {
    const page = await audit();
    expect(page.items.length).toBe(page.total);
    expect(page.items.some((r) => r.newValue?.name === 'Finca B')).toBe(false);
    const times = page.items.map((r) => r.timestamp);
    expect([...times].sort().reverse()).toEqual(times);
    const cycle = page.items.find((r) => r.entityName === 'Cycle');
    expect(cycle).toMatchObject({ action: 'CREATE', userName: 'Olga' });
    expect(page.entityNames).toEqual(
      expect.arrayContaining(['Farm', 'Cycle', 'Membership']),
    );
  });

  it('shows before/after values of an update', async () => {
    const { items } = await audit(`?entityName=Farm&action=UPDATE`);
    expect(items).toHaveLength(1);
    expect(items[0].previousValue).toMatchObject({ name: 'Estanque' });
    expect(items[0].newValue).toMatchObject({ name: 'Estanque Norte' });
  });

  it('filters by user, entity, action, date range, and paginates', async () => {
    const byUser = await audit(`?userId=${s.userA}`);
    expect(byUser.items.every((r) => r.userId === s.userA)).toBe(true);
    expect(byUser.items.some((r) => r.entityName === 'Cycle')).toBe(false);

    const byEntity = await audit(`?entityId=${s.farm}`);
    expect(byEntity.items.map((r) => r.action).sort()).toEqual([
      'CREATE',
      'UPDATE',
    ]);

    const today = new Date().toLocaleDateString('en-CA', {
      timeZone: 'America/Bogota',
    });
    expect((await audit(`?from=${today}&to=${today}`)).total).toBe(
      (await audit()).total,
    );
    expect((await audit('?to=2020-01-01')).total).toBe(0);

    const first = await audit('?limit=1');
    expect(first.items).toHaveLength(1);
    expect(first.total).toBeGreaterThan(1);
    const second = await audit('?limit=1&offset=1');
    expect(second.items[0].timestamp <= first.items[0].timestamp).toBe(true);
  });

  it('is admin only and validates its filters', async () => {
    expect((await get(s.tokenOp, '/audit-log')).status).toBe(403);
    expect((await get(s.tokenA, '/audit-log?action=BORRAR')).status).toBe(400);
    expect(
      (await get(s.tokenA, '/audit-log?from=2026-03-01&to=2026-01-01')).status,
    ).toBe(400);
    expect((await get(s.tokenA, '/audit-log?limit=500')).status).toBe(400);
  });
});
