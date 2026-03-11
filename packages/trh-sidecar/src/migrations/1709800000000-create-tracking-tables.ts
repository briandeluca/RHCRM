import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateTrackingTables1709800000000 implements MigrationInterface {
  name = 'CreateTrackingTables1709800000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Visitors table
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "trh_tracking_visitors" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "visitor_id" varchar(64) NOT NULL,
        "person_id" varchar(64),
        "first_seen_at" timestamptz NOT NULL DEFAULT now(),
        "last_seen_at" timestamptz NOT NULL DEFAULT now(),
        "first_referrer" text,
        "first_landing_page" text,
        "first_utm_source" varchar(200),
        "first_utm_medium" varchar(200),
        "first_utm_campaign" varchar(200),
        "identified_at" timestamptz,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_trh_tracking_visitors" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_trh_tracking_visitors_vid" UNIQUE ("visitor_id")
      )
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_trh_tracking_visitors_person"
      ON "trh_tracking_visitors" ("person_id") WHERE "person_id" IS NOT NULL
    `);

    // Sessions table
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "trh_tracking_sessions" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "session_id" varchar(64) NOT NULL,
        "visitor_id" varchar(64) NOT NULL,
        "person_id" varchar(64),
        "started_at" timestamptz NOT NULL DEFAULT now(),
        "last_activity_at" timestamptz NOT NULL DEFAULT now(),
        "is_active" boolean NOT NULL DEFAULT true,
        "landing_page" text,
        "referrer" text,
        "referrer_type" varchar(32),
        "utm_source" varchar(200),
        "utm_medium" varchar(200),
        "utm_campaign" varchar(200),
        "utm_content" varchar(200),
        "utm_term" varchar(200),
        "click_id" varchar(500),
        "click_id_type" varchar(32),
        "pageview_count" integer NOT NULL DEFAULT 0,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_trh_tracking_sessions" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_trh_tracking_sessions_sid" UNIQUE ("session_id")
      )
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_trh_tracking_sessions_visitor_started"
      ON "trh_tracking_sessions" ("visitor_id", "started_at" DESC)
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_trh_tracking_sessions_person"
      ON "trh_tracking_sessions" ("person_id") WHERE "person_id" IS NOT NULL
    `);

    // Pageviews table
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "trh_tracking_pageviews" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "session_id" varchar(64) NOT NULL,
        "visitor_id" varchar(64) NOT NULL,
        "url" text NOT NULL,
        "path" varchar(500),
        "title" varchar(500),
        "referrer" text,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_trh_tracking_pageviews" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_trh_tracking_pageviews_session"
      ON "trh_tracking_pageviews" ("session_id")
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_trh_tracking_pageviews_visitor"
      ON "trh_tracking_pageviews" ("visitor_id")
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_trh_tracking_pageviews_created"
      ON "trh_tracking_pageviews" ("created_at")
    `);

    // Events table
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "trh_tracking_events" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "session_id" varchar(64) NOT NULL,
        "visitor_id" varchar(64) NOT NULL,
        "event_name" varchar(100) NOT NULL,
        "properties" jsonb,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_trh_tracking_events" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_trh_tracking_events_session"
      ON "trh_tracking_events" ("session_id")
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_trh_tracking_events_name"
      ON "trh_tracking_events" ("event_name")
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "trh_tracking_events"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "trh_tracking_pageviews"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "trh_tracking_sessions"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "trh_tracking_visitors"`);
  }
}
