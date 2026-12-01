/**
 * Idempotent demo seed (HU-33): `npm run seed` (from apps/backend or the root).
 *
 * Builds "Piscícola La Bendición (Demo)" through the app's own services, so
 * every side effect is the real one: purchase lots + stock, FIFO-costed
 * consumption, fish stock, the closing snapshot, and audit-trail entries
 * attributed to the demo users (the audit viewer has history to show).
 *
 * Running it again creates nothing: each record is found by its natural key
 * first (email, company/farm/cycle/catalog name, consumption/adjustment/loss
 * fields), and transactions carry a fixed `offlineUuid` idempotency key, so
 * the service returns the existing row instead of creating another.
 */
import { NestFactory } from '@nestjs/core';
import { createHash } from 'node:crypto';
import { DataSource, EntityManager } from 'typeorm';
import { AppModule } from '../../app.module.js';
import { hashPassword } from '../../modules/auth/password.js';
import {
  EspeciesService,
  ProveedoresService,
  TiposServicioService,
} from '../../modules/catalogs/catalogs.services.js';
import { Especie } from '../../modules/catalogs/entities/especie.entity.js';
import { Proveedor } from '../../modules/catalogs/entities/proveedor.entity.js';
import {
  CategoriaServicio,
  TipoServicio,
} from '../../modules/catalogs/entities/tipo-servicio.entity.js';
import { Company } from '../../modules/companies/entities/company.entity.js';
import { CyclesService } from '../../modules/cycles/cycles.service.js';
import {
  Cycle,
  CycleStatus,
} from '../../modules/cycles/entities/cycle.entity.js';
import { Farm } from '../../modules/farms/entities/farm.entity.js';
import { FarmsService } from '../../modules/farms/farms.service.js';
import { PerdidaPez } from '../../modules/fish-stock/entities/perdida-pez.entity.js';
import { FishStockService } from '../../modules/fish-stock/fish-stock.service.js';
import { AjusteInventario } from '../../modules/inventory/entities/ajuste-inventario.entity.js';
import { ConsumoInventario } from '../../modules/inventory/entities/consumo-inventario.entity.js';
import {
  CategoriaInsumo,
  Insumo,
} from '../../modules/inventory/entities/insumo.entity.js';
import { InsumosService } from '../../modules/inventory/insumos.service.js';
import { InventoryService } from '../../modules/inventory/inventory.service.js';
import {
  Membership,
  MembershipRole,
} from '../../modules/memberships/entities/membership.entity.js';
import { TransactionCategory } from '../../modules/transactions/entities/transaction.entity.js';
import { TransactionsService } from '../../modules/transactions/transactions.service.js';
import { User } from '../../modules/users/entities/user.entity.js';

export const DEMO_PASSWORD = 'Demo1234';
const COMPANY = 'Piscícola La Bendición (Demo)';

type Actor = {
  userId: string;
  membershipId: string;
  companyId: string;
  role: MembershipRole;
};

/** Stable UUID (v5 layout) per seed key: the transaction idempotency key. */
function seedUuid(key: string): string {
  const h = createHash('sha1').update(`biocost-seed:${key}`).digest();
  h[6] = (h[6] & 0x0f) | 0x50;
  h[8] = (h[8] & 0x3f) | 0x80;
  const x = h.subarray(0, 16).toString('hex');
  return `${x.slice(0, 8)}-${x.slice(8, 12)}-${x.slice(12, 16)}-${x.slice(16, 20)}-${x.slice(20)}`;
}

