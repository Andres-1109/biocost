import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { FishStockService } from '../src/modules/fish-stock/fish-stock.service.js';
import { InventoryService } from '../src/modules/inventory/inventory.service.js';

/**
 * Stage 6 verification on a real Postgres (biocost_test): deduplicated
 * catalogs, FIFO consumption (oldest lot first, spanning lots, shortfall),
 * manual adjustments that never touch money, low-stock alerts, price history,
 * fish stock that can never go negative, and concurrency on both.
 *
 * Purchase lots are opened through InventoryService.addPurchaseLot — the same
 * call Stage 7's purchase transaction will make — because purchases have no
 * HTTP endpoint until then.
 */

const PASSWORD = 'Demo1234';

describe('Catalogs, inventory & fish stock (e2e)', () => {
  let app: INestApplication<App>;
  let server: App;
  let ds: DataSource;
  const s: Record<string, string> = {};
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  const api = (token: string) => ({
    get: (path: string) => request(server).get(path).set(auth(token)),
    post: (path: string, body?: object) =>
      request(server).post(path).set(auth(token)).send(body),
    patch: (path: string, body?: object) =>
      request(server).patch(path).set(auth(token)).send(body),
  });

  async function register(email: string, companyName: string) {
    const res = await request(server)
      .post('/auth/register')
      .send({ name: 'Admin', email, password: PASSWORD, companyName });
    expect(res.status).toBe(201);
    return {
      token: res.body.data.accessToken as string,
      companyId: res.body.data.membership.companyId as string,
    };
  }

  /** Opens a purchase lot exactly as Stage 7's purchase flow will. */
  const addLot = (
    insumoId: string,
    cantidad: string,
    precioUnitario: string,
    fechaCompra: string,
    companyId = s.companyA,
    proveedorId = s.proveedor,
  ) =>
    ds.transaction((manager) =>
      app.get(InventoryService).addPurchaseLot(manager, {
        companyId,
        insumoId,
        proveedorId,
        cantidad,
        precioUnitario,
        fechaCompra,
      }),
    );

  const lotsOf = async (insumoId: string) =>
    (
      await ds.query(
        `SELECT id, "fechaCompra"::text AS fecha, "cantidadRestante"::text AS restante
           FROM lotes_inventario WHERE "insumoId" = $1
          ORDER BY "fechaCompra", "createdAt"`,
        [insumoId],
      )
    ).map((r: { fecha: string; restante: string }) => [r.fecha, r.restante]);

  const stockOf = async (insumoId: string) =>
    (
      await ds.query(
        `SELECT stock::text AS stock FROM inventarios WHERE "insumoId" = $1`,
        [insumoId],
      )
    )[0].stock as string;

  const moneySnapshot = async () =>
    ds.query(`SELECT
        (SELECT COALESCE(SUM("costoCalculado"), 0)::text FROM consumos_inventario) AS consumos,
        (SELECT COUNT(*)::int FROM consumos_inventario) AS "consumoCount",
        (SELECT COUNT(*)::int FROM lotes_inventario) AS "loteCount",
        (SELECT json_agg(json_build_object('id', id, 'restante', "cantidadRestante"::text) ORDER BY id) FROM lotes_inventario) AS lotes,
        (SELECT json_agg(json_build_object('id', id, 'ingresos', "totalIngresos", 'egresos', "totalEgresos", 'utilidad', "utilidadNeta", 'margen', margen) ORDER BY id) FROM cycles) AS cycles`);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    server = app.getHttpServer();
    ds = app.get(DataSource);

    const a = await register('ana@inv.test', 'Empresa A');
    const b = await register('beto@inv.test', 'Empresa B');
    Object.assign(s, {
      tokenA: a.token,
      companyA: a.companyId,
      tokenB: b.token,
      companyB: b.companyId,
    });

    await api(s.tokenA).post('/memberships', {
      email: 'op@inv.test',
      name: 'Olga Op',
      password: PASSWORD,
    });
    s.tokenOp = (
      await request(server)
        .post('/auth/login')
        .send({ email: 'op@inv.test', password: PASSWORD })
    ).body.data.accessToken;

    const farm = await api(s.tokenA).post('/farms', {
      name: 'Estanque 1',
      location: 'Tasajera',
    });
    s.farm = farm.body.data.id;
    const cycle = await api(s.tokenA).post('/cycles', {
      farmId: s.farm,
      name: 'Ciclo activo',
      fechaSiembra: '2026-01-01',
    });
    s.cycle = cycle.body.data.id;
    const closed = await api(s.tokenA).post('/cycles', {
      farmId: s.farm,
      name: 'Ciclo cerrado',
      fechaSiembra: '2026-01-01',
    });
    s.closedCycle = closed.body.data.id;
    await api(s.tokenA).patch(`/cycles/${s.closedCycle}/close`, {
      fechaCosecha: '2026-02-01',
    });

    const farmB = await api(s.tokenB).post('/farms', {
      name: 'Estanque B',
      location: 'x',
    });
    s.cycleB = (
      await api(s.tokenB).post('/cycles', {
        farmId: farmB.body.data.id,
        name: 'Ciclo B',
        fechaSiembra: '2026-01-01',
      })
    ).body.data.id;
  });

  afterAll(async () => {
    await app.close();
  });

  // ---------------------------------------------------------------------
  describe('deduplicated catalogs', () => {
    it('creates a proveedor and rejects near-duplicate names', async () => {
      const res = await api(s.tokenA).post('/proveedores', {
        nombre: '  Agro   Insumos del Caribe ',
        personaContacto: 'Juan',
        telefono: '+57 300 000 0000',
      });
      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({
        nombre: 'Agro Insumos del Caribe',
        nombreNormalizado: 'agro insumos del caribe',
        isActive: true,
      });
      s.proveedor = res.body.data.id;

      for (const nombre of [
        'agro insumos del caribe',
        'AGRO-INSUMOS DEL CARIBE',
        'Agró  Insumos  del Caribe',
      ]) {
        const dup = await api(s.tokenA).post('/proveedores', { nombre });
        expect(dup.status).toBe(409);
        expect(dup.body.message).toMatch(
          /Ya existe el proveedor «Agro Insumos del Caribe»/,
        );
      }

      // Another company may use the same name.
      expect(
        (
          await api(s.tokenB).post('/proveedores', {
            nombre: 'Agro Insumos del Caribe',
          })
        ).status,
      ).toBe(201);
    });

    it('creates insumos with their inventory row at 0', async () => {
      const res = await api(s.tokenA).post('/insumos', {
        nombre: 'Concentrado 40% Proteína',
        categoriaPadre: 'ALIMENTO',
        unidadMedidaDefault: 'kg',
        umbralAlerta: 10,
      });
      expect(res.status).toBe(201);
      s.insumo = res.body.data.id;
      expect(await stockOf(s.insumo)).toBe('0.000');

      const dup = await api(s.tokenA).post('/insumos', {
        nombre: 'concentrado 40 proteina',
        categoriaPadre: 'ALIMENTO',
        unidadMedidaDefault: 'kg',
      });
      expect(dup.status).toBe(409);

      s.insumo2 = (
        await api(s.tokenA).post('/insumos', {
          nombre: 'Concentrado 32% Proteína',
          categoriaPadre: 'ALIMENTO',
          unidadMedidaDefault: 'kg',
        })
      ).body.data.id;
      s.cal = (
        await api(s.tokenA).post('/insumos', {
          nombre: 'Cal agrícola',
          categoriaPadre: 'QUIMICO',
          unidadMedidaDefault: 'bulto',
        })
      ).body.data.id;
    });

    it('search matches typos, prefixes and near-duplicates, exact first', async () => {
      const typo = await api(s.tokenA).get('/insumos/search?q=concentrdo');
      expect(typo.status).toBe(200);
      expect(
        typo.body.data.results.map((r: { nombre: string }) => r.nombre),
      ).toEqual(
        expect.arrayContaining([
          'Concentrado 40% Proteína',
          'Concentrado 32% Proteína',
        ]),
      );
      expect(typo.body.data.exactMatch).toBeNull();

      const exact = await api(s.tokenA).get(
        `/insumos/search?q=${encodeURIComponent('CONCENTRADO 40% proteina')}`,
      );
      expect(exact.body.data.results[0].id).toBe(s.insumo);
      expect(exact.body.data.exactMatch.id).toBe(s.insumo);
      expect(exact.body.data.results[0].similitud).toBe(1);

      const prefix = await api(s.tokenA).get('/insumos/search?q=cal');
      expect(prefix.body.data.results[0].nombre).toBe('Cal agrícola');

      const byCategory = await api(s.tokenA).get(
        '/insumos/search?q=a&categoriaPadre=QUIMICO',
      );
      expect(
        byCategory.body.data.results.map((r: { id: string }) => r.id),
      ).toEqual([s.cal]);

      // Company isolation.
      const other = await api(s.tokenB).get('/insumos/search?q=concentrado');
      expect(other.body.data.results).toHaveLength(0);

      // Empty query lists active items alphabetically.
      const all = await api(s.tokenA).get('/insumos/search');
      expect(all.body.data.results).toHaveLength(3);
    });

    it('treats LIKE wildcards in the query literally', async () => {
      const res = await api(s.tokenA).get(
        `/insumos/search?q=${encodeURIComponent('%')}`,
      );
      expect(res.status).toBe(200);
    });

    it('tipos de servicio are unique per category', async () => {
      const a = await api(s.tokenA).post('/tipos-servicio', {
        nombre: 'Apretar malla',
        categoriaPadre: 'MANO_DE_OBRA',
      });
      expect(a.status).toBe(201);
      s.tipo = a.body.data.id;
      expect(
        (
          await api(s.tokenA).post('/tipos-servicio', {
            nombre: 'apretar  malla',
            categoriaPadre: 'MANO_DE_OBRA',
          })
        ).status,
      ).toBe(409);
      expect(
        (
          await api(s.tokenA).post('/tipos-servicio', {
            nombre: 'Apretar malla',
            categoriaPadre: 'MANTENIMIENTO',
          })
        ).status,
      ).toBe(201);
      const filtered = await api(s.tokenA).get(
        '/tipos-servicio/search?q=malla&categoriaPadre=MANTENIMIENTO',
      );
      expect(filtered.body.data.results).toHaveLength(1);
      expect(
        (
          await api(s.tokenA).post('/tipos-servicio', {
            nombre: 'X',
            categoriaPadre: 'OTRO',
          })
        ).status,
      ).toBe(400);
    });

    it('edit, deactivate and reactivate: admin only, dedup enforced', async () => {
      const esp = await api(s.tokenOp).post('/especies', {
        nombre: 'Mojarra roja',
      });
      expect(esp.status).toBe(201); // operators may create (inline creation)
      s.especie = esp.body.data.id;
      s.tilapia = (
        await api(s.tokenA).post('/especies', { nombre: 'Tilapia' })
      ).body.data.id;

      expect(
        (await api(s.tokenOp).patch(`/especies/${s.especie}/deactivate`))
          .status,
      ).toBe(403);
      expect(
        (await api(s.tokenOp).patch(`/especies/${s.especie}`, { nombre: 'X' }))
          .status,
      ).toBe(403);

      const rename = await api(s.tokenA).patch(`/especies/${s.tilapia}`, {
        nombre: 'MOJARRA  roja',
      });
      expect(rename.status).toBe(409);

      const off = await api(s.tokenA).patch(
        `/especies/${s.tilapia}/deactivate`,
      );
      expect(off.body.data.isActive).toBe(false);
      // Hidden from search, but reported as exact match so the UI won't
      // offer to create a duplicate.
      const search = await api(s.tokenA).get('/especies/search?q=tilapia');
      expect(search.body.data.results).toHaveLength(0);
      expect(search.body.data.exactMatch).toMatchObject({
        id: s.tilapia,
        isActive: false,
      });
      const recreate = await api(s.tokenA).post('/especies', {
        nombre: 'tilapia',
      });
      expect(recreate.status).toBe(409);
      expect(recreate.body.message).toMatch(/desactivado/);

      const on = await api(s.tokenA).patch(`/especies/${s.tilapia}/activate`);
      expect(on.body.data.isActive).toBe(true);

      // Lists include inactive only on request.
      await api(s.tokenA).patch(`/especies/${s.tilapia}/deactivate`);
      expect((await api(s.tokenA).get('/especies')).body.data).toHaveLength(1);
      expect(
        (await api(s.tokenA).get('/especies?includeInactive=true')).body.data,
      ).toHaveLength(2);
      await api(s.tokenA).patch(`/especies/${s.tilapia}/activate`);
    });

    it('isolates catalogs per company', async () => {
      expect((await api(s.tokenB).get(`/insumos/${s.insumo}`)).status).toBe(
        404,
      );
      expect(
        (await api(s.tokenB).patch(`/insumos/${s.insumo}/deactivate`)).status,
      ).toBe(404);
      expect((await api(s.tokenB).get(`/especies/${s.especie}`)).status).toBe(
        404,
      );
    });

    it('price history for especies / tipos de servicio is empty without transactions', async () => {
      const esp = await api(s.tokenA).get(
        `/especies/${s.especie}/price-history`,
      );
      expect(esp.body.data).toMatchObject({ available: true, entries: [] });
      const tipo = await api(s.tokenA).get(
        `/tipos-servicio/${s.tipo}/price-history`,
      );
      expect(tipo.body.data).toMatchObject({ available: true, entries: [] });
      expect(
        (await api(s.tokenOp).get(`/especies/${s.especie}/price-history`))
          .status,
      ).toBe(403);
    });
  });

  // ---------------------------------------------------------------------
  describe('FIFO consumption (HU-22)', () => {
    beforeAll(async () => {
      // Created out of date order on purpose: FIFO must follow fechaCompra,
      // not insertion order.
      await addLot(s.insumo, '5', '55000', '2026-03-10'); // newest
      await addLot(s.insumo, '10', '60000', '2026-01-10'); // oldest
      await addLot(s.insumo, '20', '50000', '2026-02-10'); // middle
    });

    const consume = (body: object, token = s.tokenA, cycle = s.cycle) =>
      api(token).post(`/cycles/${cycle}/consumo-insumo`, body);

    it('purchases add to stock (35 kg in three lots)', async () => {
      expect(await stockOf(s.insumo)).toBe('35.000');
      expect(await lotsOf(s.insumo)).toEqual([
        ['2026-01-10', '10.000'],
        ['2026-02-10', '20.000'],
        ['2026-03-10', '5.000'],
      ]);
    });

    it('draws from the OLDEST lot first', async () => {
      const res = await consume({
        insumoId: s.insumo,
        cantidad: 4,
        fecha: '2026-03-15',
      });
      expect(res.status).toBe(201);
      const { consumo, advertencias, stockResultante } = res.body.data;
      expect(consumo.loteBreakdown).toEqual([
        expect.objectContaining({
          cantidad: 4,
          precioUnitario: 60000,
          costo: 240000,
          faltante: false,
        }),
      ]);
      expect(consumo.costoCalculado).toBe(240000);
      expect(advertencias).toEqual([]);
      expect(stockResultante).toBe(31);
      expect(await lotsOf(s.insumo)).toEqual([
        ['2026-01-10', '6.000'],
        ['2026-02-10', '20.000'],
        ['2026-03-10', '5.000'],
      ]);
    });

    it('spans several lots when the oldest does not cover the quantity', async () => {
      // 6 @ 60.000 + 20 @ 50.000 + 4 @ 55.000 = 360.000 + 1.000.000 + 220.000
      const res = await consume({
        insumoId: s.insumo,
        cantidad: 30,
        fecha: '2026-03-20',
      });
      expect(res.status).toBe(201);
      const { consumo } = res.body.data;
      expect(
        consumo.loteBreakdown.map(
          (d: { cantidad: number; precioUnitario: number }) => [
            d.cantidad,
            d.precioUnitario,
          ],
        ),
      ).toEqual([
        [6, 60000],
        [20, 50000],
        [4, 55000],
      ]);
      expect(consumo.costoCalculado).toBe(1580000);
      expect(await lotsOf(s.insumo)).toEqual([
        ['2026-01-10', '0.000'],
        ['2026-02-10', '0.000'],
        ['2026-03-10', '1.000'],
      ]);
      expect(await stockOf(s.insumo)).toBe('1.000');
    });

    it('allows running out with warnings, costing the shortfall at the latest lot price', async () => {
      const res = await consume({ insumoId: s.insumo, cantidad: 3 });
      expect(res.status).toBe(201);
      const { consumo, advertencias, stockResultante } = res.body.data;
      expect(consumo.loteBreakdown).toEqual([
        expect.objectContaining({
          cantidad: 1,
          precioUnitario: 55000,
          faltante: false,
        }),
        expect.objectContaining({
          cantidad: 2,
          precioUnitario: 55000,
          costo: 110000,
          faltante: true,
        }),
      ]);
      expect(consumo.costoCalculado).toBe(165000);
      expect(stockResultante).toBe(-2);
      expect(advertencias.map((w: { codigo: string }) => w.codigo)).toEqual([
        'STOCK_NEGATIVO',
        'SIN_LOTES_SUFICIENTES',
      ]);
    });

    it('costs at $0 with an extra warning when the insumo was never bought', async () => {
      const res = await consume({ insumoId: s.cal, cantidad: 1.5 });
      expect(res.status).toBe(201);
      expect(res.body.data.consumo.costoCalculado).toBe(0);
      expect(
        res.body.data.advertencias.map((w: { codigo: string }) => w.codigo),
      ).toEqual([
        'STOCK_NEGATIVO',
        'SIN_LOTES_SUFICIENTES',
        'SIN_PRECIO_REFERENCIA',
      ]);
    });

    it('stores a breakdown that adds up to the stored cost', async () => {
      const rows = await ds.query(
        `SELECT "costoCalculado"::text AS costo, "loteBreakdown" AS breakdown FROM consumos_inventario`,
      );
      for (const row of rows) {
        const sum = row.breakdown.reduce(
          (acc: number, d: { costo: string }) =>
            acc + Math.round(Number(d.costo) * 100),
          0,
        );
        expect(sum).toBe(Math.round(Number(row.costo) * 100));
      }
    });

    it('never over-draws a lot under concurrent consumption', async () => {
      // Fresh insumo with one 10 kg lot; two simultaneous 6 kg consumptions.
      const ins = await api(s.tokenA).post('/insumos', {
        nombre: 'Concentrado 24% Proteína',
        categoriaPadre: 'ALIMENTO',
        unidadMedidaDefault: 'kg',
      });
      const id = ins.body.data.id;
      await addLot(id, '10', '1000', '2026-03-01');

      const results = await Promise.all([
        consume({ insumoId: id, cantidad: 6 }),
        consume({ insumoId: id, cantidad: 6 }, s.tokenOp),
      ]);
      expect(results.map((r) => r.status)).toEqual([201, 201]);

      const fromLot = results
        .flatMap((r) => r.body.data.consumo.loteBreakdown)
        .filter((d: { faltante: boolean }) => !d.faltante)
        .reduce((sum: number, d: { cantidad: number }) => sum + d.cantidad, 0);
      expect(fromLot).toBe(10); // exactly the lot, never 12
      expect(await lotsOf(id)).toEqual([['2026-03-01', '0.000']]);
      expect(await stockOf(id)).toBe('-2.000');
    });

    it('rejects closed cycles, other companies, inactive insumos and bad input', async () => {
      const closed = await consume(
        { insumoId: s.insumo, cantidad: 1 },
        s.tokenA,
        s.closedCycle,
      );
      expect(closed.status).toBe(409);
      expect(closed.body.message).toMatch(/cerrado/);

      expect(
        (await consume({ insumoId: s.insumo, cantidad: 1 }, s.tokenB, s.cycle))
          .status,
      ).toBe(404);
      expect(
        (await consume({ insumoId: s.insumo, cantidad: 1 }, s.tokenB, s.cycleB))
          .status,
      ).toBe(404);

      const inactive = await api(s.tokenA).post('/insumos', {
        nombre: 'Obsoleto',
        categoriaPadre: 'QUIMICO',
        unidadMedidaDefault: 'l',
      });
      await api(s.tokenA).patch(`/insumos/${inactive.body.data.id}/deactivate`);
      expect(
        (await consume({ insumoId: inactive.body.data.id, cantidad: 1 }))
          .status,
      ).toBe(409);

      for (const body of [
        { insumoId: s.insumo, cantidad: 0 },
        { insumoId: s.insumo, cantidad: -1 },
        { insumoId: s.insumo, cantidad: 1.2345 },
        { insumoId: s.insumo, cantidad: 1, fecha: '2099-01-01' },
        { insumoId: s.insumo, cantidad: 1, fecha: '2025-12-31' },
        { insumoId: s.insumo, cantidad: 1, monto: 5000 },
        { insumoId: 'x', cantidad: 1 },
      ]) {
        expect((await consume(body)).status).toBe(400);
      }
    });

    it('is idempotent by offlineUuid: a resend never draws the stock twice (HU-30)', async () => {
      const ins = await api(s.tokenA).post('/insumos', {
        nombre: 'Cal Agrícola Offline',
        categoriaPadre: 'QUIMICO',
        unidadMedidaDefault: 'kg',
      });
      const id = ins.body.data.id;
      await addLot(id, '10', '2000', '2026-03-01');
      const offlineUuid = randomUUID();
      const body = { insumoId: id, cantidad: 3, offlineUuid };

      const first = await consume(body, s.tokenOp);
      expect(first.status).toBe(201);
      expect(first.body.data.replayed).toBe(false);

      // Lost response + queue resend, and two resends racing each other.
      const again = [
        await consume(body, s.tokenOp),
        ...(await Promise.all([
          consume(body, s.tokenOp),
          consume(body, s.tokenOp),
        ])),
      ];
      for (const res of again) {
        expect(res.status).toBe(201);
        expect(res.body.data.replayed).toBe(true);
        expect(res.body.data.consumo.id).toBe(first.body.data.consumo.id);
        expect(res.body.data.stockResultante).toBe(7);
      }
      expect(await stockOf(id)).toBe('7.000');
      expect(await lotsOf(id)).toEqual([['2026-03-01', '7.000']]);

      // The key belongs to that consumption: reusing it elsewhere is refused.
      const other = await consume(body, s.tokenOp, s.closedCycle);
      expect(other.status).toBe(409);
      expect(other.body.message).toMatch(/otro ciclo/);
      expect((await consume({ ...body, offlineUuid: 'x' })).status).toBe(400);
    });

    it('lists the cycle consumptions with who registered them', async () => {
      const res = await api(s.tokenOp).get(`/cycles/${s.cycle}/consumo-insumo`);
      expect(res.status).toBe(200);
      expect(res.body.data.length).toBeGreaterThanOrEqual(4);
      expect(
        res.body.data.some(
          (c: { registradoPor: string }) => c.registradoPor === 'Olga Op',
        ),
      ).toBe(true);
    });
  });

  // ---------------------------------------------------------------------
  describe('manual adjustment (HU-21)', () => {
    it('moves stock only and never touches any financial figure', async () => {
      const before = await moneySnapshot();
      const stockBefore = await stockOf(s.insumo);

      const res = await api(s.tokenA).post(`/insumos/${s.insumo}/adjust`, {
        cantidad: 12.5,
        motivo: 'Conteo físico: había un bulto sin registrar',
      });
      expect(res.status).toBe(201);
      expect(res.body.data.stockResultante).toBe(Number(stockBefore) + 12.5);

      const neg = await api(s.tokenA).post(`/insumos/${s.insumo}/adjust`, {
        cantidad: -0.5,
        motivo: 'Merma por humedad',
      });
      expect(neg.status).toBe(201);

      // No lot created or modified, no consumption, no cycle total changed.
      expect(await moneySnapshot()).toEqual(before);

      const audit = await ds.query(
        `SELECT action, "newValue"->>'motivo' AS motivo FROM audit_logs WHERE "entityName" = 'Inventario' ORDER BY timestamp`,
      );
      expect(audit.map((a: { action: string }) => a.action)).toEqual([
        'ADJUST',
        'ADJUST',
      ]);
      expect(audit[0].motivo).toBe(
        'Conteo físico: había un bulto sin registrar',
      );
    });

    it('requires a motivo, a non-zero amount, admin role, and cannot go below zero', async () => {
      const adjust = (body: object, token = s.tokenA) =>
        api(token).post(`/insumos/${s.insumo}/adjust`, body);
      expect((await adjust({ cantidad: 1 })).status).toBe(400);
      expect((await adjust({ cantidad: 1, motivo: '   ' })).status).toBe(400);
      expect((await adjust({ cantidad: 0, motivo: 'x' })).status).toBe(400);
      expect(
        (await adjust({ cantidad: 1, motivo: 'x', fecha: '2099-01-01' }))
          .status,
      ).toBe(400);
      expect(
        (await adjust({ cantidad: 1, motivo: 'x' }, s.tokenOp)).status,
      ).toBe(403);
      expect(
        (
          await api(s.tokenB).post(`/insumos/${s.insumo}/adjust`, {
            cantidad: 1,
            motivo: 'x',
          })
        ).status,
      ).toBe(404);

      const stock = Number(await stockOf(s.insumo));
      const tooMuch = await adjust({ cantidad: -(stock + 1), motivo: 'Error' });
      expect(tooMuch.status).toBe(400);
      expect(tooMuch.body.message).toMatch(/dejaría el stock/);
      expect(Number(await stockOf(s.insumo))).toBe(stock);
    });

    it('shows purchases, consumptions and adjustments as distinct movements', async () => {
      const res = await api(s.tokenA).get(`/insumos/${s.insumo}/movimientos`);
      const tipos = new Set(res.body.data.map((m: { tipo: string }) => m.tipo));
      expect(tipos).toEqual(new Set(['COMPRA', 'CONSUMO', 'AJUSTE']));
      const ajuste = res.body.data.find(
        (m: { tipo: string }) => m.tipo === 'AJUSTE',
      );
      expect(ajuste.costo).toBeNull();
      expect(ajuste.precioUnitario).toBeNull();
      const consumo = res.body.data.find(
        (m: { tipo: string }) => m.tipo === 'CONSUMO',
      );
      expect(consumo.cantidad).toBeLessThan(0);
    });
  });

  // ---------------------------------------------------------------------
  describe('low stock & price history', () => {
    it('flags insumos below their threshold and filters by it', async () => {
      // Concentrado 40%: threshold 10; stock is 10.0 → not below.
      await api(s.tokenA).patch(`/insumos/${s.insumo}`, { umbralAlerta: 10 });
      let level = (await api(s.tokenA).get('/inventario')).body.data.find(
        (l: { insumoId: string }) => l.insumoId === s.insumo,
      );
      expect(level.stock).toBe(10);
      expect(level.bajoStock).toBe(false);

      await api(s.tokenA).patch(`/insumos/${s.insumo}`, {
        umbralAlerta: 10.001,
      });
      level = (await api(s.tokenA).get('/inventario')).body.data.find(
        (l: { insumoId: string }) => l.insumoId === s.insumo,
      );
      expect(level.bajoStock).toBe(true);

      const onlyLow = await api(s.tokenOp).get(
        '/inventario?soloBajoStock=true',
      );
      expect(
        onlyLow.body.data.map((l: { insumoId: string }) => l.insumoId),
      ).toContain(s.insumo);
      expect(
        onlyLow.body.data.every((l: { bajoStock: boolean }) => l.bajoStock),
      ).toBe(true);

      await api(s.tokenA).patch(`/insumos/${s.insumo}`, { umbralAlerta: null });
      level = (await api(s.tokenA).get('/inventario')).body.data.find(
        (l: { insumoId: string }) => l.insumoId === s.insumo,
      );
      expect(level.umbralAlerta).toBeNull();
      expect(level.bajoStock).toBe(false);

      expect((await api(s.tokenB).get('/inventario')).body.data).toHaveLength(
        0,
      );
    });

    it('lists the insumo price history by purchase date (admin only)', async () => {
      const res = await api(s.tokenA).get(`/insumos/${s.insumo}/price-history`);
      expect(res.body.data.available).toBe(true);
      expect(
        res.body.data.entries.map(
          (e: {
            fechaCompra: string;
            precioUnitario: number;
            proveedorNombre: string;
          }) => [e.fechaCompra, e.precioUnitario, e.proveedorNombre],
        ),
      ).toEqual([
        ['2026-01-10', 60000, 'Agro Insumos del Caribe'],
        ['2026-02-10', 50000, 'Agro Insumos del Caribe'],
        ['2026-03-10', 55000, 'Agro Insumos del Caribe'],
      ]);
      expect(
        (await api(s.tokenOp).get(`/insumos/${s.insumo}/price-history`)).status,
      ).toBe(403);
    });
  });

  // ---------------------------------------------------------------------
  describe('fish stock & mortality (HU-36, HU-37)', () => {
    const loss = (body: object, token = s.tokenA, cycle = s.cycle) =>
      api(token).post(`/cycles/${cycle}/perdida-pez`, body);

    beforeAll(async () => {
      // Stage 7's ALEVINOS purchase will call exactly this.
      await ds.transaction((m) =>
        app.get(FishStockService).increment(m, s.cycle, s.especie, 1000),
      );
    });

    it('reads the live count per species', async () => {
      const res = await api(s.tokenOp).get(`/cycles/${s.cycle}/peces`);
      expect(res.status).toBe(200);
      expect(res.body.data.existencias).toEqual([
        {
          especieId: s.especie,
          especieNombre: 'Mojarra roja',
          cantidadActual: 1000,
          perdidasTotales: 0,
        },
      ]);
      expect(res.body.data.total).toBe(1000);
    });

    it('records a loss, decrementing the count, with an audit entry', async () => {
      const res = await loss(
        {
          especieId: s.especie,
          cantidad: 100,
          motivo: 'Baja de oxígeno en la madrugada',
          fecha: '2026-03-01',
        },
        s.tokenOp,
      );
      expect(res.status).toBe(201);
      expect(res.body.data.cantidadResultante).toBe(900);

      const audit = await ds.query(
        `SELECT action, "previousValue"->>'cantidadActual' AS antes, "newValue"->>'cantidadActual' AS despues
           FROM audit_logs WHERE "entityName" = 'ExistenciaPez'`,
      );
      expect(audit).toEqual([
        { action: 'ADJUST', antes: '1000', despues: '900' },
      ]);
    });

    it('REJECTS a loss larger than the stock — never goes negative', async () => {
      const res = await loss({
        especieId: s.especie,
        cantidad: 901,
        motivo: 'Error',
      });
      expect(res.status).toBe(409);
      expect(res.body.message).toBe(
        'El ciclo solo tiene 900 peces de «Mojarra roja»; no se pueden descontar 901.',
      );
      const stock = await api(s.tokenA).get(`/cycles/${s.cycle}/peces`);
      expect(stock.body.data.existencias[0].cantidadActual).toBe(900);

      const none = await loss({
        especieId: s.tilapia,
        cantidad: 1,
        motivo: 'x',
      });
      expect(none.status).toBe(409);
      expect(none.body.message).toMatch(/no tiene peces de «Tilapia»/);
    });

    it('allows exactly reaching zero', async () => {
      const ds2 = app.get(DataSource);
      await ds2.transaction((m) =>
        app.get(FishStockService).increment(m, s.cycle, s.tilapia, 5),
      );
      const res = await loss({
        especieId: s.tilapia,
        cantidad: 5,
        motivo: 'Depredación',
      });
      expect(res.body.data.cantidadResultante).toBe(0);
      expect(
        (await loss({ especieId: s.tilapia, cantidad: 1, motivo: 'x' })).status,
      ).toBe(409);
    });

    it('never goes negative under concurrent losses', async () => {
      // 900 left; two simultaneous 500-fish losses: only one can succeed.
      const results = await Promise.all([
        loss({ especieId: s.especie, cantidad: 500, motivo: 'A' }),
        loss({ especieId: s.especie, cantidad: 500, motivo: 'B' }, s.tokenOp),
      ]);
      expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
      const stock = await api(s.tokenA).get(`/cycles/${s.cycle}/peces`);
      expect(
        stock.body.data.existencias.find(
          (e: { especieId: string }) => e.especieId === s.especie,
        ).cantidadActual,
      ).toBe(400);
    });

    it('is protected by a database CHECK even if the application were bypassed', async () => {
      await expect(
        ds.query(
          `UPDATE existencias_peces SET "cantidadActual" = -1 WHERE "cycleId" = $1`,
          [s.cycle],
        ),
      ).rejects.toThrow(/check constraint/i);
    });

    it('validates input, cycle state and company', async () => {
      for (const body of [
        { especieId: s.especie, cantidad: 1 },
        { especieId: s.especie, cantidad: 1, motivo: '  ' },
        { especieId: s.especie, cantidad: 1.5, motivo: 'x' },
        { especieId: s.especie, cantidad: 0, motivo: 'x' },
        { especieId: s.especie, cantidad: 1, motivo: 'x', fecha: '2099-01-01' },
        { especieId: s.especie, cantidad: 1, motivo: 'x', fecha: '2025-12-01' },
      ]) {
        expect((await loss(body)).status).toBe(400);
      }
      expect(
        (
          await loss(
            { especieId: s.especie, cantidad: 1, motivo: 'x' },
            s.tokenA,
            s.closedCycle,
          )
        ).status,
      ).toBe(409);
      expect(
        (
          await loss(
            { especieId: s.especie, cantidad: 1, motivo: 'x' },
            s.tokenB,
          )
        ).status,
      ).toBe(404);
      expect((await api(s.tokenB).get(`/cycles/${s.cycle}/peces`)).status).toBe(
        404,
      );
    });

    it('lists the losses with totals per species', async () => {
      const losses = await api(s.tokenA).get(
        `/cycles/${s.cycle}/perdidas-peces`,
      );
      expect(losses.body.data.length).toBe(3);
      expect(
        losses.body.data.some(
          (l: { registradoPor: string }) => l.registradoPor === 'Olga Op',
        ),
      ).toBe(true);
      const stock = await api(s.tokenA).get(`/cycles/${s.cycle}/peces`);
      const mojarra = stock.body.data.existencias.find(
        (e: { especieId: string }) => e.especieId === s.especie,
      );
      expect(mojarra.perdidasTotales).toBe(600); // 100 + 500
    });
  });
});
