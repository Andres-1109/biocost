import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddConsumoOfflineUuid1796877726360 implements MigrationInterface {
  name = 'AddConsumoOfflineUuid1796877726360';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "consumos_inventario" ADD "offlineUuid" uuid`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_a97ef79176eb3081197f6289b2" ON "consumos_inventario"  ("offlineUuid") WHERE "offlineUuid" IS NOT NULL`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_a97ef79176eb3081197f6289b2"`,
    );
    await queryRunner.query(
      `ALTER TABLE "consumos_inventario" DROP COLUMN "offlineUuid"`,
    );
  }
}