const created: Record<string, number> = {};
const count = (what: string) => (created[what] = (created[what] ?? 0) + 1);

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  const ds = app.get(DataSource);
  const farms = app.get(FarmsService);
  const cycles = app.get(CyclesService);
  const insumos = app.get(InsumosService);
  const proveedores = app.get(ProveedoresService);
  const especies = app.get(EspeciesService);
  const tipos = app.get(TiposServicioService);
  const inventory = app.get(InventoryService);
  const fish = app.get(FishStockService);
  const transactions = app.get(TransactionsService);

  // --- Users, company, memberships (repositories: no session is opened) ----
  const { admin, operator } = await ds.transaction(async (m: EntityManager) => {
    const passwordHash = await hashPassword(DEMO_PASSWORD);
    const user = async (email: string, name: string) => {
      const existing = await m.getRepository(User).findOneBy({ email });
      if (existing) return existing;
      count('users');
      return m.getRepository(User).save({ email, name, passwordHash });
    };
    const adminUser = await user('admin@demo.com', 'Ana Administradora');
    const opUser = await user('operador@demo.com', 'Olga Operadora');

    // The demo company is the one the demo admin administers.
    let membership = await m.getRepository(Membership).findOne({
      where: { userId: adminUser.id, role: MembershipRole.ADMIN },
      relations: { company: true },
    });
    let company = membership?.company ?? null;
    if (!company) {
      count('companies');
      company = await m.getRepository(Company).save({
        name: COMPANY,
        nit: '900.123.456-7',
        address: 'Tasajera, Pueblo Viejo, Magdalena',
        phone: '3001234567',
        logoUrl: null,
      });
    }
    const member = async (userId: string, role: MembershipRole) => {
      const existing = await m
        .getRepository(Membership)
        .findOneBy({ userId, companyId: company.id });
      if (existing) return existing;
      count('memberships');
      return m.getRepository(Membership).save({
        userId,
        companyId: company.id,
        role,
        puedeVerDashboard: role === MembershipRole.ADMIN,
        isActive: true,
      });
    };
    membership ??= await member(adminUser.id, MembershipRole.ADMIN);
    const opMembership = await member(opUser.id, MembershipRole.OPERADOR);
    const actor = (u: User, ms: Membership): Actor => ({
      userId: u.id,
      membershipId: ms.id,
      companyId: company.id,
      role: ms.role,
    });
    return {
      admin: actor(adminUser, membership),
      operator: actor(opUser, opMembership),
    };
  });
  const companyId = admin.companyId;

  // --- Farm and catalogs ------------------------------------------------------
  const farm =
    (await ds
      .getRepository(Farm)
      .findOneBy({ companyId, name: 'Estanque La Bendición' })) ??
    (count('farms'),
    await farms.create(admin, {
      name: 'Estanque La Bendición',
      location: 'Tasajera, Pueblo Viejo, Magdalena',
    }));

  const findOr = async <T>(
    repo: { findOneBy: (w: object) => Promise<T | null> },
    nombre: string,
    what: string,
    make: () => Promise<T>,
  ): Promise<T> => {
    const existing = await repo.findOneBy({ companyId, nombre });
    if (existing) return existing;
    count(what);
    return make();
  };
  const proveedor = (nombre: string) =>
    findOr(ds.getRepository(Proveedor), nombre, 'proveedores', () =>
      proveedores.create(admin, { nombre }),
    );
  const agro = await proveedor('Agroinsumos del Magdalena');
  const paraiso = await proveedor('Alevinos El Paraíso');
  const coop = await proveedor('Cooperativa de Pescadores de Tasajera');
  const taller = await proveedor('Taller Náutico Ciénaga');

  const mojarra = await findOr(
    ds.getRepository(Especie),
    'Mojarra roja',
    'especies',
    () => especies.create(admin, { nombre: 'Mojarra roja' }),
  );
  await findOr(ds.getRepository(Especie), 'Tilapia nilótica', 'especies', () =>
    especies.create(admin, { nombre: 'Tilapia nilótica' }),
  );
  const tipo = (nombre: string, categoriaPadre: CategoriaServicio) =>
    findOr(ds.getRepository(TipoServicio), nombre, 'tiposServicio', () =>
      tipos.create(admin, { nombre, categoriaPadre }),
    );
  const malla = await tipo('Apretar malla', CategoriaServicio.MANO_DE_OBRA);
  const aceite = await tipo(
    'Cambio de aceite del motor',
    CategoriaServicio.MANTENIMIENTO,
  );

  const insumo = (
    nombre: string,
    categoriaPadre: CategoriaInsumo,
    umbralAlerta: number,
  ) =>
    findOr(ds.getRepository(Insumo), nombre, 'insumos', () =>
      insumos.create(admin, {
        nombre,
        categoriaPadre,
        unidadMedidaDefault: 'kg',
        // Stored like the API does: numeric column as text, 3 decimals.
        umbralAlerta: umbralAlerta.toFixed(3),
      }),
    );
  const engorde = await insumo(
    'Concentrado Mojarra 32%',
    CategoriaInsumo.ALIMENTO,
    100,
  );
  const iniciacion = await insumo(
    'Concentrado Iniciación 45%',
    CategoriaInsumo.ALIMENTO,
    40,
  );
  const cal = await insumo('Cal agrícola', CategoriaInsumo.QUIMICO, 25);
  const sal = await insumo('Sal marina', CategoriaInsumo.QUIMICO, 10);

  // --- Cycles -----------------------------------------------------------------
  const cycle = async (name: string, fechaSiembra: string) => {
    const existing = await ds
      .getRepository(Cycle)
      .findOneBy({ farmId: farm.id, name });
    if (existing) return existing;
    count('cycles');
    const view = await cycles.create(admin, {
      farmId: farm.id,
      name,
      fechaSiembra,
    });
    return ds.getRepository(Cycle).findOneByOrFail({ id: view.id });
  };
  const c1 = await cycle('Ciclo 2026-1 Mojarra', '2026-03-02');
  const c2 = await cycle('Ciclo 2026-2 Mojarra', '2026-09-14');

  // --- Operations, in chronological order (FIFO depends on it) -------------
  const tx = async (
    key: string,
    by: Actor,
    body: Omit<Parameters<TransactionsService['create']>[1], 'offlineUuid'>,
  ) => {
    const { replayed } = await transactions.create(by, {
      ...body,
      offlineUuid: seedUuid(key),
    });
    if (!replayed) count('transactions');
  };
  const consume = async (
    c: Cycle,
    i: Insumo,
    cantidad: number,
    fecha: string,
    by: Actor = admin,
  ) => {
    const exists = await ds.getRepository(ConsumoInventario).findOneBy({
      cycleId: c.id,
      insumoId: i.id,
      fecha,
      cantidad: cantidad.toFixed(3),
    });
    if (exists) return;
    count('consumos');
    await inventory.consume(by, c.id, { insumoId: i.id, cantidad, fecha });
  };
  const loss = async (
    c: Cycle,
    cantidad: number,
    motivo: string,
    fecha: string,
  ) => {
    const exists = await ds
      .getRepository(PerdidaPez)
      .findOneBy({ cycleId: c.id, especieId: mojarra.id, fecha, motivo });
    if (exists) return;
    count('perdidas');
    await fish.recordLoss(operator, c.id, {
      especieId: mojarra.id,
      cantidad,
      motivo,
      fecha,
    });
  };
  const C = TransactionCategory;

  // Ciclo 2026-1: complete history, then closed.
  await tx('p1', admin, {
    categoria: C.ALIMENTO_CONCENTRADO,
    insumoId: engorde.id,
    proveedorId: agro.id,
    cantidad: 400,
    monto: 2_000_000,
    fecha: '2026-03-01',
    descripcion: 'Bultos de 40 kg',
  });
  await tx('p2', admin, {
    categoria: C.INSUMOS_QUIMICOS,
    insumoId: cal.id,
    proveedorId: agro.id,
    cantidad: 50,
    monto: 90_000,
    fecha: '2026-03-01',
  });
  await tx('c1-alevinos', admin, {
    categoria: C.ALEVINOS,
    cycleId: c1.id,
    especieId: mojarra.id,
    proveedorId: paraiso.id,
    cantidadPeces: 5000,
    monto: 1_250_000,
    fecha: '2026-03-02',
  });
  await consume(c1, cal, 30, '2026-03-05');
  await tx('c1-malla', admin, {
    categoria: C.MANO_DE_OBRA,
    cycleId: c1.id,
    tipoServicioId: malla.id,
    proveedorId: coop.id,
    cantidad: 4,
    monto: 240_000,
    fecha: '2026-04-20',
    descripcion: 'Apretar malla x4 tras la creciente',
  });
  await consume(c1, engorde, 350, '2026-04-30');
  await loss(c1, 300, 'Bajo oxígeno después de la tormenta', '2026-05-10');
  await tx('p3', admin, {
    categoria: C.ALIMENTO_CONCENTRADO,
    insumoId: engorde.id,
    proveedorId: agro.id,
    cantidad: 500,
    monto: 2_750_000,
    fecha: '2026-05-15',
    descripcion: 'Subió el precio del bulto',
  });
  await tx('c1-energia', operator, {
    categoria: C.SERVICIOS,
    cycleId: c1.id,
    monto: 320_000,
    fecha: '2026-05-31',
    descripcion: 'Energía del aireador (mayo)',
  });
  const ajusteMotivo = 'Bulto roto por humedad en la bodega';
  if (
    !(await ds
      .getRepository(AjusteInventario)
      .findOneBy({ insumoId: cal.id, motivo: ajusteMotivo }))
  ) {
    count('ajustes');
    await inventory.adjust(admin, cal.id, {
      cantidad: -2,
      motivo: ajusteMotivo,
      fecha: '2026-06-01',
    });
  }
  await tx('c1-aceite', admin, {
    categoria: C.MANTENIMIENTO,
    cycleId: c1.id,
    tipoServicioId: aceite.id,
    proveedorId: taller.id,
    cantidad: 1,
    monto: 180_000,
    fecha: '2026-06-10',
    descripcion: 'El tornillo no quería salir, se necesitaron 2 horas extra',
  });
  await tx('c1-otros', admin, {
    categoria: C.OTROS,
    cycleId: c1.id,
    monto: 60_000,
    fecha: '2026-07-15',
    descripcion: 'Análisis de calidad del agua',
  });
  // 50 kg from the March lot + 350 kg from the May lot (FIFO across lots).
  await consume(c1, engorde, 400, '2026-07-31');
  await tx('c1-transporte', operator, {
    categoria: C.TRANSPORTE,
    cycleId: c1.id,
    monto: 150_000,
    fecha: '2026-08-27',
    descripcion: 'Flete al mercado de Ciénaga',
  });
  await tx('c1-venta', admin, {
    categoria: C.VENTA_PESCADO,
    cycleId: c1.id,
    especieId: mojarra.id,
    cantidadPeces: 4700,
    cantidad: 1880,
    unidad: 'kg',
    monto: 17_860_000,
    fecha: '2026-08-27',
  });
  await tx('c1-subproductos', admin, {
    categoria: C.VENTA_SUBPRODUCTOS,
    cycleId: c1.id,
    monto: 180_000,
    fecha: '2026-08-28',
    descripcion: 'Vísceras para harina de pescado',
  });
  await tx('c1-otros-ingresos', admin, {
    categoria: C.OTROS_INGRESOS,
    cycleId: c1.id,
    monto: 100_000,
    fecha: '2026-08-28',
    descripcion: 'Venta de malla usada',
  });
  const c1Now = await ds.getRepository(Cycle).findOneByOrFail({ id: c1.id });
  if (c1Now.status === CycleStatus.ACTIVO) {
    count('cierres');
    await cycles.close(admin, c1.id, { fechaCosecha: '2026-08-28' });
  }

  // Ciclo 2026-2: active, partly registered by the operator.
  await tx('p4', admin, {
    categoria: C.ALIMENTO_CONCENTRADO,
    insumoId: iniciacion.id,
    proveedorId: agro.id,
    cantidad: 100,
    monto: 780_000,
    fecha: '2026-09-10',
  });
  await tx('p5', admin, {
    categoria: C.INSUMOS_QUIMICOS,
    insumoId: sal.id,
    proveedorId: agro.id,
    cantidad: 30,
    monto: 45_000,
    fecha: '2026-09-10',
  });
  await tx('c2-alevinos', admin, {
    categoria: C.ALEVINOS,
    cycleId: c2.id,
    especieId: mojarra.id,
    proveedorId: paraiso.id,
    cantidadPeces: 4000,
    monto: 1_080_000,
    fecha: '2026-09-14',
  });
  await loss(c2, 50, 'Mortalidad de adaptación tras la siembra', '2026-10-02');
  await tx('p6', admin, {
    categoria: C.ALIMENTO_CONCENTRADO,
    insumoId: engorde.id,
    proveedorId: agro.id,
    cantidad: 300,
    monto: 1_740_000,
    fecha: '2026-10-05',
  });
  // Leaves 15 kg of a 40 kg threshold: low-stock alert.
  await consume(c2, iniciacion, 85, '2026-10-15', operator);
  await consume(c2, sal, 10, '2026-10-16', operator);
  await tx('c2-malla', operator, {
    categoria: C.MANO_DE_OBRA,
    cycleId: c2.id,
    tipoServicioId: malla.id,
    proveedorId: coop.id,
    cantidad: 2,
    monto: 130_000,
    fecha: '2026-10-20',
  });
  await tx('c2-energia', operator, {
    categoria: C.SERVICIOS,
    cycleId: c2.id,
    monto: 300_000,
    fecha: '2026-10-31',
    descripcion: 'Energía del aireador (octubre)',
  });
  await consume(c2, engorde, 200, '2026-11-15', operator);
  await tx('c2-venta', operator, {
    categoria: C.VENTA_PESCADO,
    cycleId: c2.id,
    especieId: mojarra.id,
    cantidadPeces: 300,
    unidad: 'unidad',
    monto: 1_650_000,
    fecha: '2026-11-20',
    descripcion: 'Venta temprana por unidad a restaurante',
  });

  await app.close();

  const summary = Object.entries(created)
    .map(([k, v]) => `${k}: ${v}`)
    .join(', ');
  console.log(
    summary
      ? `Seed applied (${summary}).`
      : 'Seed already applied: nothing to create.',
  );
  console.log(
    `Demo users: admin@demo.com / ${DEMO_PASSWORD} (ADMIN), operador@demo.com / ${DEMO_PASSWORD} (OPERADOR) — company "${COMPANY}".`,
  );
}

main().catch((error: unknown) => {
  console.error('Seed failed:', error);
  process.exit(1);
});
