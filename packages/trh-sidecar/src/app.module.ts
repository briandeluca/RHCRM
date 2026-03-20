import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { envConfig } from './config/env.config';
import { HealthModule } from './health/health.module';
import { TwentyApiModule } from './twenty-api/twenty-api.module';
import { IntegrationsModule } from './integrations/integrations.module';
import { AiModule } from './ai/ai.module';
import { AdminModule } from './admin/admin.module';
import { TrackingModule } from './tracking/tracking.module';
import { AuditLogEntity } from './integrations/audit-log/audit-log.entity';
import { FormConfigEntity } from './admin/form-config.entity';
import { IntegrationConfigEntity } from './admin/integration-config.entity';
import { SyncStatusEntity } from './integrations/sync-status/sync-status.entity';
import { AiSkillEntity } from './ai/skills/skill.entity';
import { AiWorkflowEntity } from './ai/workflow/workflow.entity';
import { AiWorkflowRunEntity } from './ai/workflow/workflow-run.entity';
import { AiUsageLogEntity } from './ai/usage-log/usage-log.entity';
import { TrackingVisitorEntity } from './tracking/entities/tracking-visitor.entity';
import { TrackingSessionEntity } from './tracking/entities/tracking-session.entity';
import { TrackingPageviewEntity } from './tracking/entities/tracking-pageview.entity';
import { TrackingEventEntity } from './tracking/entities/tracking-event.entity';
import { CustomerioPersonStateEntity } from './integrations/customerio/entities/customerio-person-state.entity';
import { CustomerioEmailMetricsEntity } from './integrations/customerio/entities/customerio-email-metrics.entity';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [envConfig],
    }),

    // TypeORM for sidecar's own tables (audit_log, sync_status)
    // Uses Twenty's Postgres instance, public schema, prefixed tables
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const dbUrl = config.get<string>('env.databaseUrl')!;
        return {
          type: 'postgres' as const,
          url: dbUrl,
          entities: [
            AuditLogEntity, SyncStatusEntity,
            AiSkillEntity, AiWorkflowEntity, AiWorkflowRunEntity, AiUsageLogEntity,
            FormConfigEntity, IntegrationConfigEntity,
            TrackingVisitorEntity, TrackingSessionEntity, TrackingPageviewEntity, TrackingEventEntity,
            CustomerioPersonStateEntity,
            CustomerioEmailMetricsEntity,
          ],
          synchronize: false,
          migrationsRun: true,
          migrations: [__dirname + '/migrations/*.{ts,js}'],
        };
      },
    }),

    // BullMQ for scheduled jobs
    BullModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const redisUrl = config.get<string>('env.redisUrl')!;
        const url = new URL(redisUrl);
        return {
          connection: {
            host: url.hostname,
            port: parseInt(url.port || '6379', 10),
            username: url.username || undefined,
            password: url.password || undefined,
          },
        };
      },
    }),

    HealthModule,
    TwentyApiModule,
    IntegrationsModule,
    AiModule,
    AdminModule,
    TrackingModule,
  ],
})
export class AppModule {}
