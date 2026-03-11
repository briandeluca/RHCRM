import { Module, OnModuleInit, Logger } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule, InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { CustomerioService } from './customerio.service';
import { CustomerioWebhookController } from './customerio-webhook.controller';
import { CustomerioActivityProcessor } from './customerio-activity.processor';
import { CustomerioSyncProcessor } from './customerio-sync.processor';
import { AuditLogEntity } from '../audit-log/audit-log.entity';
import { AuditLogService } from '../audit-log/audit-log.service';
import { SyncStatusEntity } from '../sync-status/sync-status.entity';
import { SyncStatusService } from '../sync-status/sync-status.service';
import { IntegrationConfigModule } from '../../admin/integration-config.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([AuditLogEntity, SyncStatusEntity]),
    BullModule.registerQueue(
      { name: 'trh-customerio-activity' },
      { name: 'trh-customerio-sync' },
    ),
    IntegrationConfigModule,
  ],
  controllers: [CustomerioWebhookController],
  providers: [
    CustomerioService,
    CustomerioActivityProcessor,
    CustomerioSyncProcessor,
    AuditLogService,
    SyncStatusService,
  ],
  exports: [CustomerioService],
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
