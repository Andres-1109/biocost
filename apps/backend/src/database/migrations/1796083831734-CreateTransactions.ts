import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateTransactions1796083831734 implements MigrationInterface {
  name = 'CreateTransactions1796083831734';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."transaction_type" AS ENUM('INGRESO', 'EGRESO')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."transaction_category" AS ENUM('ALEVINOS', 'ALIMENTO_CONCENTRADO', 'INSUMOS_QUIMICOS', 'MANO_DE_OBRA', 'MANTENIMIENTO', 'SERVICIOS', 'TRANSPORTE', 'OTROS', 'VENTA_PESCADO', 'VENTA_SUBPRODUCTOS', 'OTROS_INGRESOS')`,
    );
    await queryRunner.query(
      `CREATE TYPE "public"."sync_status" AS ENUM('SINCRONIZADA', 'RECHAZADA')`,
    );
    await queryRunner.query(
      `CREATE TABLE "transactions" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP WITH TIME ZONE, "companyId" uuid NOT NULL, "cycleId" uuid, "type" "public"."transaction_type" NOT NULL, "categoria" "public"."transaction_category" NOT NULL, "insumoId" uuid, "proveedorId" uuid, "especieId" uuid, "tipoServicioId" uuid, "cantidadPeces" integer, "monto" numeric(16,2) NOT NULL, "cantidad" numeric(14,3), "unidad" character varying(20), "fecha" date NOT NULL, "descripcion" text, "facturaUrl" character varying(255), "registradoPorUserId" uuid NOT NULL, "offlineUuid" uuid, "syncStatus" "public"."sync_status", CONSTRAINT "CHK_d022c1448e2e798752c1fc94b2" CHECK ("cantidadPeces" IS NULL OR "cantidadPeces" > 0), CONSTRAINT "CHK_8bb2c23bfd7d2b480a6c0e9d3a" CHECK (("categoria" IN ('ALIMENTO_CONCENTRADO', 'INSUMOS_QUIMICOS')) = ("cycleId" IS NULL)), CONSTRAINT "CHK_c39acfd9842d344722fb350a18" CHECK ("monto" > 0), CONSTRAINT "PK_a219afd8dd77ed80f5a862f1db9" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_9f794c927116a3b244333262e0" ON "transactions"  ("companyId", "offlineUuid") WHERE "offlineUuid" IS NOT NULL`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_92e285961bf754b0be9a42c30e" ON "transactions"  ("tipoServicioId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_6fe605a0b071644d6399a04266" ON "transactions"  ("especieId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_5d66344777b4615069c89e8ff4" ON "transactions"  ("insumoId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_2cd46483487b5a221fc7338b2b" ON "transactions"  ("cycleId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_f6ed92466c41533cadf90e8116" ON "transactions"  ("companyId", "fecha") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_0bea2c5610e81c109f047ef088" ON "lotes_inventario"  ("transactionId") WHERE "transactionId" IS NOT NULL`,
    );
    await queryRunner.query(
      `ALTER TABLE "lotes_inventario" ADD CONSTRAINT "FK_b46ca049fa71b4c63824db05639" FOREIGN KEY ("transactionId") REFERENCES "transactions"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" ADD CONSTRAINT "FK_2cd46483487b5a221fc7338b2b2" FOREIGN KEY ("cycleId") REFERENCES "cycles"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" ADD CONSTRAINT "FK_5d66344777b4615069c89e8ff43" FOREIGN KEY ("insumoId") REFERENCES "insumos"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" ADD CONSTRAINT "FK_3ecb449b8345290ff53ad585643" FOREIGN KEY ("proveedorId") REFERENCES "proveedores"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" ADD CONSTRAINT "FK_6fe605a0b071644d6399a042669" FOREIGN KEY ("especieId") REFERENCES "especies"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" ADD CONSTRAINT "FK_92e285961bf754b0be9a42c30ea" FOREIGN KEY ("tipoServicioId") REFERENCES "tipos_servicio"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "transactions" DROP CONSTRAINT "FK_92e285961bf754b0be9a42c30ea"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" DROP CONSTRAINT "FK_6fe605a0b071644d6399a042669"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" DROP CONSTRAINT "FK_3ecb449b8345290ff53ad585643"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" DROP CONSTRAINT "FK_5d66344777b4615069c89e8ff43"`,
    );
    await queryRunner.query(
      `ALTER TABLE "transactions" DROP CONSTRAINT "FK_2cd46483487b5a221fc7338b2b2"`,
    );
    await queryRunner.query(
      `ALTER TABLE "lotes_inventario" DROP CONSTRAINT "FK_b46ca049fa71b4c63824db05639"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_0bea2c5610e81c109f047ef088"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_f6ed92466c41533cadf90e8116"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_2cd46483487b5a221fc7338b2b"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_5d66344777b4615069c89e8ff4"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_6fe605a0b071644d6399a04266"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_92e285961bf754b0be9a42c30e"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_9f794c927116a3b244333262e0"`,
    );
    await queryRunner.query(`DROP TABLE "transactions"`);
    await queryRunner.query(`DROP TYPE "public"."sync_status"`);
    await queryRunner.query(`DROP TYPE "public"."transaction_category"`);
    await queryRunner.query(`DROP TYPE "public"."transaction_type"`);
  }
}
