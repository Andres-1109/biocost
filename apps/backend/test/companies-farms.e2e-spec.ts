import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { ActiveCycleChecker } from '../src/modules/farms/active-cycle-checker.js';
import { FileStorageService } from '../src/modules/file-storage/file-storage.service.js';

/**
 * Stage 4 verification against a real Postgres (biocost_test) and the real
 * private Backblaze B2 bucket: company profile update with logo, farm CRUD,
 * company isolation, and the active-cycle deactivation guard.
 *
 * The Cycle entity arrives in Stage 5, so "has an active cycle" is simulated
 * by replacing ActiveCycleChecker with a fake keyed by farm id.
 */

const PASSWORD = 'Demo1234';
// 1x1 transparent PNG.
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64',
);

describe('Companies & farms (e2e)', () => {
  let app: INestApplication<App>;
  let server: App;
  let storageConfigured = false;
  const farmsWithActiveCycle = new Set<string>();

  const s: Record<string, string> = {};
  const auth = (token: string) => ({ Authorization: `Bearer ${token}` });

  async function register(name: string, email: string, companyName: string) {
    const res = await request(server)
      .post('/auth/register')
      .send({ name, email, password: PASSWORD, companyName });
    expect(res.status).toBe(201);
    return {
      token: res.body.data.accessToken as string,
      companyId: res.body.data.membership.companyId as string,
      membershipId: res.body.data.membership.membershipId as string,
    };
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(ActiveCycleChecker)
      .useValue({
        hasActiveCycle: async (farmId: string) =>
          farmsWithActiveCycle.has(farmId),
      })
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    server = app.getHttpServer();

    // The real-bucket test needs credentials; skip it where they're absent.
    storageConfigured = !!process.env.STORAGE_ACCESS_KEY_ID;
    void app.get(FileStorageService);

    const a = await register('Ana', 'ana@farms.test', 'Empresa A');
    const b = await register('Beto', 'beto@farms.test', 'Empresa B');
    Object.assign(s, {
      tokenA: a.token,
      companyA: a.companyId,
      tokenB: b.token,
      companyB: b.companyId,
    });

    // Operator in company A.
    const op = await request(server)
      .post('/memberships')
      .set(auth(a.token))
      .send({ email: 'op@farms.test', name: 'Olga Op', password: PASSWORD });
    expect(op.status).toBe(201);
    const login = await request(server)
      .post('/auth/login')
      .send({ email: 'op@farms.test', password: PASSWORD });
    s.tokenOp = login.body.data.accessToken;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('company profile (HU-09)', () => {
    it('reads the caller company only', async () => {
      const res = await request(server)
        .get('/companies/me')
        .set(auth(s.tokenA));
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({
        id: s.companyA,
        name: 'Empresa A',
        nit: null,
        logoUrl: null,
      });
    });

    it('updates name, nit, address and phone; stores the NIT encrypted', async () => {
      const res = await request(server)
        .patch('/companies/me')
        .set(auth(s.tokenA))
        .send({
          name: '  La Bendición  ',
          nit: '900.123.456-7',
          address: 'Km 5 vía Tasajera',
          phone: '+57 300 123 4567',
        });
      expect(res.status).toBe(200);
      expect(res.body.data).toMatchObject({
        name: 'La Bendición',
        nit: '900.123.456-7',
        address: 'Km 5 vía Tasajera',
        phone: '+57 300 123 4567',
      });

      // At rest the NIT is ciphertext, never the plain value.
      const [row] = await app
        .get(DataSource)
        .query('SELECT nit FROM companies WHERE id = $1', [s.companyA]);
      expect(row.nit).toMatch(/^v1\./);
      expect(row.nit).not.toContain('900');

      // The audit trail records that it changed, not what it was.
      const audit = await app
        .get(DataSource)
        .query(
          `SELECT "previousValue", "newValue" FROM audit_logs WHERE "entityName" = 'Company' AND "entityId" = $1`,
          [s.companyA],
        );
      expect(JSON.stringify(audit)).not.toContain('900.123');
      expect(audit[0].newValue.nitChanged).toBe(true);
    });

    it('treats omitted fields as unchanged and empty strings as clear', async () => {
      const res = await request(server)
        .patch('/companies/me')
        .set(auth(s.tokenA))
        .send({ phone: '' });
      expect(res.body.data.phone).toBeNull();
      expect(res.body.data.name).toBe('La Bendición');
      expect(res.body.data.nit).toBe('900.123.456-7');
    });

    it('validates fields', async () => {
      const send = (body: object) =>
        request(server).patch('/companies/me').set(auth(s.tokenA)).send(body);
      expect((await send({ name: '   ' })).status).toBe(400);
      expect((await send({ nit: 'abc' })).status).toBe(400);
      expect((await send({ phone: 'llamar' })).status).toBe(400);
      expect((await send({ companyId: s.companyB })).status).toBe(403);
      expect((await send({ id: 'x' })).status).toBe(400);
    });

    it('only admins can update the company', async () => {
      const res = await request(server)
        .patch('/companies/me')
        .set(auth(s.tokenOp))
        .send({ name: 'Hackeada' });
      expect(res.status).toBe(403);
      expect(
        (await request(server).get('/companies/me').set(auth(s.tokenOp)))
          .status,
      ).toBe(200);
    });

    it('rejects logo keys that were not issued to this company', async () => {
      // Presign as company B, then try to adopt that key from company A.
      const presign = await request(server)
        .post('/files/presign')
        .set(auth(s.tokenB))
        .send({ purpose: 'COMPANY_LOGO', contentType: 'image/png', size: 100 });
      if (presign.status === 503) return; // storage not configured here
      expect(presign.body.data.key).toContain(`/${s.companyB}/`);

      const stolen = await request(server)
        .patch('/companies/me')
        .set(auth(s.tokenA))
        .send({ logoUrl: presign.body.data.key });
      expect(stolen.status).toBe(400);

      for (const bad of [
        'https://evil.test/logo.png',
        '../etc/passwd',
        `invoices/${s.companyA}/2026/11/11111111-1111-4111-8111-111111111111.png`,
      ]) {
        const res = await request(server)
          .patch('/companies/me')
          .set(auth(s.tokenA))
          .send({ logoUrl: bad });
        expect(res.status).toBe(400);
      }
    });

    it('uploads a logo to the private bucket and serves it by signed URL', async (ctx) => {
      if (!storageConfigured) ctx.skip();

      const presign = await request(server)
        .post('/files/presign')
        .set(auth(s.tokenA))
        .send({
          purpose: 'COMPANY_LOGO',
          contentType: 'image/png',
          size: PNG.length,
        });
      expect(presign.status).toBe(201);
      const { uploadUrl, headers, key } = presign.body.data;
      expect(key).toMatch(new RegExp(`^company-logos/${s.companyA}/`));

      // Direct PUT to the bucket, exactly as the browser does.
      const put = await fetch(uploadUrl, {
        method: 'PUT',
        headers,
        body: PNG,
      });
      expect(put.status).toBe(200);

      const update = await request(server)
        .patch('/companies/me')
        .set(auth(s.tokenA))
        .send({ logoUrl: key });
      expect(update.status).toBe(200);

      // The API returns a signed URL, never the raw key.
      const logoUrl: string = update.body.data.logoUrl;
      expect(logoUrl).toContain('X-Amz-Signature=');
      expect(JSON.stringify(update.body)).not.toContain(`"${key}"`);

      const read = await fetch(logoUrl);
      expect(read.status).toBe(200);
      expect(Buffer.from(await read.arrayBuffer()).equals(PNG)).toBe(true);

      // Unsigned access to the private bucket is refused.
      const unsigned = await fetch(logoUrl.split('?')[0]);
      expect(unsigned.status).toBe(401);

      // GET returns a fresh signed URL for the stored key.
      const get = await request(server)
        .get('/companies/me')
        .set(auth(s.tokenA));
      expect(get.body.data.logoUrl).toContain('X-Amz-Signature=');

      // The database stores only the key.
      const [row] = await app
        .get(DataSource)
        .query('SELECT "logoUrl" FROM companies WHERE id = $1', [s.companyA]);
      expect(row.logoUrl).toBe(key);

      // Removing the logo clears it.
      const cleared = await request(server)
        .patch('/companies/me')
        .set(auth(s.tokenA))
        .send({ logoUrl: null });
      expect(cleared.body.data.logoUrl).toBeNull();
    });
  });

  describe('farms (HU-10)', () => {
    it('creates, lists, reads and edits farms of the active company', async () => {
      const create = await request(server)
        .post('/farms')
        .set(auth(s.tokenA))
        .send({ name: ' Estanque Norte ', location: 'Tasajera, Magdalena' });
      expect(create.status).toBe(201);
      expect(create.body.data).toMatchObject({
        name: 'Estanque Norte',
        location: 'Tasajera, Magdalena',
        isActive: true,
        companyId: s.companyA,
      });
      s.farmA1 = create.body.data.id;

      const second = await request(server)
        .post('/farms')
        .set(auth(s.tokenA))
        .send({ name: 'Estanque Sur', location: 'Tasajera, Magdalena' });
      s.farmA2 = second.body.data.id;

      const list = await request(server).get('/farms').set(auth(s.tokenA));
      expect(list.body.data.map((f: { name: string }) => f.name)).toEqual([
        'Estanque Norte',
        'Estanque Sur',
      ]);

      const edit = await request(server)
        .patch(`/farms/${s.farmA1}`)
        .set(auth(s.tokenA))
        .send({ location: 'Ciénaga, Magdalena' });
      expect(edit.status).toBe(200);
      expect(edit.body.data.location).toBe('Ciénaga, Magdalena');
      expect(edit.body.data.name).toBe('Estanque Norte');

      const one = await request(server)
        .get(`/farms/${s.farmA1}`)
        .set(auth(s.tokenA));
      expect(one.body.data.location).toBe('Ciénaga, Magdalena');
    });

    it('validates input and rejects duplicate names (case-insensitive)', async () => {
      const post = (body: object) =>
        request(server).post('/farms').set(auth(s.tokenA)).send(body);
      expect((await post({ name: '', location: 'x' })).status).toBe(400);
      expect((await post({ name: 'Nueva' })).status).toBe(400);
      expect(
        (await post({ name: 'Nueva', location: 'x', companyId: s.companyB }))
          .status,
      ).toBe(403);
      const dup = await post({ name: 'estanque norte', location: 'otro' });
      expect(dup.status).toBe(409);
      expect(dup.body.message).toMatch(/Estanque Norte/);

      const rename = await request(server)
        .patch(`/farms/${s.farmA2}`)
        .set(auth(s.tokenA))
        .send({ name: 'ESTANQUE NORTE' });
      expect(rename.status).toBe(409);
      // Renaming to its own name (different case) is fine.
      const own = await request(server)
        .patch(`/farms/${s.farmA2}`)
        .set(auth(s.tokenA))
        .send({ name: 'ESTANQUE SUR' });
      expect(own.status).toBe(200);
    });

    it('allows the same farm name in different companies', async () => {
      const res = await request(server)
        .post('/farms')
        .set(auth(s.tokenB))
        .send({ name: 'Estanque Norte', location: 'Cartagena' });
      expect(res.status).toBe(201);
      s.farmB1 = res.body.data.id;
    });

    it('isolates companies: another company cannot see or touch a farm', async () => {
      const list = await request(server).get('/farms').set(auth(s.tokenB));
      expect(list.body.data).toHaveLength(1);
      expect(list.body.data[0].id).toBe(s.farmB1);

      for (const [method, path, body] of [
        ['get', `/farms/${s.farmA1}`, undefined],
        ['patch', `/farms/${s.farmA1}`, { name: 'Robada' }],
        ['patch', `/farms/${s.farmA1}/deactivate`, undefined],
      ] as const) {
        const res = await request(server)
          [method](path)
          .set(auth(s.tokenB))
          .send(body);
        expect(res.status).toBe(404);
      }
      expect(
        (
          await request(server)
            .get(`/farms?companyId=${s.companyA}`)
            .set(auth(s.tokenB))
        ).status,
      ).toBe(403);
    });

    it('lets operators read farms but not change them', async () => {
      expect(
        (await request(server).get('/farms').set(auth(s.tokenOp))).body.data,
      ).toHaveLength(2);
      const post = await request(server)
        .post('/farms')
        .set(auth(s.tokenOp))
        .send({ name: 'Pirata', location: 'x' });
      expect(post.status).toBe(403);
      expect(
        (
          await request(server)
            .patch(`/farms/${s.farmA1}/deactivate`)
            .set(auth(s.tokenOp))
        ).status,
      ).toBe(403);
    });

    it('requires authentication and a valid id', async () => {
      expect((await request(server).get('/farms')).status).toBe(401);
      expect(
        (await request(server).get('/farms/not-a-uuid').set(auth(s.tokenA)))
          .status,
      ).toBe(400);
    });
  });

  describe('deactivation guard (INSTRUCTIONS.md 4.8)', () => {
    it('blocks deactivation while the farm has an active cycle', async () => {
      farmsWithActiveCycle.add(s.farmA1);
      const res = await request(server)
        .patch(`/farms/${s.farmA1}/deactivate`)
        .set(auth(s.tokenA));
      expect(res.status).toBe(409);
      expect(res.body.success).toBe(false);
      expect(res.body.message).toMatch(/Estanque Norte.*ciclo activo/);

      const still = await request(server)
        .get(`/farms/${s.farmA1}`)
        .set(auth(s.tokenA));
      expect(still.body.data.isActive).toBe(true);
    });

    it('soft-deactivates once no cycle is active, keeping the row', async () => {
      farmsWithActiveCycle.delete(s.farmA1);
      const res = await request(server)
        .patch(`/farms/${s.farmA1}/deactivate`)
        .set(auth(s.tokenA));
      expect(res.status).toBe(200);
      expect(res.body.data.isActive).toBe(false);

      const ds = app.get(DataSource);
      const [row] = await ds.query(
        'SELECT "isActive", "deletedAt" FROM farms WHERE id = $1',
        [s.farmA1],
      );
      expect(row).toEqual({ isActive: false, deletedAt: null });

      // Hidden by default, visible on request; idempotent; not editable.
      const active = await request(server).get('/farms').set(auth(s.tokenA));
      expect(active.body.data.map((f: { id: string }) => f.id)).toEqual([
        s.farmA2,
      ]);
      const all = await request(server)
        .get('/farms?includeInactive=true')
        .set(auth(s.tokenA));
      expect(all.body.data).toHaveLength(2);
      expect(
        (
          await request(server)
            .patch(`/farms/${s.farmA1}/deactivate`)
            .set(auth(s.tokenA))
        ).status,
      ).toBe(200);
      expect(
        (
          await request(server)
            .patch(`/farms/${s.farmA1}`)
            .set(auth(s.tokenA))
            .send({ name: 'Zombi' })
        ).status,
      ).toBe(409);

      // Audit trail: CREATE, UPDATE, DELETE.
      const audit = await ds.query(
        `SELECT action FROM audit_logs WHERE "entityName" = 'Farm' AND "entityId" = $1 ORDER BY timestamp`,
        [s.farmA1],
      );
      expect(audit.map((a: { action: string }) => a.action)).toEqual([
        'CREATE',
        'UPDATE',
        'DELETE',
      ]);
    });
  });
});
