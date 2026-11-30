import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateCycles1796077733091 implements MigrationInterface {
  name = 'CreateCycles1796077733091';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."cycle_status" AS ENUM('ACTIVO', 'CERRADO')`,
    );
    await queryRunner.query(
      `CREATE TABLE "cycles" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP WITH TIME ZONE, "farmId" uuid NOT NULL, "name" character varying(120) NOT NULL, "fechaSiembra" date NOT NULL, "fechaCosecha" date, "status" "public"."cycle_status" NOT NULL DEFAULT 'ACTIVO', "totalIngresos" numeric(16,2), "totalEgresos" numeric(16,2), "utilidadNeta" numeric(16,2), "margen" numeric(10,4), CONSTRAINT "PK_52e5eeb9c7c6e4ad1aed657967a" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_77ef58ea58be2aec70c58c7831" ON "cycles"  ("fechaSiembra") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_59fc55b5366cb11280e7c76e4b" ON "cycles"  ("farmId", "status") `,
    );
    await queryRunner.query(
      `ALTER TABLE "cycles" ADD CONSTRAINT "FK_3b3530a41c5296673e6c323d75d" FOREIGN KEY ("farmId") REFERENCES "farms"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "cycles" DROP CONSTRAINT "FK_3b3530a41c5296673e6c323d75d"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_59fc55b5366cb11280e7c76e4b"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_77ef58ea58be2aec70c58c7831"`,
    );
    await queryRunner.query(`DROP TABLE "cycles"`);
    await queryRunner.query(`DROP TYPE "public"."cycle_status"`);
  }
}
