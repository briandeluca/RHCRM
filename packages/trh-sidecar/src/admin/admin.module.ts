import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';

import { AdminController } from './admin.controller';
import { AdminApiController } from './admin-api.controller';
import { AdminAuthGuard } from './admin-auth.guard';
import { JobQueueService } from './job-queue.service';
import { FormConfigService } from './form-config.service';
import { FormConfigEntity } from './form-config.entity';
import { IntegrationConfigModule } from './integration-config.module';

// Import shared modules that AdminApiController depends on
import { AuditLogEntity } from '../integrations/audit-log/audit-log.entity';
import { AuditLogService } from '../integrations/audit-log/audit-log.service';
import { SyncStatusEntity } from '../integrations/sync-status/sync-status.entity';
import { SyncStatusService } from '../integrations/sync-status/sync-status.service';

// Tracking entities + stats service for dashboard
import { TrackingVisitorEntity } from '../tracking/entities/tracking-visitor.entity';
import { TrackingSessionEntity } from '../tracking/entities/tracking-session.entity';
import { TrackingPageviewEntity } from '../tracking/entities/tracking-pageview.entity';
import { TrackingEventEntity } from '../tracking/entities/tracking-event.entity';
import { TrackingStatsService } from '../tracking/tracking-stats.service';
import { WebSessionSyncService } from '../tracking/web-session-sync.service';
import { TwentyApiModule } from '../twenty-api/twenty-api.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      FormConfigEntity,
      AuditLogEntity,
      SyncStatusEntity,
      TrackingVisitorEntity,
      TrackingSessionEntity,
      TrackingPageviewEntity,
      TrackingEventEntity,
    ]),
    BullModule.registerQueue(
      { name: 'trh-customerio-sync' },
      { name: 'trh-customerio-tracking-sync' },
    ),
    IntegrationConfigModule,
    TwentyApiModule,
  ],
  controllers: [AdminApiController, AdminController],
  providers: [
    AdminAuthGuard,
    JobQueueService,
    FormConfigService,
    AuditLogService,
    SyncStatusService,
    TrackingStatsService,
    WebSessionSyncService,
  ],
  exports: [FormConfigService, IntegrationConfigModule],
})
export class AdminModule {}
