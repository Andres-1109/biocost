import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import ExcelJS from 'exceljs';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';

/**
 * Stage 8 verification on a real Postgres (biocost_test): KPIs and series
 * against a hand-computed dataset, filters, access control, and both exports
 * opened and read back.
 *
 * Dataset (insumo purchases 1.200.000 + 1.000.000 must NEVER count):
 *   Lots: 20 kg @ 60.000 (2026-01-10), 20 kg @ 50.000 (2026-02-10)
 *   C1: alevinos 300.000 (01-05), mano de obra 200.000 (02-01),
 *       consumo 25 kg (02-15) = 20×60.000 + 5×50.000 = 1.450.000,
 *       venta 2.000.000 · 300 peces · 450 kg (03-01), otros ingresos 50.000 (03-05)
 *   C2: servicios 100.000 (01-20), consumo 10 kg (03-10) = 10×50.000 = 500.000,
 *       venta 600.000 · 100 peces · por unidad (03-20)
 *   C3 (closed): otros ingresos 1.000.000, servicios 400.000
 */

const PASSWORD = 'Demo1234';
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

describe('Dashboard & reports (e2e)', () => {
  let app: INestApplication<App>;
  let server: App;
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
  });
  const A = () => api(s.tokenA);
  const kpis = (qs = '') => A().get(`/dashboard/kpis${qs}`);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    server = app.getHttpServer();

    const reg = await request(server).post('/auth/register').send({
      name: 'Ana',
      email: 'ana@dash.test',
      password: PASSWORD,
      companyName: 'Piscícola La Bendición',
    });
    s.tokenA = reg.body.data.accessToken;
    await A().patch('/companies/me', {
      nit: '900.123.456-7',
      address: 'Tasajera',
      phone: '3001234567',
    });

    for (const [email, access] of [
      ['op@dash.test', false],
      ['op2@dash.test', true],
    ] as const) {
      const m = await A().post('/memberships', {
        email,
        name: email,
        password: PASSWORD,
      });
      if (access)
        await A().patch(`/memberships/${m.body.data.id}/dashboard-access`, {
          puedeVerDashboard: true,
        });
    }
    const login = async (email: string) =>
      (
        await request(server)
          .post('/auth/login')
          .send({ email, password: PASSWORD })
      ).body.data.accessToken as string;
    s.tokenOp = await login('op@dash.test');
    s.tokenOp2 = await login('op2@dash.test');

    const farm = (await A().post('/farms', { name: 'Estanque', location: 'X' }))
      .body.data.id;
    const cycle = async (name: string) =>
      (
        await A().post('/cycles', {
          farmId: farm,
          name,
          fechaSiembra: '2026-01-01',
        })
      ).body.data.id as string;
    s.c1 = await cycle('Ciclo 1');
    s.c2 = await cycle('Ciclo 2');
    s.c3 = await cycle('Ciclo 3');

    const prov = (await A().post('/proveedores', { nombre: 'Agro' })).body.data
      .id;
    const ins = (
      await A().post('/insumos', {
        nombre: 'Concentrado',
        categoriaPadre: 'ALIMENTO',
        unidadMedidaDefault: 'kg',
      })
    ).body.data.id;
    const esp = (await A().post('/especies', { nombre: 'Mojarra' })).body.data
      .id;
    const tipo = (
      await A().post('/tipos-servicio', {
        nombre: 'Malla',
        categoriaPadre: 'MANO_DE_OBRA',
      })
    ).body.data.id;
    const tx = async (body: object) => {
      const res = await A().post('/transactions', body);
      expect(res.status, JSON.stringify(res.body)).toBe(201);
    };

    await tx({
      categoria: 'ALIMENTO_CONCENTRADO',
      insumoId: ins,
      proveedorId: prov,
      cantidad: 20,
      monto: 1_200_000,
      fecha: '2026-01-10',
    });
    await tx({
      categoria: 'ALIMENTO_CONCENTRADO',
      insumoId: ins,
      proveedorId: prov,
      cantidad: 20,
      monto: 1_000_000,
      fecha: '2026-02-10',
    });

    await tx({
      categoria: 'ALEVINOS',
      cycleId: s.c1,
      especieId: esp,
      proveedorId: prov,
      cantidadPeces: 1000,
      monto: 300_000,
      fecha: '2026-01-05',
    });
    await tx({
      categoria: 'MANO_DE_OBRA',
      cycleId: s.c1,
      tipoServicioId: tipo,
      proveedorId: prov,
      cantidad: 4,
      monto: 200_000,
      fecha: '2026-02-01',
    });
    await A().post(`/cycles/${s.c1}/consumo-insumo`, {
      insumoId: ins,
      cantidad: 25,
      fecha: '2026-02-15',
    });
    await tx({
      categoria: 'VENTA_PESCADO',
      cycleId: s.c1,
      especieId: esp,
      cantidadPeces: 300,
      cantidad: 450,
      unidad: 'kg',
      monto: 2_000_000,
      fecha: '2026-03-01',
    });
    await tx({
      categoria: 'OTROS_INGRESOS',
      cycleId: s.c1,
      monto: 50_000,
      fecha: '2026-03-05',
    });

    await tx({
      categoria: 'SERVICIOS',
      cycleId: s.c2,
      monto: 100_000,
      fecha: '2026-01-20',
    });
    await tx({
      categoria: 'ALEVINOS',
      cycleId: s.c2,
      especieId: esp,
      proveedorId: prov,
      cantidadPeces: 100,
      monto: 0.01,
      fecha: '2026-01-02',
    });
    await A().post(`/cycles/${s.c2}/consumo-insumo`, {
      insumoId: ins,
      cantidad: 10,
      fecha: '2026-03-10',
    });
    await tx({
      categoria: 'VENTA_PESCADO',
      cycleId: s.c2,
      especieId: esp,
      cantidadPeces: 100,
      unidad: 'unidad',
      monto: 600_000,
      fecha: '2026-03-20',
    });

    await tx({
      categoria: 'OTROS_INGRESOS',
      cycleId: s.c3,
      monto: 1_000_000,
      fecha: '2026-01-15',
    });
    await tx({
      categoria: 'SERVICIOS',
      cycleId: s.c3,
      monto: 400_000,
      fecha: '2026-01-16',
    });
    await A().patch(`/cycles/${s.c3}/close`, { fechaCosecha: '2026-02-01' });
  });

  afterAll(async () => {
    await app.close();
  });

  // C2 needs fish to sell 100: alevinos of $0,01 keep the hand math intact
  // (egresos +0,01) — accounted for below.
  const CENT = 0.01;

  it('consolidates ACTIVE cycles with hand-computed KPIs', async () => {
    const res = await kpis();
    expect(res.status).toBe(200);
    const k = res.body.data.kpis;
    // ingresos   = 2.000.000 + 50.000 + 600.000              = 2.650.000
    // directos   = 300.000 + 200.000 + 100.000 + 0,01         =   600.000,01
    // consumo    = 1.450.000 + 500.000                        = 1.950.000
    // egresos    = 2.550.000,01 ; utilidad = 99.999,99
    // margen     = 99.999,99 / 2.650.000 × 100 = 3,77358…
    // costo/kg   = 2.550.000,01 / 450 kg (only C1 sold by kg) = 5.666,67
    expect(k).toEqual({
      ingresos: 2_650_000,
      egresos: 2_550_000 + CENT,
      egresosDirectos: 600_000 + CENT,
      costoConsumoInsumos: 1_950_000,
      utilidadNeta: 99_999.99,
      margen: 3.7736,
      kgVendidos: 450,
      costoPorKg: 5666.67,
      pecesVendidos: 400,
    });
    expect(res.body.data.alcance).toMatchObject({ tipo: 'ACTIVOS', ciclos: 2 });
  });

  it('never includes raw insumo purchases', async () => {
    const k = (await kpis('?scope=TODOS')).body.data.kpis;
    // TODOS adds C3: ingresos +1.000.000, egresos +400.000.
    expect(k.ingresos).toBe(3_650_000);
    expect(k.egresos).toBe(2_950_000 + CENT);
    // With purchases leaking in, egresos would be ≥ 2.200.000 higher.
    expect(k.egresos).toBeLessThan(2_950_000 + 2_200_000);
  });

  it('builds monthly series with running totals and a continuous axis', async () => {
    const porMes = (await kpis()).body.data.porMes;
    expect(porMes).toEqual([
      // Jan: alevinos 300.000 + 0,01 + servicios 100.000
      {
        mes: '2026-01',
        ingresos: 0,
        egresos: 400_000 + CENT,
        utilidad: -400_000.01,
        ingresosAcumulados: 0,
        egresosAcumulados: 400_000.01,
        utilidadAcumulada: -400_000.01,
      },
      // Feb: mano de obra 200.000 + consumo C1 1.450.000
      {
        mes: '2026-02',
        ingresos: 0,
        egresos: 1_650_000,
        utilidad: -1_650_000,
        ingresosAcumulados: 0,
        egresosAcumulados: 2_050_000.01,
        utilidadAcumulada: -2_050_000.01,
      },
      // Mar: ventas + otros 2.650.000; consumo C2 500.000
      {
        mes: '2026-03',
        ingresos: 2_650_000,
        egresos: 500_000,
        utilidad: 2_150_000,
        ingresosAcumulados: 2_650_000,
        egresosAcumulados: 2_550_000.01,
        utilidadAcumulada: 99_999.99,
      },
    ]);
  });

  it('distributes egresos by category, FIFO consumption included', async () => {
    const cats = (await kpis()).body.data.egresosPorCategoria;
    expect(
      cats.map(
        (c: { categoria: string; monto: number; porcentaje: number }) => [
          c.categoria,
          c.monto,
          c.porcentaje,
        ],
      ),
    ).toEqual([
      ['CONSUMO_INSUMOS', 1_950_000, 76.47],
      ['ALEVINOS', 300_000.01, 11.76],
      ['MANO_DE_OBRA', 200_000, 7.84],
      ['SERVICIOS', 100_000, 3.92],
    ]);
    expect(
      cats.some(
        (c: { categoria: string }) => c.categoria === 'ALIMENTO_CONCENTRADO',
      ),
    ).toBe(false);
  });

  it('reports cost per cycle', async () => {
    const porCiclo = (await kpis()).body.data.porCiclo;
    const byName = Object.fromEntries(
      porCiclo.map((c: { name: string }) => [c.name, c]),
    );
    expect(byName['Ciclo 1']).toMatchObject({
      ingresos: 2_050_000,
      egresos: 1_950_000,
      utilidad: 100_000,
      margen: 4.878,
    });
    expect(byName['Ciclo 2']).toMatchObject({
      ingresos: 600_000,
      egresos: 600_000.01,
      utilidad: -0.01,
    });
    expect(byName['Ciclo 3']).toBeUndefined(); // closed, not in ACTIVOS
  });

  it('filters by cycle and by date range', async () => {
    const one = (await kpis(`?cycleId=${s.c1}`)).body.data;
    expect(one.alcance).toMatchObject({ tipo: 'CICLO', ciclos: 1 });
    // 1.950.000 / 450 kg = 4.333,33
    expect(one.kpis).toMatchObject({
      ingresos: 2_050_000,
      egresos: 1_950_000,
      costoPorKg: 4333.33,
      margen: 4.878,
    });

    const march = (await kpis('?from=2026-03-01&to=2026-03-31')).body.data;
    expect(march.kpis).toMatchObject({
      ingresos: 2_650_000,
      egresos: 500_000,
      utilidadNeta: 2_150_000,
    });
    expect(march.porMes.map((m: { mes: string }) => m.mes)).toEqual([
      '2026-03',
    ]);

    const empty = (await kpis('?from=2030-01-01')).body.data;
    expect(empty.kpis).toMatchObject({
      ingresos: 0,
      egresos: 0,
      margen: null,
      costoPorKg: null,
    });
    expect(empty.porMes).toEqual([]);

    expect((await kpis('?from=2026-03-01&to=2026-01-01')).status).toBe(400);
    expect((await kpis('?scope=ALGUNOS')).status).toBe(400);
  });

  it('matches the cycle-closing snapshot exactly', async () => {
    const live = (await kpis(`?cycleId=${s.c1}`)).body.data.kpis;
    const closed = (
      await A().patch(`/cycles/${s.c1}/close`, { fechaCosecha: '2026-03-31' })
    ).body.data;
    expect(closed.totalIngresos).toBe(live.ingresos);
    expect(closed.totalEgresos).toBe(live.egresos);
    expect(closed.utilidadNeta).toBe(live.utilidadNeta);
    expect(closed.margen).toBe(live.margen);
  });

  it('enforces dashboard access (HU-08) and company isolation', async () => {
    expect((await api(s.tokenOp).get('/dashboard/kpis')).status).toBe(403);
    expect(
      (await api(s.tokenOp).get(`/cycles/${s.c1}/export/pdf`)).status,
    ).toBe(403);
    expect((await api(s.tokenOp2).get('/dashboard/kpis')).status).toBe(200);
    const other = await request(server).post('/auth/register').send({
      name: 'B',
      email: 'b@dash.test',
      password: PASSWORD,
      companyName: 'B',
    });
    const tokenB = other.body.data.accessToken;
    expect(
      (await api(tokenB).get(`/dashboard/kpis?cycleId=${s.c1}`)).status,
    ).toBe(404);
    expect((await api(tokenB).get(`/cycles/${s.c1}/export/excel`)).status).toBe(
      404,
    );
    expect(
      (await api(tokenB).get('/dashboard/kpis')).body.data.kpis.ingresos,
    ).toBe(0);
  });

  it('exports an Excel file that opens with the right data', async () => {
    const res = await A()
      .get(`/cycles/${s.c1}/export/excel`)
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('spreadsheetml');
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename="biocost-ciclo-1.xlsx"',
    );

    const wb = new ExcelJS.Workbook();
    // exceljs declares its own Buffer type; supertest hands back a Node Buffer.
    await wb.xlsx.load(res.body as Parameters<typeof wb.xlsx.load>[0]);
    expect(wb.worksheets.map((w) => w.name)).toEqual([
      'Resumen',
      'Transacciones',
      'Consumo de insumos',
    ]);

    const tx = wb.getWorksheet('Transacciones')!;
    expect(tx.rowCount).toBe(1 + 4); // header + 4 C1 transactions (no purchases)
    const montos: number[] = [];
    tx.eachRow((row, n) => {
      if (n > 1) montos.push(row.getCell(9).value as number);
    });
    // +2.000.000 +50.000 −300.000 −200.000 = 1.550.000
    expect(montos.reduce((a, b) => a + b, 0)).toBe(1_550_000);
    expect(tx.getCell('C2').value).toBe('Alevinos');

    const cons = wb.getWorksheet('Consumo de insumos')!;
    expect(cons.getCell('E2').value).toBe(1_450_000);
    expect(String(cons.getCell('F2').value)).toContain('20 x $60.000');

    const summary = wb.getWorksheet('Resumen')!;
    const kv = new Map<string, unknown>();
    summary.eachRow((row) =>
      kv.set(String(row.getCell(1).value), row.getCell(2).value),
    );
    expect(kv.get('Empresa')).toBe('Piscícola La Bendición');
    expect(kv.get('NIT')).toBe('900.123.456-7');
    expect(kv.get('Ingresos')).toBe(2_050_000);
    expect(kv.get('Egresos totales')).toBe(1_950_000);
    expect(kv.get('Utilidad neta')).toBe(100_000);
  });

  it('exports a PDF with the company letterhead and logo', async (ctx) => {
    // Upload a real logo to the private bucket (skipped without storage).
    const presign = await A().post('/files/presign', {
      purpose: 'COMPANY_LOGO',
      contentType: 'image/png',
      size: PNG.length,
    });
    if (presign.status === 503) ctx.skip();
    const put = await fetch(presign.body.data.uploadUrl, {
      method: 'PUT',
      headers: presign.body.data.headers,
      body: PNG,
    });
    expect(put.status).toBe(200);
    await A().patch('/companies/me', { logoUrl: presign.body.data.key });

    const res = await A()
      .get(`/cycles/${s.c1}/export/pdf`)
      .buffer(true)
      .parse((r, cb) => {
        const chunks: Buffer[] = [];
        r.on('data', (c: Buffer) => chunks.push(c));
        r.on('end', () => cb(null, Buffer.concat(chunks)));
      });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toBe('application/pdf');
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename="biocost-ciclo-1.pdf"',
    );
    const pdf = res.body as Buffer;
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.subarray(-6).toString()).toContain('%%EOF');
    // The logo is embedded as an image XObject.
    expect(pdf.toString('latin1')).toMatch(/\/Subtype\s*\/Image/);
  });
});
