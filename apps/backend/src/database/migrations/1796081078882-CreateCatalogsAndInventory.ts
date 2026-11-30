import { MigrationInterface, QueryRunner } from 'typeorm';

const CATALOG_TABLES = ['proveedores', 'especies', 'tipos_servicio', 'insumos'];

export class CreateCatalogsAndInventory1796081078882 implements MigrationInterface {
  name = 'CreateCatalogsAndInventory1796081078882';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Trigram similarity for the deduplicated typeahead (hand-written: TypeORM
    // doesn't generate extensions or GIN operator classes). pg_trgm is a
    // trusted extension (PostgreSQL 13+ and Neon), so the database owner can
    // create it without superuser rights.
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS pg_trgm`);
    await queryRunner.query(
      `CREATE TABLE "especies" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP WITH TIME ZONE, "companyId" uuid NOT NULL, "nombre" character varying(150) NOT NULL, "nombreNormalizado" character varying(150) NOT NULL, "isActive" boolean NOT NULL DEFAULT true, CONSTRAINT "PK_c9453cb57d74843ba2c7ad220ca" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_2f9b0a7681f3cf91c1f2b2ad2c" ON "especies"  ("companyId", "nombreNormalizado") `,
    );
    await queryRunner.query(
      `CREATE TABLE "proveedores" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP WITH TIME ZONE, "companyId" uuid NOT NULL, "nombre" character varying(150) NOT NULL, "nombreNormalizado" character varying(150) NOT NULL, "isActive" boolean NOT NULL DEFAULT true, "personaContacto" character varying(120), "telefono" character varying(30), "direccion" character varying(255), CONSTRAINT "PK_1dcf121f19f362fb1b4c0a493a9" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_e2f6fa68f6c06e8257b404d35c" ON "proveedores"  ("companyId", "nombreNormalizado") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."categoria_servicio" AS ENUM('MANO_DE_OBRA', 'MANTENIMIENTO')`,
    );
    await queryRunner.query(
      `CREATE TABLE "tipos_servicio" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP WITH TIME ZONE, "companyId" uuid NOT NULL, "nombre" character varying(150) NOT NULL, "nombreNormalizado" character varying(150) NOT NULL, "isActive" boolean NOT NULL DEFAULT true, "categoriaPadre" "public"."categoria_servicio" NOT NULL, CONSTRAINT "PK_1ac3dc6265fd28708743c22e44b" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_050bb92004d85304b1a7a25d6a" ON "tipos_servicio"  ("companyId", "categoriaPadre", "nombreNormalizado") `,
    );
    await queryRunner.query(
      `CREATE TABLE "existencias_peces" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP WITH TIME ZONE, "cycleId" uuid NOT NULL, "especieId" uuid NOT NULL, "cantidadActual" integer NOT NULL DEFAULT '0', CONSTRAINT "CHK_759dd3a23e9f1c6b0b5674ed5f" CHECK ("cantidadActual" >= 0), CONSTRAINT "PK_cc0dd71b77a67a8339ef03704eb" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_0132ba0180250cd7c0313e6b0b" ON "existencias_peces"  ("cycleId", "especieId") `,
    );
    await queryRunner.query(
      `CREATE TABLE "perdidas_peces" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "cycleId" uuid NOT NULL, "especieId" uuid NOT NULL, "cantidad" integer NOT NULL, "motivo" character varying(255) NOT NULL, "fecha" date NOT NULL, "registradoPorUserId" uuid NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "CHK_739b0c7686d693b5914119db0d" CHECK ("cantidad" > 0), CONSTRAINT "PK_b581b6fd4ea5efabf67f77f1ebd" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_1865c45566f732250fc9905c54" ON "perdidas_peces"  ("cycleId") `,
    );
    await queryRunner.query(
      `CREATE TABLE "ajustes_inventario" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "insumoId" uuid NOT NULL, "cantidad" numeric(14,3) NOT NULL, "motivo" character varying(255) NOT NULL, "fecha" date NOT NULL, "registradoPorUserId" uuid NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "CHK_c0842909afc6a4c4769d967105" CHECK ("cantidad" <> 0), CONSTRAINT "PK_186ce8481a7cd8dac85a71ddb01" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_dae79dba540fec9f0e729a377b" ON "ajustes_inventario"  ("insumoId") `,
    );
    await queryRunner.query(
      `CREATE TABLE "consumos_inventario" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "cycleId" uuid NOT NULL, "insumoId" uuid NOT NULL, "cantidad" numeric(14,3) NOT NULL, "costoCalculado" numeric(16,2) NOT NULL, "loteBreakdown" jsonb NOT NULL, "registradoPorUserId" uuid NOT NULL, "fecha" date NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "CHK_af17f0f48894e7abc927a155e7" CHECK ("cantidad" > 0 AND "costoCalculado" >= 0), CONSTRAINT "PK_64cc6c8c397634294c44b051f66" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_a7f5a2f936b3f2f3bbd17838c1" ON "consumos_inventario"  ("insumoId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_a9a1b3e198a1ff75e0d4526b94" ON "consumos_inventario"  ("cycleId") `,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."categoria_insumo" AS ENUM('ALIMENTO', 'QUIMICO')`,
    );
    await queryRunner.query(
      `CREATE TABLE "insumos" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP WITH TIME ZONE, "companyId" uuid NOT NULL, "nombre" character varying(150) NOT NULL, "nombreNormalizado" character varying(150) NOT NULL, "isActive" boolean NOT NULL DEFAULT true, "categoriaPadre" "public"."categoria_insumo" NOT NULL, "unidadMedidaDefault" character varying(20) NOT NULL, "umbralAlerta" numeric(14,3), CONSTRAINT "PK_b4e1b727a7b140e698e3a3dc7af" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_ef48bd5e2a2ade7a20f22c125e" ON "insumos"  ("companyId", "nombreNormalizado") `,
    );
    await queryRunner.query(
      `CREATE TABLE "inventarios" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "insumoId" uuid NOT NULL, "stock" numeric(14,3) NOT NULL DEFAULT '0', "lastUpdated" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_3cf7ca5bd3a14b50fb11d2ca0de" UNIQUE ("insumoId"), CONSTRAINT "REL_3cf7ca5bd3a14b50fb11d2ca0d" UNIQUE ("insumoId"), CONSTRAINT "PK_95497c8cd6a8604110c7a7cbf34" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE TABLE "lotes_inventario" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "insumoId" uuid NOT NULL, "proveedorId" uuid NOT NULL, "transactionId" uuid, "cantidadComprada" numeric(14,3) NOT NULL, "cantidadRestante" numeric(14,3) NOT NULL, "precioUnitario" numeric(16,4) NOT NULL, "fechaCompra" date NOT NULL, "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "CHK_fc090b351b94865eb58ffeba04" CHECK ("cantidadComprada" > 0 AND "precioUnitario" >= 0), CONSTRAINT "CHK_752dae0593ba40d0e1b2c29e03" CHECK ("cantidadRestante" >= 0 AND "cantidadRestante" <= "cantidadComprada"), CONSTRAINT "PK_d53c42ed86b9c606e6e923e36ee" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_5e036653e92dab10509b176593" ON "lotes_inventario"  ("insumoId", "fechaCompra", "createdAt") `,
    );
    await queryRunner.query(
      `ALTER TABLE "existencias_peces" ADD CONSTRAINT "FK_a8c41efb4a8adeeb61bda49641c" FOREIGN KEY ("cycleId") REFERENCES "cycles"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "existencias_peces" ADD CONSTRAINT "FK_ea1370cf310f3381ec422899031" FOREIGN KEY ("especieId") REFERENCES "especies"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "perdidas_peces" ADD CONSTRAINT "FK_1865c45566f732250fc9905c544" FOREIGN KEY ("cycleId") REFERENCES "cycles"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "perdidas_peces" ADD CONSTRAINT "FK_5f9bdec0c1fb46bdb76354f543a" FOREIGN KEY ("especieId") REFERENCES "especies"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "ajustes_inventario" ADD CONSTRAINT "FK_dae79dba540fec9f0e729a377b1" FOREIGN KEY ("insumoId") REFERENCES "insumos"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "consumos_inventario" ADD CONSTRAINT "FK_a9a1b3e198a1ff75e0d4526b94d" FOREIGN KEY ("cycleId") REFERENCES "cycles"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "consumos_inventario" ADD CONSTRAINT "FK_a7f5a2f936b3f2f3bbd17838c17" FOREIGN KEY ("insumoId") REFERENCES "insumos"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "inventarios" ADD CONSTRAINT "FK_3cf7ca5bd3a14b50fb11d2ca0de" FOREIGN KEY ("insumoId") REFERENCES "insumos"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "lotes_inventario" ADD CONSTRAINT "FK_c24bac6a65f34dce824b820dc67" FOREIGN KEY ("insumoId") REFERENCES "insumos"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "lotes_inventario" ADD CONSTRAINT "FK_74d5ffa2b8ce28fe3dc80df424c" FOREIGN KEY ("proveedorId") REFERENCES "proveedores"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    for (const table of CATALOG_TABLES) {
      await queryRunner.query(
        `CREATE INDEX "IDX_${table}_nombre_trgm" ON "${table}" USING gin ("nombreNormalizado" gin_trgm_ops)`,
      );
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of CATALOG_TABLES) {
      await queryRunner.query(`DROP INDEX "public"."IDX_${table}_nombre_trgm"`);
    }
    await queryRunner.query(
      `ALTER TABLE "lotes_inventario" DROP CONSTRAINT "FK_74d5ffa2b8ce28fe3dc80df424c"`,
    );
    await queryRunner.query(
      `ALTER TABLE "lotes_inventario" DROP CONSTRAINT "FK_c24bac6a65f34dce824b820dc67"`,
    );
    await queryRunner.query(
      `ALTER TABLE "inventarios" DROP CONSTRAINT "FK_3cf7ca5bd3a14b50fb11d2ca0de"`,
    );
    await queryRunner.query(
      `ALTER TABLE "consumos_inventario" DROP CONSTRAINT "FK_a7f5a2f936b3f2f3bbd17838c17"`,
    );
    await queryRunner.query(
      `ALTER TABLE "consumos_inventario" DROP CONSTRAINT "FK_a9a1b3e198a1ff75e0d4526b94d"`,
    );
    await queryRunner.query(
      `ALTER TABLE "ajustes_inventario" DROP CONSTRAINT "FK_dae79dba540fec9f0e729a377b1"`,
    );
    await queryRunner.query(
      `ALTER TABLE "perdidas_peces" DROP CONSTRAINT "FK_5f9bdec0c1fb46bdb76354f543a"`,
    );
    await queryRunner.query(
      `ALTER TABLE "perdidas_peces" DROP CONSTRAINT "FK_1865c45566f732250fc9905c544"`,
    );
    await queryRunner.query(
      `ALTER TABLE "existencias_peces" DROP CONSTRAINT "FK_ea1370cf310f3381ec422899031"`,
    );
    await queryRunner.query(
      `ALTER TABLE "existencias_peces" DROP CONSTRAINT "FK_a8c41efb4a8adeeb61bda49641c"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_5e036653e92dab10509b176593"`,
    );
    await queryRunner.query(`DROP TABLE "lotes_inventario"`);
    await queryRunner.query(`DROP TABLE "inventarios"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_ef48bd5e2a2ade7a20f22c125e"`,
    );
    await queryRunner.query(`DROP TABLE "insumos"`);
    await queryRunner.query(`DROP TYPE "public"."categoria_insumo"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_a9a1b3e198a1ff75e0d4526b94"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_a7f5a2f936b3f2f3bbd17838c1"`,
    );
    await queryRunner.query(`DROP TABLE "consumos_inventario"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_dae79dba540fec9f0e729a377b"`,
    );
    await queryRunner.query(`DROP TABLE "ajustes_inventario"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_1865c45566f732250fc9905c54"`,
    );
    await queryRunner.query(`DROP TABLE "perdidas_peces"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_0132ba0180250cd7c0313e6b0b"`,
    );
    await queryRunner.query(`DROP TABLE "existencias_peces"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_050bb92004d85304b1a7a25d6a"`,
    );
    await queryRunner.query(`DROP TABLE "tipos_servicio"`);
    await queryRunner.query(`DROP TYPE "public"."categoria_servicio"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_e2f6fa68f6c06e8257b404d35c"`,
    );
    await queryRunner.query(`DROP TABLE "proveedores"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_2f9b0a7681f3cf91c1f2b2ad2c"`,
    );
    await queryRunner.query(`DROP TABLE "especies"`);
  }
}
