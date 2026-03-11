import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateIntegrationConfigs1709700000000 implements MigrationInterface {
  name = 'CreateIntegrationConfigs1709700000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "trh_integration_configs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "integration_name" varchar(64) NOT NULL,
        "is_enabled" boolean NOT NULL DEFAULT false,
        "config_data" text,
        "updated_by" varchar(200),
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_trh_integration_configs" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_trh_integration_configs_name" UNIQUE ("integration_name")
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "trh_integration_configs"`);
  }
}
