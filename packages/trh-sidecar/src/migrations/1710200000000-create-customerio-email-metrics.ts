import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateCustomerioEmailMetrics1710200000000 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "trh_customerio_email_metrics" (
        "person_id" varchar(64) PRIMARY KEY,
        "emails_sent" int NOT NULL DEFAULT 0,
        "emails_opened" int NOT NULL DEFAULT 0,
        "emails_clicked" int NOT NULL DEFAULT 0,
        "emails_bounced" int NOT NULL DEFAULT 0,
        "emails_unsubscribed" int NOT NULL DEFAULT 0,
        "emails_complained" int NOT NULL DEFAULT 0,
        "last_email_sent_at" timestamptz,
        "last_email_opened_at" timestamptz,
        "last_email_clicked_at" timestamptz,
        "updated_at" timestamptz NOT NULL DEFAULT now()
      );
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "trh_customerio_email_metrics";`);
  }
}
