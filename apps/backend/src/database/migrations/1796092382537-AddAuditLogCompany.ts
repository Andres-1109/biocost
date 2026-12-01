import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddAuditLogCompany1796092382537 implements MigrationInterface {
  name = 'AddAuditLogCompany1796092382537';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`ALTER TABLE "audit_logs" ADD "companyId" uuid`);
    // Backfill rows written before the column existed, from the audited
    // entity (hand-written; entityId is a varchar, hence the casts).
    const direct: [string, string][] = [
      ['Transaction', 'transactions'],
      ['Farm', 'farms'],
      ['Membership', 'memberships'],
      ['Insumo', 'insumos'],
      ['Proveedor', 'proveedores'],
      ['Especie', 'especies'],
      ['TipoServicio', 'tipos_servicio'],
    ];
    for (const [entity, table] of direct) {
      await queryRunner.query(
        `UPDATE "audit_logs" a SET "companyId" = t."companyId" FROM "${table}" t WHERE a."entityName" = $1 AND a."companyId" IS NULL AND t.id::text = a."entityId"`,
        [entity],
      );
    }
    await queryRunner.query(
      `UPDATE "audit_logs" a SET "companyId" = c.id FROM "companies" c WHERE a."entityName" = 'Company' AND a."companyId" IS NULL AND c.id::text = a."entityId"`,
    );
    await queryRunner.query(
      `UPDATE "audit_logs" a SET "companyId" = f."companyId" FROM "cycles" c JOIN "farms" f ON f.id = c."farmId" WHERE a."entityName" = 'Cycle' AND a."companyId" IS NULL AND c.id::text = a."entityId"`,
    );
    await queryRunner.query(
      `UPDATE "audit_logs" a SET "companyId" = f."companyId" FROM "cycles" c JOIN "farms" f ON f.id = c."farmId" WHERE a."entityName" = 'ExistenciaPez' AND a."companyId" IS NULL AND c.id::text = split_part(a."entityId", ':', 1)`,
    );
    await queryRunner.query(
      `UPDATE "audit_logs" a SET "companyId" = i."companyId" FROM "inventarios" v JOIN "insumos" i ON i.id = v."insumoId" WHERE a."entityName" = 'Inventario' AND a."companyId" IS NULL AND v.id::text = a."entityId"`,
    );
    await queryRunner.query(
      `UPDATE "audit_logs" a SET "companyId" = i."companyId" FROM "consumos_inventario" ci JOIN "insumos" i ON i.id = ci."insumoId" WHERE a."entityName" = 'ConsumoInventario' AND a."companyId" IS NULL AND ci.id::text = a."entityId"`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_685bf58c72ca47802fc47fe7b4" ON "audit_logs"  ("companyId", "timestamp") `,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_685bf58c72ca47802fc47fe7b4"`,
    );
    await queryRunner.query(`ALTER TABLE "audit_logs" DROP COLUMN "companyId"`);
  }
}
