import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateOfflineRejections1796091482098 implements MigrationInterface {
  name = 'CreateOfflineRejections1796091482098';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "offline_rejections" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "companyId" uuid NOT NULL, "offlineUuid" uuid NOT NULL, "userId" uuid NOT NULL, "cycleId" uuid, "categoria" "public"."transaction_category" NOT NULL, "monto" numeric(16,2) NOT NULL, "fecha" date NOT NULL, "reason" text NOT NULL, "statusCode" integer NOT NULL, "payload" jsonb NOT NULL, "rejectedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_ae0f6edfd4fe69df6feee41619a" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_193326ac07777b9e6ff249d4fd" ON "offline_rejections"  ("companyId", "rejectedAt") `,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_09202fbfd588e1f238d0ee89b9" ON "offline_rejections"  ("companyId", "offlineUuid") `,
    );
    await queryRunner.query(
      `ALTER TABLE "offline_rejections" ADD CONSTRAINT "FK_44f83fc9b85933c14059f8f6118" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
    await queryRunner.query(
      `ALTER TABLE "offline_rejections" ADD CONSTRAINT "FK_495c9be1d7c6a83999a2869907f" FOREIGN KEY ("cycleId") REFERENCES "cycles"("id") ON DELETE SET NULL ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "offline_rejections" DROP CONSTRAINT "FK_495c9be1d7c6a83999a2869907f"`,
    );
    await queryRunner.query(
      `ALTER TABLE "offline_rejections" DROP CONSTRAINT "FK_44f83fc9b85933c14059f8f6118"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_09202fbfd588e1f238d0ee89b9"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_193326ac07777b9e6ff249d4fd"`,
    );
    await queryRunner.query(`DROP TABLE "offline_rejections"`);
  }
}
