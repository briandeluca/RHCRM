import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSessionCustomerioSyncFlag1710000000000 implements MigrationInterface {
  name = 'AddSessionCustomerioSyncFlag1710000000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "trh_tracking_sessions"
      ADD COLUMN IF NOT EXISTS "synced_to_customerio" boolean NOT NULL DEFAULT false
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_trh_tracking_sessions_cio_sync"
      ON "trh_tracking_sessions" ("synced_to_customerio", "person_id")
      WHERE "synced_to_customerio" = false AND "person_id" IS NOT NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_trh_tracking_sessions_cio_sync"`);
    await queryRunner.query(`ALTER TABLE "trh_tracking_sessions" DROP COLUMN IF EXISTS "synced_to_customerio"`);
  }
}
