import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateFarms1796075181690 implements MigrationInterface {
  name = 'CreateFarms1796075181690';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `CREATE TABLE "farms" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "createdAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updatedAt" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "deletedAt" TIMESTAMP WITH TIME ZONE, "companyId" uuid NOT NULL, "name" character varying(120) NOT NULL, "location" character varying(255) NOT NULL, "isActive" boolean NOT NULL DEFAULT true, CONSTRAINT "PK_39aff9c35006b14025bba5a43d9" PRIMARY KEY ("id"))`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_eacf91deb69dfe10df138ae961" ON "farms"  ("companyId") `,
    );
    await queryRunner.query(
      `ALTER TABLE "farms" ADD CONSTRAINT "FK_eacf91deb69dfe10df138ae9617" FOREIGN KEY ("companyId") REFERENCES "companies"("id") ON DELETE RESTRICT ON UPDATE NO ACTION`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "farms" DROP CONSTRAINT "FK_eacf91deb69dfe10df138ae9617"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_eacf91deb69dfe10df138ae961"`,
    );
    await queryRunner.query(`DROP TABLE "farms"`);
  }
}
