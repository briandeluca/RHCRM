import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAiAndFormTables1709600000000 implements MigrationInterface {
  name = 'CreateAiAndFormTables1709600000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // AI Skills table
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "trh_ai_skills" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "name" varchar(200) NOT NULL,
        "description" text,
        "category" varchar(50) NOT NULL,
        "content" text NOT NULL,
        "tokenCount" integer,
        "isActive" boolean NOT NULL DEFAULT true,
        "version" integer NOT NULL DEFAULT 1,
        "createdBy" varchar(200),
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_trh_ai_skills" PRIMARY KEY ("id")
      )
    `);

    // AI Workflows table
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "trh_ai_workflows" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "name" varchar(200) NOT NULL,
        "description" text,
        "isActive" boolean NOT NULL DEFAULT true,
        "entityType" varchar(50) NOT NULL,
        "triggers" jsonb NOT NULL DEFAULT '[]',
        "contextConfig" jsonb NOT NULL DEFAULT '{}',
        "skillIds" uuid[] NOT NULL DEFAULT '{}',
        "systemPrompt" text NOT NULL,
        "userPromptTemplate" text NOT NULL,
        "model" varchar(100) NOT NULL DEFAULT 'claude-sonnet-4-5-20250929',
        "temperature" decimal(2,1) NOT NULL DEFAULT 0.3,
        "maxTokens" integer NOT NULL DEFAULT 2000,
        "outputConfig" jsonb NOT NULL DEFAULT '{}',
        "outputSchema" jsonb,
        "createdBy" varchar(200),
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        "updatedAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_trh_ai_workflows" PRIMARY KEY ("id")
      )
    `);

    // AI Workflow Runs table
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "trh_ai_workflow_runs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "workflowId" uuid NOT NULL,
        "entityType" varchar(50) NOT NULL,
        "entityId" varchar(100) NOT NULL,
        "triggerType" varchar(50) NOT NULL,
        "status" varchar(20) NOT NULL DEFAULT 'pending',
        "contextSnapshot" jsonb,
        "llmResponse" jsonb,
        "fieldsWritten" jsonb,
        "errorMessage" text,
        "startedAt" timestamptz,
        "completedAt" timestamptz,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_trh_ai_workflow_runs" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_trh_ai_workflow_runs_workflow"
        ON "trh_ai_workflow_runs" ("workflowId")
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_trh_ai_workflow_runs_entity"
        ON "trh_ai_workflow_runs" ("entityType", "entityId")
    `);

    // AI Usage Log table
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "trh_ai_usage_log" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "workflowId" uuid,
        "workflowName" varchar(200),
        "entityType" varchar(50),
        "entityId" varchar(100),
        "model" varchar(100),
        "inputTokens" integer NOT NULL DEFAULT 0,
        "outputTokens" integer NOT NULL DEFAULT 0,
        "costUsd" decimal(8,4) NOT NULL DEFAULT 0,
        "durationMs" integer NOT NULL DEFAULT 0,
        "success" boolean NOT NULL DEFAULT true,
        "errorMessage" text,
        "createdAt" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_trh_ai_usage_log" PRIMARY KEY ("id")
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_trh_ai_usage_log_workflow"
        ON "trh_ai_usage_log" ("workflowId")
    `);

    // Form Configs table
    await queryRunner.query(`
      CREATE TABLE IF NOT EXISTS "trh_form_configs" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "form_name" varchar(200) NOT NULL,
        "display_name" varchar(200),
        "lifecycle_stage" varchar(50) NOT NULL DEFAULT 'LEAD',
        "customer_io_event" varchar(100),
        "create_opportunity" boolean NOT NULL DEFAULT false,
        "opportunity_pipeline" varchar(100),
        "notify_owner" boolean NOT NULL DEFAULT false,
        "is_active" boolean NOT NULL DEFAULT true,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_trh_form_configs" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_trh_form_configs_name" UNIQUE ("form_name")
      )
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE IF EXISTS "trh_form_configs"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_trh_ai_usage_log_workflow"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "trh_ai_usage_log"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_trh_ai_workflow_runs_entity"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_trh_ai_workflow_runs_workflow"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "trh_ai_workflow_runs"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "trh_ai_workflows"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "trh_ai_skills"`);
  }
}
