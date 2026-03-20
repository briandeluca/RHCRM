import { Module, OnModuleInit, Logger } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule, InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { CustomerioService } from './customerio.service';
import { CustomerioWebhookController } from './customerio-webhook.controller';
import { CustomerioActivityProcessor } from './customerio-activity.processor';
import { CustomerioSyncProcessor } from './customerio-sync.processor';
import { CustomerioTrackingSyncService } from './customerio-tracking-sync.service';
import { CustomerioTrackingSyncProcessor } from './customerio-tracking-sync.processor';
import { CustomerioLifecycleService } from './customerio-lifecycle.service';
import { CustomerioPersonStateEntity } from './entities/customerio-person-state.entity';
import { CustomerioEmailMetricsEntity } from './entities/customerio-email-metrics.entity';
import { AuditLogEntity } from '../audit-log/audit-log.entity';
import { AuditLogService } from '../audit-log/audit-log.service';
import { SyncStatusEntity } from '../sync-status/sync-status.entity';
import { SyncStatusService } from '../sync-status/sync-status.service';
import { IntegrationConfigModule } from '../../admin/integration-config.module';
import { TrackingSessionEntity } from '../../tracking/entities/tracking-session.entity';
import { TrackingPageviewEntity } from '../../tracking/entities/tracking-pageview.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      AuditLogEntity,
      SyncStatusEntity,
      CustomerioPersonStateEntity,
      CustomerioEmailMetricsEntity,
      TrackingSessionEntity,
      TrackingPageviewEntity,
    ]),
    BullModule.registerQueue(
      { name: 'trh-customerio-activity' },
      { name: 'trh-customerio-sync' },
      { name: 'trh-customerio-tracking-sync' },
    ),
    IntegrationConfigModule,
  ],
  controllers: [CustomerioWebhookController],
  providers: [
    CustomerioService,
    CustomerioActivityProcessor,
    CustomerioSyncProcessor,
    CustomerioTrackingSyncService,
    CustomerioTrackingSyncProcessor,
    CustomerioLifecycleService,
    AuditLogService,
    SyncStatusService,
  ],
  exports: [CustomerioService, CustomerioTrackingSyncService],
})
export class CustomerioModule implements OnModuleInit {
  private readonly logger = new Logger(CustomerioModule.name);

  constructor(
    @InjectQueue('trh-customerio-sync') private readonly syncQueue: Queue,
  ) {}

  async onModuleInit(): Promise<void> {
    // Schedule daily batch sync at 3 AM
    await this.syncQueue.upsertJobScheduler(
      'customerio-daily-sync',
      { pattern: '0 3 * * *' },
      { name: 'customerio-daily-sync' },
    );
    this.logger.log('Scheduled Customer.io daily sync at 3:00 AM');
  }
}
