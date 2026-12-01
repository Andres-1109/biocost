import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { todayInAppTimeZone } from '../src/common/utils/dates.js';

/**
 * Stage 5 verification against a real Postgres (biocost_test): create cycle,
 * close it (stub), listing with filters and sorting, company isolation, and
 * the REAL farm deactivation guard now backed by the Cycle entity.
 */

const PASSWORD = 'Demo1234';

describe('Production cycles (e2e)', () => {
  let app: INestApplication<App>;
  let server: App;
  const s: Record<string, string> = {};
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });
  const today = todayInAppTimeZone();

  async function register(name: string, email: string, companyName: string) {
    const res = await request(server)
      .post('/auth/register')
      .send({ name, email, password: PASSWORD, companyName });
    expect(res.status).toBe(201);
    return res.body.data.accessToken as string;
  }

  const createFarm = async (token: string, name: string) => {
    const res = await request(server)
      .post('/farms')
      .set(auth(token))
      .send({ name, location: 'Tasajera' });
    expect(res.status).toBe(201);
    return res.body.data.id as string;
  };

  const createCycle = (token: string, body: object) =>
    request(server).post('/cycles').set(auth(token)).send(body);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    server = app.getHttpServer();

    s.tokenA = await register('Ana', 'ana@cycles.test', 'Empresa A');
    s.tokenB = await register('Beto', 'beto@cycles.test', 'Empresa B');
    s.farmA1 = await createFarm(s.tokenA, 'Estanque Norte');
    s.farmA2 = await createFarm(s.tokenA, 'Estanque Sur');
    s.farmB1 = await createFarm(s.tokenB, 'Estanque Norte');

    await request(server)
      .post('/memberships')
      .set(auth(s.tokenA))
      .send({ email: 'op@cycles.test', name: 'Olga Op', password: PASSWORD });
    const login = await request(server)
      .post('/auth/login')
      .send({ email: 'op@cycles.test', password: PASSWORD });
    s.tokenOp = login.body.data.accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('create (HU-11)', () => {
    it('creates an ACTIVO cycle with no financial snapshot', async () => {
      const res = await createCycle(s.tokenA, {
        farmId: s.farmA1,
        name: ' Ciclo 1 ',
        fechaSiembra: '2026-03-01',
      });
      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({
        farmId: s.farmA1,
        farmName: 'Estanque Norte',
        name: 'Ciclo 1',
        fechaSiembra: '2026-03-01',
        fechaCosecha: null,
        status: 'ACTIVO',
        totalIngresos: null,
        totalEgresos: null,
        utilidadNeta: null,
        margen: null,
        financialsPending: false,
      });
      s.cycleA1 = res.body.data.id;
    });

    it('lets several cycles be ACTIVO at once, in one farm and across farms', async () => {
      const second = await createCycle(s.tokenA, {
        farmId: s.farmA1,
        name: 'Ciclo 2',
        fechaSiembra: '2026-05-10',
      });
      const third = await createCycle(s.tokenA, {
        farmId: s.farmA2,
        name: 'Ciclo 1',
        fechaSiembra: '2026-04-15',
      });
      expect(second.status).toBe(201);
      expect(third.status).toBe(201);
      s.cycleA2 = second.body.data.id;
      s.cycleA3 = third.body.data.id;
    });

    it('allows operators to start a cycle', async () => {
      const res = await createCycle(s.tokenOp, {
        farmId: s.farmA2,
        name: 'Ciclo del operador',
        fechaSiembra: '2026-06-01',
      });
      expect(res.status).toBe(201);
      s.cycleOp = res.body.data.id;
    });

    it('validates input', async () => {
      const bad = async (body: object, status = 400) =>
        expect((await createCycle(s.tokenA, body)).status).toBe(status);
      const ok = { farmId: s.farmA1, name: 'X', fechaSiembra: '2026-03-01' };

      await bad({ ...ok, name: '   ' });
      await bad({ ...ok, fechaSiembra: '01/03/2026' });
      await bad({ ...ok, fechaSiembra: '2026-02-30' });
      await bad({ ...ok, fechaSiembra: undefined });
      await bad({ ...ok, farmId: 'not-a-uuid' });
      await bad({ ...ok, status: 'CERRADO' });
      await bad({ ...ok, companyId: s.farmA1 }, 403);
      expect((await request(server).post('/cycles').send(ok)).status).toBe(401);
    });

    it('rejects duplicate names within a farm (case-insensitive) but not across farms', async () => {
      const dup = await createCycle(s.tokenA, {
        farmId: s.farmA1,
        name: 'ciclo 1',
        fechaSiembra: '2026-07-01',
      });
      expect(dup.status).toBe(409);
      expect(dup.body.message).toMatch(/Ciclo 1/);

      const sameNameOtherFarm = await createCycle(s.tokenB, {
        farmId: s.farmB1,
        name: 'Ciclo 1',
        fechaSiembra: '2026-07-01',
      });
      expect(sameNameOtherFarm.status).toBe(201);
      s.cycleB1 = sameNameOtherFarm.body.data.id;
    });

    it("rejects another company's farm and deactivated farms", async () => {
      const foreign = await createCycle(s.tokenB, {
        farmId: s.farmA1,
        name: 'Robado',
        fechaSiembra: '2026-03-01',
      });
      expect(foreign.status).toBe(404);

      const spare = await createFarm(s.tokenA, 'Estanque Inactivo');
      expect(
        (
          await request(server)
            .patch(`/farms/${spare}/deactivate`)
            .set(auth(s.tokenA))
        ).status,
      ).toBe(200);
      const inactive = await createCycle(s.tokenA, {
        farmId: spare,
        name: 'Nuevo',
        fechaSiembra: '2026-03-01',
      });
      expect(inactive.status).toBe(409);
      expect(inactive.body.message).toMatch(/desactivada/);
    });
  });

  describe('list (HU-13)', () => {
    const list = (token: string, qs = '') =>
      request(server).get(`/cycles${qs}`).set(auth(token));
    const names = (res: request.Response) =>
      res.body.data.map((c: { name: string }) => c.name);

    it('lists only the active company, newest planting first by default', async () => {
      const res = await list(s.tokenA);
      expect(res.status).toBe(200);
      expect(res.body.data).toHaveLength(4);
      expect(
        res.body.data.map((c: { fechaSiembra: string }) => c.fechaSiembra),
      ).toEqual(['2026-06-01', '2026-05-10', '2026-04-15', '2026-03-01']);
      expect(res.body.data[0].farmName).toBeDefined();

      const other = await list(s.tokenB);
      expect(other.body.data).toHaveLength(1);
      expect(other.body.data[0].id).toBe(s.cycleB1);
    });

    it('filters by farm, status and planting date range', async () => {
      expect(names(await list(s.tokenA, `?farmId=${s.farmA2}`))).toEqual([
        'Ciclo del operador',
        'Ciclo 1',
      ]);
      expect(
        names(await list(s.tokenA, '?from=2026-04-01&to=2026-05-31')),
      ).toEqual(['Ciclo 2', 'Ciclo 1']);
      // Range bounds are inclusive.
      expect(
        names(await list(s.tokenA, '?from=2026-04-15&to=2026-04-15')),
      ).toEqual(['Ciclo 1']);
      expect((await list(s.tokenA, '?status=CERRADO')).body.data).toHaveLength(
        0,
      );
      expect(
        (await list(s.tokenA, `?farmId=${s.farmA1}&status=ACTIVO`)).body.data,
      ).toHaveLength(2);
    });

    it('sorts by whitelisted fields in both directions', async () => {
      expect(names(await list(s.tokenA, '?sortBy=name&order=asc'))).toEqual([
        'Ciclo 1',
        'Ciclo 1',
        'Ciclo 2',
        'Ciclo del operador',
      ]);
      expect(
        names(await list(s.tokenA, '?sortBy=fechaSiembra&order=asc')),
      ).toEqual(['Ciclo 1', 'Ciclo 1', 'Ciclo 2', 'Ciclo del operador']);
      const byFarm = await list(s.tokenA, '?sortBy=farm&order=desc');
      expect(
        byFarm.body.data.map((c: { farmName: string }) => c.farmName)[0],
      ).toBe('Estanque Sur');
    });

    it('rejects invalid query parameters and foreign scopes', async () => {
      expect((await list(s.tokenA, '?sortBy=passwordHash')).status).toBe(400);
      expect(
        (await list(s.tokenA, '?sortBy=name;DROP TABLE cycles')).status,
      ).toBe(400);
      expect((await list(s.tokenA, '?order=sideways')).status).toBe(400);
      expect((await list(s.tokenA, '?from=ayer')).status).toBe(400);
      expect((await list(s.tokenA, '?status=ABIERTO')).status).toBe(400);
      expect((await list(s.tokenA, `?companyId=${s.farmA1}`)).status).toBe(403);
      // Filtering by another company's farm just yields nothing.
      expect(
        (await list(s.tokenB, `?farmId=${s.farmA1}`)).body.data,
      ).toHaveLength(0);
    });

    it('reads one cycle; another company gets 404', async () => {
      const ok = await request(server)
        .get(`/cycles/${s.cycleA1}`)
        .set(auth(s.tokenA));
      expect(ok.body.data.name).toBe('Ciclo 1');
      expect(
        (await request(server).get(`/cycles/${s.cycleA1}`).set(auth(s.tokenB)))
          .status,
      ).toBe(404);
      expect(
        (await request(server).get('/cycles/xyz').set(auth(s.tokenA))).status,
      ).toBe(400);
    });
  });

  describe('close (HU-12)', () => {
    const close = (token: string, id: string, body: object = {}) =>
      request(server).patch(`/cycles/${id}/close`).set(auth(token)).send(body);

    it('is admin-only and company-scoped', async () => {
      expect((await close(s.tokenOp, s.cycleA2)).status).toBe(403);
      expect((await close(s.tokenB, s.cycleA2)).status).toBe(404);
      const still = await request(server)
        .get(`/cycles/${s.cycleA2}`)
        .set(auth(s.tokenA));
      expect(still.body.data.status).toBe('ACTIVO');
    });

    it('validates the harvest date', async () => {
      const before = await close(s.tokenA, s.cycleA2, {
        fechaCosecha: '2026-05-09',
      });
      expect(before.status).toBe(400);
      expect(before.body.message).toMatch(/anterior a la fecha de siembra/);

      const future = await close(s.tokenA, s.cycleA2, {
        fechaCosecha: '2099-01-01',
      });
      expect(future.status).toBe(400);
      expect(future.body.message).toMatch(/futuro/);

      expect(
        (await close(s.tokenA, s.cycleA2, { fechaCosecha: 'mañana' })).status,
      ).toBe(400);
      expect((await close(s.tokenA, s.cycleA2, { status: 'X' })).status).toBe(
        400,
      );
    });

    it('closes with status, harvest date and its financial snapshot', async () => {
      const res = await close(s.tokenA, s.cycleA1, {
        fechaCosecha: '2026-08-30',
      });
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({
        id: s.cycleA1,
        status: 'CERRADO',
        fechaCosecha: '2026-08-30',
        // No transactions or consumption: zero totals, margin undefined.
        totalIngresos: 0,
        totalEgresos: 0,
        utilidadNeta: 0,
        margen: null,
        financialsPending: false,
      });
    });

    it('defaults the harvest date to today (business time zone)', async () => {
      const res = await close(s.tokenA, s.cycleA2);
      expect(res.status).toBe(200);
      expect(res.body.data.fechaCosecha).toBe(today);
      s.closedToday = s.cycleA2;
    });

    it('is terminal: closing again is refused and nothing changes', async () => {
      const again = await close(s.tokenA, s.cycleA1, {
        fechaCosecha: '2026-09-15',
      });
      expect(again.status).toBe(409);
      expect(again.body.message).toBe('El ciclo ya está cerrado');

      const get = await request(server)
        .get(`/cycles/${s.cycleA1}`)
        .set(auth(s.tokenA));
      expect(get.body.data.fechaCosecha).toBe('2026-08-30');
      // There is no reopen endpoint.
      expect(
        (
          await request(server)
            .patch(`/cycles/${s.cycleA1}/reopen`)
            .set(auth(s.tokenA))
        ).status,
      ).toBe(404);
    });

    it('lists closed cycles with their snapshot and filters on status', async () => {
      const res = await request(server)
        .get('/cycles?status=CERRADO&sortBy=fechaCosecha&order=asc')
        .set(auth(s.tokenA));
      expect(res.body.data).toHaveLength(2);
      expect(
        res.body.data.every(
          (c: { financialsPending: boolean; totalIngresos: number | null }) =>
            !c.financialsPending && c.totalIngresos === 0,
        ),
      ).toBe(true);
    });

    it('writes an audit trail for create and close', async () => {
      const audit = await app
        .get(DataSource)
        .query(
          `SELECT action, "previousValue"->>'status' AS before, "newValue"->>'status' AS after FROM audit_logs WHERE "entityName" = 'Cycle' AND "entityId" = $1 ORDER BY timestamp`,
          [s.cycleA1],
        );
      expect(audit).toEqual([
        { action: 'CREATE', before: null, after: 'ACTIVO' },
        { action: 'UPDATE', before: 'ACTIVO', after: 'CERRADO' },
      ]);
    });

    it('lets only one of two simultaneous closes win', async () => {
      const results = await Promise.all([
        close(s.tokenA, s.cycleA3),
        close(s.tokenA, s.cycleA3),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    });
  });

  describe('farm deactivation guard (real, Cycle-backed)', () => {
    it('blocks deactivating a farm that still has an ACTIVO cycle', async () => {
      // Estanque Sur still has the operator's ACTIVO cycle.
      const res = await request(server)
        .patch(`/farms/${s.farmA2}/deactivate`)
        .set(auth(s.tokenA));
      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/Estanque Sur.*ciclo activo/);
      const farm = await request(server)
        .get(`/farms/${s.farmA2}`)
        .set(auth(s.tokenA));
      expect(farm.body.data.isActive).toBe(true);
    });

    it('allows it once every cycle of the farm is closed, keeping history', async () => {
      const closed = await request(server)
        .patch(`/cycles/${s.cycleOp}/close`)
        .set(auth(s.tokenA))
        .send({ fechaCosecha: today });
      expect(closed.status).toBe(200);

      const res = await request(server)
        .patch(`/farms/${s.farmA2}/deactivate`)
        .set(auth(s.tokenA));
      expect(res.status).toBe(200);
      expect(res.body.data.isActive).toBe(false);

      // Its cycles stay listed and readable.
      const list = await request(server)
        .get(`/cycles?farmId=${s.farmA2}`)
        .set(auth(s.tokenA));
      expect(list.body.data).toHaveLength(2);
    });

    it('farm A1 is free to deactivate only after its second cycle is closed', async () => {
      // cycleA1 and cycleA2 were closed above, so nothing active remains.
      const res = await request(server)
        .patch(`/farms/${s.farmA1}/deactivate`)
        .set(auth(s.tokenA));
      expect(res.status).toBe(200);
    });
  });
});
