import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';

/**
 * Stage 7 verification on a real Postgres (biocost_test): every category's
 * rules and side effects, admin-only edit/delete with exact reversal,
 * visibility rules, invoice keys, idempotency, price history, and the real
 * cycle-closing snapshot (FIFO consumption cost, never raw purchases).
 */

const PASSWORD = 'Demo1234';

describe('Transactions & cycle closing (e2e)', () => {
  let app: INestApplication<App>;
  let server: App;
  let ds: DataSource;
  const s: Record<string, string> = {};

  const api = (token: string) => ({
    get: (path: string) =>
      request(server).get(path).set('Authorization', `Bearer ${token}`),
    post: (path: string, body?: object) =>
      request(server)
        .post(path)
        .set('Authorization', `Bearer ${token}`)
        .send(body),
    patch: (path: string, body?: object) =>
      request(server)
        .patch(path)
        .set('Authorization', `Bearer ${token}`)
        .send(body),
    del: (path: string) =>
      request(server).delete(path).set('Authorization', `Bearer ${token}`),
  });
  const A = () => api(s.tokenA);

  const tx = (body: object, token = s.tokenA) =>
    api(token).post('/transactions', body);

  const fish = async (cycleId: string, especieId = s.mojarra) => {
    const res = await A().get(`/cycles/${cycleId}/peces`);
    return (
      res.body.data.existencias.find(
        (e: { especieId: string }) => e.especieId === especieId,
      )?.cantidadActual ?? 0
    );
  };
  const stock = async (insumoId: string) =>
    Number(
      (
        await ds.query(`SELECT stock FROM inventarios WHERE "insumoId" = $1`, [
          insumoId,
        ])
      )[0].stock,
    );

  async function register(email: string, companyName: string) {
    const res = await request(server)
      .post('/auth/register')
      .send({ name: 'Admin', email, password: PASSWORD, companyName });
    return {
      token: res.body.data.accessToken as string,
      companyId: res.body.data.membership.companyId as string,
    };
  }

  async function login(email: string) {
    return (
      await request(server)
        .post('/auth/login')
        .send({ email, password: PASSWORD })
    ).body.data.accessToken as string;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    server = app.getHttpServer();
    ds = app.get(DataSource);

    const a = await register('ana@tx.test', 'Empresa A');
    const b = await register('beto@tx.test', 'Empresa B');
    Object.assign(s, {
      tokenA: a.token,
      companyA: a.companyId,
      tokenB: b.token,
    });

    // Operator without dashboard access, and one with it.
    for (const [email, name] of [
      ['op@tx.test', 'Olga Op'],
      ['op2@tx.test', 'Pablo Op'],
    ]) {
      const m = await A().post('/memberships', {
        email,
        name,
        password: PASSWORD,
      });
      s[`m_${email}`] = m.body.data.id;
    }
    await A().patch(`/memberships/${s['m_op2@tx.test']}/dashboard-access`, {
      puedeVerDashboard: true,
    });
    s.tokenOp = await login('op@tx.test');
    s.tokenOp2 = await login('op2@tx.test');

    const farm = (await A().post('/farms', { name: 'Estanque', location: 'X' }))
      .body.data.id;
    const cycle = async (name: string) =>
      (
        await A().post('/cycles', {
          farmId: farm,
          name,
          fechaSiembra: '2026-01-01',
        })
      ).body.data.id;
    s.c1 = await cycle('Ciclo 1');
    s.c2 = await cycle('Ciclo 2');
    s.closed = await cycle('Ciclo cerrado');
    await A().patch(`/cycles/${s.closed}/close`, {
      fechaCosecha: '2026-02-01',
    });

    s.prov = (
      await A().post('/proveedores', { nombre: 'Agro Caribe' })
    ).body.data.id;
    s.prov2 = (
      await A().post('/proveedores', { nombre: 'Alevinos del Norte' })
    ).body.data.id;
    s.concentrado = (
      await A().post('/insumos', {
        nombre: 'Concentrado 40%',
        categoriaPadre: 'ALIMENTO',
        unidadMedidaDefault: 'kg',
      })
    ).body.data.id;
    s.cal = (
      await A().post('/insumos', {
        nombre: 'Cal',
        categoriaPadre: 'QUIMICO',
        unidadMedidaDefault: 'bulto',
      })
    ).body.data.id;
    s.mojarra = (
      await A().post('/especies', { nombre: 'Mojarra roja' })
    ).body.data.id;
    s.malla = (
      await A().post('/tipos-servicio', {
        nombre: 'Apretar malla',
        categoriaPadre: 'MANO_DE_OBRA',
      })
    ).body.data.id;
    s.aceite = (
      await A().post('/tipos-servicio', {
        nombre: 'Cambio de aceite',
        categoriaPadre: 'MANTENIMIENTO',
      })
    ).body.data.id;
  });

  afterAll(async () => {
    await app.close();
  });

  // -------------------------------------------------------------------------
  describe('insumo purchases: company stock, never a cycle (4.3)', () => {
    it('opens a lot and raises stock, with no cycle', async () => {
      const res = await tx({
        categoria: 'ALIMENTO_CONCENTRADO',
        insumoId: s.concentrado,
        proveedorId: s.prov,
        cantidad: 20,
        monto: 1_200_000,
        fecha: '2026-01-10',
      });
      expect(res.status).toBe(201);
      expect(res.body.data).toMatchObject({
        type: 'EGRESO',
        cycleId: null,
        unidad: 'kg',
        monto: 1_200_000,
        lote: {
          precioUnitario: 60_000,
          cantidadComprada: 20,
          cantidadRestante: 20,
        },
      });
      s.purchase1 = res.body.data.id;
      expect(await stock(s.concentrado)).toBe(20);

      // 20 kg for $1.000.000 → $50.000/kg
      s.purchase2 = (
        await tx({
          categoria: 'ALIMENTO_CONCENTRADO',
          insumoId: s.concentrado,
          proveedorId: s.prov,
          cantidad: 20,
          monto: 1_000_000,
          fecha: '2026-02-10',
        })
      ).body.data.id;
      expect(await stock(s.concentrado)).toBe(40);
    });

    it('refuses to attach a purchase to a cycle', async () => {
      const res = await tx({
        categoria: 'ALIMENTO_CONCENTRADO',
        cycleId: s.c1,
        insumoId: s.concentrado,
        proveedorId: s.prov,
        cantidad: 1,
        monto: 1000,
        fecha: '2026-01-10',
      });
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/no se asocian a un ciclo/);
    });

    it('validates the purchase fields', async () => {
      const ok = {
        categoria: 'INSUMOS_QUIMICOS',
        insumoId: s.cal,
        proveedorId: s.prov,
        cantidad: 2,
        monto: 90_000,
        fecha: '2026-01-15',
      };
      for (const [body, pattern] of [
        [{ ...ok, insumoId: s.concentrado }, /no es un insumo de tipo químico/],
        [{ ...ok, proveedorId: undefined }, /falta el proveedor/],
        [{ ...ok, cantidad: undefined }, /falta la cantidad/],
        [{ ...ok, especieId: s.mojarra }, /la especie no aplica/],
        [{ ...ok, type: 'INGRESO' }, /es un EGRESO/],
        [{ ...ok, monto: 0 }, /monto/],
        [{ ...ok, monto: 10.123 }, /2 decimales/],
        [{ ...ok, fecha: '2099-01-01' }, /futuro/],
      ] as const) {
        const res = await tx(body);
        expect(res.status, JSON.stringify(body)).toBe(400);
        expect(res.body.message).toMatch(pattern);
      }
      expect((await tx(ok)).status).toBe(201);
    });

    it('is enforced by the database too (CHECK constraint)', async () => {
      const rows = await ds.query(
        `SELECT COUNT(*)::int AS n FROM transactions
          WHERE categoria IN ('ALIMENTO_CONCENTRADO', 'INSUMOS_QUIMICOS') AND "cycleId" IS NOT NULL`,
      );
      expect(rows[0].n).toBe(0);
      await expect(
        ds.query(`UPDATE transactions SET "cycleId" = $1 WHERE id = $2`, [
          s.c1,
          s.purchase1,
        ]),
      ).rejects.toThrow(/check constraint/i);
    });
  });

  // -------------------------------------------------------------------------
  describe('alevinos and venta de pescado move fish stock (4.5, 4.6)', () => {
    it('alevinos add fish to the cycle', async () => {
      const res = await tx({
        categoria: 'ALEVINOS',
        cycleId: s.c1,
        especieId: s.mojarra,
        proveedorId: s.prov2,
        cantidadPeces: 1000,
        monto: 300_000,
        fecha: '2026-01-05',
      });
      expect(res.status).toBe(201);
      expect(res.body.data.type).toBe('EGRESO');
      s.alevinosC1 = res.body.data.id;
      expect(await fish(s.c1)).toBe(1000);
    });

    it('venta removes fish, always requiring the fish count', async () => {
      const res = await tx({
        categoria: 'VENTA_PESCADO',
        cycleId: s.c1,
        especieId: s.mojarra,
        cantidadPeces: 300,
        cantidad: 450,
        unidad: 'kg',
        monto: 2_000_000,
        fecha: '2026-03-01',
      });
      expect(res.status).toBe(201);
      expect(res.body.data.type).toBe('INGRESO');
      expect(await fish(s.c1)).toBe(700);

      const noCount = await tx({
        categoria: 'VENTA_PESCADO',
        cycleId: s.c1,
        especieId: s.mojarra,
        cantidad: 10,
        unidad: 'kg',
        monto: 1000,
        fecha: '2026-03-01',
      });
      expect(noCount.status).toBe(400);
      expect(noCount.body.message).toMatch(/falta la cantidad de peces/);

      const badUnit = await tx({
        categoria: 'VENTA_PESCADO',
        cycleId: s.c1,
        especieId: s.mojarra,
        cantidadPeces: 1,
        unidad: 'libras',
        monto: 1000,
        fecha: '2026-03-01',
      });
      expect(badUnit.status).toBe(400);
    });

    it('rejects a sale larger than the stock, leaving it untouched', async () => {
      const res = await tx({
        categoria: 'VENTA_PESCADO',
        cycleId: s.c1,
        especieId: s.mojarra,
        cantidadPeces: 701,
        monto: 1000,
        fecha: '2026-03-02',
      });
      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/solo tiene 700 peces/);
      expect(await fish(s.c1)).toBe(700);
      const count = await ds.query(
        `SELECT COUNT(*)::int AS n FROM transactions WHERE "cycleId" = $1 AND categoria = 'VENTA_PESCADO'`,
        [s.c1],
      );
      expect(count[0].n).toBe(1);
    });

    it('requires a cycle, and an ACTIVO one', async () => {
      const body = {
        categoria: 'ALEVINOS',
        especieId: s.mojarra,
        proveedorId: s.prov2,
        cantidadPeces: 10,
        monto: 1000,
        fecha: '2026-01-05',
      };
      expect((await tx(body)).body.message).toMatch(/falta el ciclo/);
      const closed = await tx({ ...body, cycleId: s.closed });
      expect(closed.status).toBe(409);
      expect(closed.body.message).toMatch(/cerrado/);
      expect(
        (await tx({ ...body, cycleId: s.c1, fecha: '2025-12-31' })).status,
      ).toBe(400);
    });
  });

  // -------------------------------------------------------------------------
  describe('labor, maintenance and plain categories (4.7)', () => {
    it('mano de obra / mantenimiento need tipo de servicio, proveedor and cantidad', async () => {
      const labor = await tx({
        categoria: 'MANO_DE_OBRA',
        cycleId: s.c1,
        tipoServicioId: s.malla,
        proveedorId: s.prov,
        cantidad: 4,
        monto: 200_000,
        descripcion: 'Se necesitaron 2 horas extra',
        fecha: '2026-02-01',
      });
      expect(labor.status).toBe(201);
      expect(labor.body.data.tipoServicio.nombre).toBe('Apretar malla');

      const wrongType = await tx({
        categoria: 'MANO_DE_OBRA',
        cycleId: s.c1,
        tipoServicioId: s.aceite,
        proveedorId: s.prov,
        cantidad: 1,
        monto: 1000,
        fecha: '2026-02-01',
      });
      expect(wrongType.status).toBe(400);
      expect(wrongType.body.message).toMatch(
        /no es un tipo de servicio de mano de obra/,
      );

      expect(
        (
          await tx({
            categoria: 'MANTENIMIENTO',
            cycleId: s.c1,
            tipoServicioId: s.aceite,
            proveedorId: s.prov,
            monto: 1000,
            fecha: '2026-02-01',
          })
        ).body.message,
      ).toMatch(/falta la cantidad/);

      expect(
        (
          await tx({
            categoria: 'MANTENIMIENTO',
            cycleId: s.c1,
            tipoServicioId: s.aceite,
            proveedorId: s.prov,
            cantidad: 1,
            monto: 150_000,
            fecha: '2026-02-15',
          })
        ).status,
      ).toBe(201);
    });

    it('plain categories take only the standard fields', async () => {
      expect(
        (
          await tx({
            categoria: 'SERVICIOS',
            cycleId: s.c1,
            monto: 100_000,
            fecha: '2026-02-20',
          })
        ).status,
      ).toBe(201);
      expect(
        (
          await tx({
            categoria: 'OTROS_INGRESOS',
            cycleId: s.c1,
            monto: 50_000,
            fecha: '2026-03-05',
          })
        ).status,
      ).toBe(201);
      const extra = await tx({
        categoria: 'TRANSPORTE',
        cycleId: s.c1,
        proveedorId: s.prov,
        monto: 1000,
        fecha: '2026-02-20',
      });
      expect(extra.status).toBe(400);
      expect(extra.body.message).toMatch(/el proveedor no aplica/);
    });
  });

  // -------------------------------------------------------------------------
  describe('invoice attachment (HU-16)', () => {
    it('accepts only invoice keys issued to the company and returns a signed URL', async (ctx) => {
      const presign = await A().post('/files/presign', {
        purpose: 'INVOICE',
        contentType: 'application/pdf',
        size: 1000,
      });
      if (presign.status === 503) ctx.skip();
      const key: string = presign.body.data.key;

      const res = await tx({
        categoria: 'TRANSPORTE',
        cycleId: s.c1,
        monto: 80_000,
        fecha: '2026-02-25',
        facturaUrl: key,
      });
      expect(res.status).toBe(201);
      expect(res.body.data.facturaUrl).toContain('X-Amz-Signature=');
      expect(JSON.stringify(res.body)).not.toContain(`"${key}"`);
      const [row] = await ds.query(
        `SELECT "facturaUrl" FROM transactions WHERE id = $1`,
        [res.body.data.id],
      );
      expect(row.facturaUrl).toBe(key);

      const presignB = await api(s.tokenB).post('/files/presign', {
        purpose: 'INVOICE',
        contentType: 'application/pdf',
        size: 1000,
      });
      for (const bad of [
        presignB.body.data.key,
        'https://evil.test/f.pdf',
        'facturas/x.pdf',
      ]) {
        const r = await tx({
          categoria: 'TRANSPORTE',
          cycleId: s.c1,
          monto: 1,
          fecha: '2026-02-25',
          facturaUrl: bad,
        });
        expect(r.status).toBe(400);
        expect(r.body.message).toMatch(/factura/);
      }
    });
  });

  // -------------------------------------------------------------------------
  describe('FIFO consumption feeds the cycle cost', () => {
    it('consumes 25 kg FIFO: 20 @ 60.000 + 5 @ 50.000 = 1.450.000', async () => {
      const res = await A().post(`/cycles/${s.c1}/consumo-insumo`, {
        insumoId: s.concentrado,
        cantidad: 25,
        fecha: '2026-03-01',
      });
      expect(res.status).toBe(201);
      expect(res.body.data.consumo.costoCalculado).toBe(1_450_000);
    });
  });

  // -------------------------------------------------------------------------
  describe('edit & delete: admin only, exact reversal (4.2)', () => {
    it('operators can never edit or delete, not even their own', async () => {
      const own = await tx(
        {
          categoria: 'SERVICIOS',
          cycleId: s.c2,
          monto: 1000,
          fecha: '2026-02-01',
        },
        s.tokenOp,
      );
      expect(own.status).toBe(201);
      expect(
        (
          await api(s.tokenOp).patch(`/transactions/${own.body.data.id}`, {
            monto: 2000,
          })
        ).status,
      ).toBe(403);
      expect(
        (await api(s.tokenOp).del(`/transactions/${own.body.data.id}`)).status,
      ).toBe(403);
      s.opTx = own.body.data.id;
    });

    it('edits an untouched purchase by replacing its lot', async () => {
      const third = await tx({
        categoria: 'ALIMENTO_CONCENTRADO',
        insumoId: s.concentrado,
        proveedorId: s.prov,
        cantidad: 10,
        monto: 550_000,
        fecha: '2026-03-10',
      });
      s.purchase3 = third.body.data.id;
      const before = await stock(s.concentrado);

      const res = await A().patch(`/transactions/${s.purchase3}`, {
        cantidad: 12,
        monto: 660_000,
      });
      expect(res.status).toBe(200);
      expect(res.body.data.lote).toMatchObject({
        cantidadComprada: 12,
        cantidadRestante: 12,
        precioUnitario: 55_000,
      });
      expect(await stock(s.concentrado)).toBe(before + 2);
    });

    it('refuses to change quantity or delete a purchase whose lot was consumed', async () => {
      // purchase2's lot had 5 kg drawn by FIFO.
      const qty = await A().patch(`/transactions/${s.purchase2}`, {
        cantidad: 30,
      });
      expect(qty.status).toBe(409);
      expect(qty.body.message).toMatch(
        /Ya se consumieron 5\.000 de los 20\.000 kg/,
      );
      expect((await A().del(`/transactions/${s.purchase2}`)).status).toBe(409);

      // ...but the supplier (and description/invoice) can still change.
      const prov = await A().patch(`/transactions/${s.purchase2}`, {
        proveedorId: s.prov2,
      });
      expect(prov.status).toBe(200);
      const [lot] = await ds.query(
        `SELECT "proveedorId" FROM lotes_inventario WHERE "transactionId" = $1`,
        [s.purchase2],
      );
      expect(lot.proveedorId).toBe(s.prov2);
    });

    it('deleting an untouched purchase removes its lot and stock, keeping the row', async () => {
      const before = await stock(s.concentrado);
      expect((await A().del(`/transactions/${s.purchase3}`)).status).toBe(204);
      expect(await stock(s.concentrado)).toBe(before - 12);
      const lots = await ds.query(
        `SELECT 1 FROM lotes_inventario WHERE "transactionId" = $1`,
        [s.purchase3],
      );
      expect(lots).toHaveLength(0);
      const [row] = await ds.query(
        `SELECT "deletedAt" FROM transactions WHERE id = $1`,
        [s.purchase3],
      );
      expect(row.deletedAt).not.toBeNull();
      expect((await A().get(`/transactions/${s.purchase3}`)).status).toBe(404);
    });

    it('nets fish-stock changes on edit and reverses them on delete', async () => {
      const alev = await tx({
        categoria: 'ALEVINOS',
        cycleId: s.c2,
        especieId: s.mojarra,
        proveedorId: s.prov2,
        cantidadPeces: 1000,
        monto: 300_000,
        fecha: '2026-01-05',
      });
      const venta = await tx({
        categoria: 'VENTA_PESCADO',
        cycleId: s.c2,
        especieId: s.mojarra,
        cantidadPeces: 900,
        monto: 100_000,
        fecha: '2026-02-05',
      });
      expect(await fish(s.c2)).toBe(100);

      // 1000 → 1200 with 900 already sold: +200, not "remove 1000 first".
      const up = await A().patch(`/transactions/${alev.body.data.id}`, {
        cantidadPeces: 1200,
      });
      expect(up.status).toBe(200);
      expect(await fish(s.c2)).toBe(300);

      // 1200 → 200 would leave −700: refused, nothing changes.
      const down = await A().patch(`/transactions/${alev.body.data.id}`, {
        cantidadPeces: 200,
      });
      expect(down.status).toBe(409);
      expect(down.body.message).toMatch(/No se puede modificar la transacción/);
      expect(await fish(s.c2)).toBe(300);

      // Deleting the alevinos would remove 1200 of 300: refused.
      expect((await A().del(`/transactions/${alev.body.data.id}`)).status).toBe(
        409,
      );

      // Deleting the sale gives the 900 fish back.
      expect(
        (await A().del(`/transactions/${venta.body.data.id}`)).status,
      ).toBe(204);
      expect(await fish(s.c2)).toBe(1200);

      // Now the alevinos can go, back to zero.
      expect((await A().del(`/transactions/${alev.body.data.id}`)).status).toBe(
        204,
      );
      expect(await fish(s.c2)).toBe(0);
    });

    it('cannot change the category or move a purchase into a cycle', async () => {
      expect(
        (await A().patch(`/transactions/${s.opTx}`, { categoria: 'OTROS' }))
          .status,
      ).toBe(400);
      const res = await A().patch(`/transactions/${s.purchase2}`, {
        cycleId: s.c1,
      });
      expect(res.status).toBe(400);
      expect(res.body.message).toMatch(/no se asocian a un ciclo/);
    });

    it('writes the audit trail with previous and new values', async () => {
      const audit = await ds.query(
        `SELECT action, "previousValue"->>'proveedorId' AS antes, "newValue"->>'proveedorId' AS despues
           FROM audit_logs WHERE "entityName" = 'Transaction' AND "entityId" = $1 ORDER BY timestamp`,
        [s.purchase2],
      );
      expect(audit.map((a: { action: string }) => a.action)).toEqual([
        'CREATE',
        'UPDATE',
      ]);
      expect(audit[1]).toMatchObject({ antes: s.prov, despues: s.prov2 });
    });

    it('transactions of a closed cycle cannot be edited or deleted', async () => {
      const t = await tx({
        categoria: 'SERVICIOS',
        cycleId: s.c2,
        monto: 5000,
        fecha: '2026-02-01',
      });
      await A().patch(`/cycles/${s.c2}/close`, { fechaCosecha: '2026-04-01' });
      const edit = await A().patch(`/transactions/${t.body.data.id}`, {
        monto: 6000,
      });
      expect(edit.status).toBe(409);
      expect(edit.body.message).toMatch(/cerrado/);
      expect((await A().del(`/transactions/${t.body.data.id}`)).status).toBe(
        409,
      );
    });
  });

  // -------------------------------------------------------------------------
  describe('listing & visibility (HU-18)', () => {
    it('filters by date range, cycle, category and type', async () => {
      const all = await A().get('/transactions?limit=200');
      expect(all.body.data.soloPropias).toBe(false);
      const purchases = await A().get(
        '/transactions?categoria=ALIMENTO_CONCENTRADO',
      );
      expect(
        purchases.body.data.items.every(
          (t: { cycleId: null }) => t.cycleId === null,
        ),
      ).toBe(true);
      expect(purchases.body.data.total).toBe(2); // the third was deleted

      const ingresos = await A().get(
        `/transactions?type=INGRESO&cycleId=${s.c1}`,
      );
      expect(
        ingresos.body.data.items
          .map((t: { categoria: string }) => t.categoria)
          .sort(),
      ).toEqual(['OTROS_INGRESOS', 'VENTA_PESCADO']);

      const febrero = await A().get(
        '/transactions?from=2026-02-01&to=2026-02-28',
      );
      expect(
        febrero.body.data.items.every(
          (t: { fecha: string }) =>
            t.fecha >= '2026-02-01' && t.fecha <= '2026-02-28',
        ),
      ).toBe(true);
      expect((await A().get('/transactions?categoria=NOPE')).status).toBe(400);
    });

    it('an operator without dashboard access sees only their own', async () => {
      const res = await api(s.tokenOp).get('/transactions');
      expect(res.body.data.soloPropias).toBe(true);
      expect(res.body.data.items.map((t: { id: string }) => t.id)).toEqual([
        s.opTx,
      ]);
      expect(
        (await api(s.tokenOp).get(`/transactions/${s.purchase1}`)).status,
      ).toBe(404);

      const withAccess = await api(s.tokenOp2).get('/transactions?limit=200');
      expect(withAccess.body.data.soloPropias).toBe(false);
      expect(withAccess.body.data.total).toBeGreaterThan(5);
    });

    it('isolates companies', async () => {
      expect(
        (await api(s.tokenB).get(`/transactions/${s.purchase1}`)).status,
      ).toBe(404);
      expect(
        (
          await api(s.tokenB).patch(`/transactions/${s.purchase1}`, {
            monto: 1,
          })
        ).status,
      ).toBe(404);
      expect((await api(s.tokenB).get('/transactions')).body.data.total).toBe(
        0,
      );
      const foreignInsumo = await tx(
        {
          categoria: 'ALIMENTO_CONCENTRADO',
          insumoId: s.concentrado,
          proveedorId: s.prov,
          cantidad: 1,
          monto: 1,
          fecha: '2026-01-01',
        },
        s.tokenB,
      );
      expect(foreignInsumo.status).toBe(404);
    });
  });

  // -------------------------------------------------------------------------
  describe('offline idempotency key', () => {
    it('the same offlineUuid never creates two transactions', async () => {
      const offlineUuid = randomUUID();
      const body = {
        categoria: 'SERVICIOS',
        cycleId: s.c1,
        monto: 1234,
        fecha: '2026-03-06',
        offlineUuid,
      };
      const [a, b] = await Promise.all([tx(body), tx(body)]);
      const again = await tx(body);
      expect(a.body.data.id).toBe(b.body.data.id);
      expect(again.body.data.id).toBe(a.body.data.id);
      const rows = await ds.query(
        `SELECT COUNT(*)::int AS n FROM transactions WHERE "offlineUuid" = $1`,
        [offlineUuid],
      );
      expect(rows[0].n).toBe(1);
      s.offlineTx = a.body.data.id;
    });

    const offlineSync = (body: object) =>
      A().post('/transactions').set('X-Offline-Sync', 'true').send(body);

    it('queue sync: 201 + SINCRONIZADA, a resend answers 200 with the same record', async () => {
      const body = {
        categoria: 'TRANSPORTE',
        cycleId: s.c1,
        monto: 45_000,
        fecha: '2026-03-07',
        offlineUuid: randomUUID(),
      };
      const first = await offlineSync(body);
      expect(first.status).toBe(201);
      expect(first.body.data).toMatchObject({
        syncStatus: 'SINCRONIZADA',
        offlineUuid: body.offlineUuid,
      });
      const resend = await offlineSync(body);
      expect(resend.status).toBe(200);
      expect(resend.body.data.id).toBe(first.body.data.id);

      // Online creation (no queue header) keeps syncStatus null.
      const online = await tx({ ...body, offlineUuid: undefined });
      expect(online.body.data.syncStatus).toBeNull();
    });

    it('a queued transaction for a cycle closed meanwhile is rejected (409)', async () => {
      const res = await offlineSync({
        categoria: 'SERVICIOS',
        cycleId: s.closed,
        monto: 10_000,
        fecha: '2026-03-07',
        offlineUuid: randomUUID(),
      });
      expect(res.status).toBe(409);
      expect(res.body.message).toMatch(/Ciclo cerrado.*ya está cerrado/);
    });

    it('a rejection leaves a trace for the admin that touches no total', async () => {
      const cycleBefore = (await A().get(`/cycles/${s.closed}`)).body.data;
      const kpisBefore = (await A().get(`/dashboard/kpis?cycleId=${s.closed}`))
        .body.data.kpis;
      const allBefore = (await A().get('/dashboard/kpis?scope=TODOS')).body.data
        .kpis;
      const txCountBefore = (
        await ds.query(`SELECT COUNT(*)::int AS n FROM transactions`)
      )[0].n;

      const body = {
        categoria: 'VENTA_PESCADO',
        cycleId: s.closed,
        especieId: s.mojarra,
        cantidadPeces: 50,
        cantidad: 80,
        unidad: 'kg',
        monto: 960_000,
        fecha: '2026-03-08',
        descripcion: 'Venta en el muelle sin señal',
        offlineUuid: randomUUID(),
      };
      // Sent by the operator's queue, retried once (same UUID).
      const op = api(s.tokenOp);
      const sync = () =>
        op.post('/transactions').set('X-Offline-Sync', 'true').send(body);
      expect((await sync()).status).toBe(409);
      expect((await sync()).status).toBe(409);
      // An online (non-queue) refusal is not an offline rejection.
      expect(
        (await tx({ ...body, offlineUuid: randomUUID() }, s.tokenOp)).status,
      ).toBe(409);

      const list = await A().get('/offline-rejections');
      expect(list.status).toBe(200);
      const mine = list.body.data.filter(
        (r: { offlineUuid: string }) => r.offlineUuid === body.offlineUuid,
      );
      expect(mine).toEqual([
        expect.objectContaining({
          registradoPor: 'Olga Op',
          cycleId: s.closed,
          cycleName: 'Ciclo cerrado',
          categoria: 'VENTA_PESCADO',
          categoriaLabel: 'Venta de pescado',
          monto: 960_000,
          fecha: '2026-03-08',
          statusCode: 409,
          descripcion: 'Venta en el muelle sin señal',
          reason: expect.stringMatching(/ya está cerrado/),
          rejectedAt: expect.any(String),
        }),
      ]);
      expect(
        list.body.data.filter((r: { monto: number }) => r.monto === 960_000),
      ).toHaveLength(1);

      // Admin only.
      expect((await op.get('/offline-rejections')).status).toBe(403);

      // No financial figure moved.
      const cycleAfter = (await A().get(`/cycles/${s.closed}`)).body.data;
      expect(cycleAfter).toMatchObject({
        totalIngresos: cycleBefore.totalIngresos,
        totalEgresos: cycleBefore.totalEgresos,
        utilidadNeta: cycleBefore.utilidadNeta,
        margen: cycleBefore.margen,
      });
      expect(
        (await A().get(`/dashboard/kpis?cycleId=${s.closed}`)).body.data.kpis,
      ).toEqual(kpisBefore);
      expect(
        (await A().get('/dashboard/kpis?scope=TODOS')).body.data.kpis,
      ).toEqual(allBefore);
      expect(
        (await ds.query(`SELECT COUNT(*)::int AS n FROM transactions`))[0].n,
      ).toBe(txCountBefore);
    });

    it('a resend after the cycle closed still returns the already-synced record', async () => {
      const farm = (await A().get('/farms')).body.data[0].id;
      const c = (
        await A().post('/cycles', {
          farmId: farm,
          name: 'Cierra tras sincronizar',
          fechaSiembra: '2026-01-01',
        })
      ).body.data.id;
      const body = {
        categoria: 'SERVICIOS',
        cycleId: c,
        monto: 20_000,
        fecha: '2026-01-05',
        offlineUuid: randomUUID(),
      };
      const first = await offlineSync(body);
      expect(first.status).toBe(201);
      await A().patch(`/cycles/${c}/close`, { fechaCosecha: '2026-01-06' });
      // The response was lost; the queue retries with the same UUID.
      const resend = await offlineSync(body);
      expect(resend.status).toBe(200);
      expect(resend.body.data.id).toBe(first.body.data.id);
    });
  });

  // -------------------------------------------------------------------------
  describe('price history (HU-34, HU-38)', () => {
    it('especie: price per fish of each alevinos purchase', async () => {
      const res = await A().get(`/especies/${s.mojarra}/price-history`);
      const c1 = res.body.data.entries.find(
        (e: { transactionId: string }) => e.transactionId === s.alevinosC1,
      );
      expect(c1).toMatchObject({
        cantidadPeces: 1000,
        monto: 300_000,
        precioPorPez: 300,
        proveedorNombre: 'Alevinos del Norte',
      });
    });

    it('tipo de servicio: price per unit of work, with the cost note', async () => {
      const res = await A().get(`/tipos-servicio/${s.malla}/price-history`);
      expect(res.body.data.entries).toEqual([
        expect.objectContaining({
          cantidad: 4,
          monto: 200_000,
          precioPorUnidad: 50_000,
          descripcion: 'Se necesitaron 2 horas extra',
        }),
      ]);
      expect(
        (await api(s.tokenOp).get(`/tipos-servicio/${s.malla}/price-history`))
          .status,
      ).toBe(403);
    });
  });

  // -------------------------------------------------------------------------
  describe('cycle closing snapshot (HU-12 finalized)', () => {
    it('sums FIFO consumption cost, never the raw purchase amounts', async () => {
      // Ciclo 1:
      //   INGRESO: venta 2.000.000 + otros 50.000 + offline 0       = 2.050.000
      //   EGRESO directos: alevinos 300.000 + mano de obra 200.000
      //     + mantenimiento 150.000 + servicios 100.000 + offline 1.234
      //     (+ transporte 80.000 only if the invoice test ran)
      //   + FIFO consumption 1.450.000
      //   Purchases (1.200.000 + 1.000.000 + 90.000) are NOT included.
      const [{ transporte }] = await ds.query(
        `SELECT COALESCE(SUM(monto), 0)::float AS transporte FROM transactions
          WHERE "cycleId" = $1 AND categoria = 'TRANSPORTE' AND "deletedAt" IS NULL`,
        [s.c1],
      );
      const ingresos = 2_050_000;
      const egresos =
        300_000 + 200_000 + 150_000 + 100_000 + 1_234 + transporte + 1_450_000;
      const utilidad = ingresos - egresos;
      const margen = Math.round((utilidad / ingresos) * 100 * 10_000) / 10_000;

      const res = await A().patch(`/cycles/${s.c1}/close`, {
        fechaCosecha: '2026-04-15',
      });
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({
        status: 'CERRADO',
        totalIngresos: ingresos,
        totalEgresos: egresos,
        utilidadNeta: utilidad,
        margen,
        financialsPending: false,
      });

      // Had raw purchases leaked in, egresos would be at least 2.290.000 higher.
      expect(res.body.data.totalEgresos).toBeLessThan(egresos + 2_290_000);

      const [audit] = await ds.query(
        `SELECT "newValue" FROM audit_logs WHERE "entityName" = 'Cycle' AND "entityId" = $1 ORDER BY timestamp DESC LIMIT 1`,
        [s.c1],
      );
      expect(audit.newValue).toMatchObject({
        costoConsumoInsumos: '1450000.00',
        egresosDirectos: (egresos - 1_450_000).toFixed(2),
      });
    });

    it('a closed cycle accepts no new transactions or changes', async () => {
      const res = await tx({
        categoria: 'SERVICIOS',
        cycleId: s.c1,
        monto: 1000,
        fecha: '2026-03-06',
      });
      expect(res.status).toBe(409);
      expect(
        (await A().patch(`/transactions/${s.offlineTx}`, { monto: 1 })).status,
      ).toBe(409);
    });

    it('margin is null when the cycle had no ingresos', async () => {
      const farm = (await A().get('/farms')).body.data[0].id;
      const c = (
        await A().post('/cycles', {
          farmId: farm,
          name: 'Sin ventas',
          fechaSiembra: '2026-01-01',
        })
      ).body.data.id;
      await tx({
        categoria: 'SERVICIOS',
        cycleId: c,
        monto: 10_000,
        fecha: '2026-01-02',
      });
      const res = await A().patch(`/cycles/${c}/close`, {
        fechaCosecha: '2026-01-03',
      });
      expect(res.body.data).toMatchObject({
        totalIngresos: 0,
        totalEgresos: 10_000,
        utilidadNeta: -10_000,
        margen: null,
        financialsPending: false,
      });
    });
  });
});
