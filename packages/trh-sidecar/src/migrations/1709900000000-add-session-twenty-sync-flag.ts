import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddSessionTwentySyncFlag1709900000000 implements MigrationInterface {
  name = 'AddSessionTwentySyncFlag1709900000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      ALTER TABLE "trh_tracking_sessions"
      ADD COLUMN IF NOT EXISTS "synced_to_twenty" boolean NOT NULL DEFAULT false
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_trh_tracking_sessions_sync"
      ON "trh_tracking_sessions" ("synced_to_twenty", "person_id")
      WHERE "synced_to_twenty" = false
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_trh_tracking_sessions_sync"`);
    await queryRunner.query(`ALTER TABLE "trh_tracking_sessions" DROP COLUMN IF EXISTS "synced_to_twenty"`);
  }
}
