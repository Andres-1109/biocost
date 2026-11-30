import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAuditLog1796065097129 implements MigrationInterface {
  name = 'CreateAuditLog1796065097129';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TYPE "public"."audit_action" AS ENUM('CREATE', 'UPDATE', 'DELETE', 'ADJUST')`,
    );
    await queryRunner.query(
      `CREATE TABLE "audit_logs" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "userId" uuid, "action" "public"."audit_action" NOT NULL, "entityName" character varying(100) NOT NULL, "entityId" character varying(100) NOT NULL, "previousValue" jsonb, "newValue" jsonb, "timestamp" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_1bb179d048bbc581caa3b013439" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_88dcc148d532384790ab874c3d" ON "audit_logs"  ("timestamp") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_cfa83f61e4d27a87fcae1e025a" ON "audit_logs"  ("userId") `,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_c0ec52f017ac513f07ee6e749e" ON "audit_logs"  ("entityName", "entityId") `,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_c0ec52f017ac513f07ee6e749e"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_cfa83f61e4d27a87fcae1e025a"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_88dcc148d532384790ab874c3d"`,
    );
    await queryRunner.query(`DROP TABLE "audit_logs"`);
    await queryRunner.query(`DROP TYPE "public"."audit_action"`);
  }
}
