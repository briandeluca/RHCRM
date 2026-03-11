import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateCustomerioPersonState1710100000000 implements MigrationInterface {
  name = 'CreateCustomerioPersonState1710100000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "trh_customerio_person_state" (
        "person_id" varchar(64) NOT NULL,
        "last_lifecycle_stage" varchar(50),
        "last_synced_at" timestamptz,
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_trh_customerio_person_state" PRIMARY KEY ("person_id")
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "trh_customerio_person_state"`);
  }
}
