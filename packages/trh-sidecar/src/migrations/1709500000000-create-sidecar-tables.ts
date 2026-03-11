import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateSidecarTables1709500000000 implements MigrationInterface {
  name = 'CreateSidecarTables1709500000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "trh_audit_log" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "entity_type" varchar(64) NOT NULL,
        "entity_id" varchar(64) NOT NULL,
        "action" varchar(32) NOT NULL,
        "source" varchar(64) NOT NULL,
        "changes" jsonb,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_trh_audit_log" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_trh_audit_log_entity"
        ON "trh_audit_log" ("entity_type", "entity_id")
    `);

    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "trh_sync_status" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "integration_name" varchar(64) NOT NULL,
        "last_sync_at" timestamptz,
        "last_success_at" timestamptz,
        "last_error" text,
        "is_healthy" boolean NOT NULL DEFAULT true,
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_trh_sync_status" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_trh_sync_status_name" UNIQUE ("integration_name")
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "trh_sync_status"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_trh_audit_log_entity"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "trh_audit_log"`);
  }
}
