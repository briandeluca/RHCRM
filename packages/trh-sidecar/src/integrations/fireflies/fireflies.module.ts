import { Module, Logger } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { FirefliesWebhookController } from './fireflies.controller';
import { FirefliesService } from './fireflies.service';
import { FirefliesProcessor } from './fireflies.processor';
import { AuditLogEntity } from '../audit-log/audit-log.entity';
import { AuditLogService } from '../audit-log/audit-log.service';
import { SyncStatusEntity } from '../sync-status/sync-status.entity';
import { SyncStatusService } from '../sync-status/sync-status.service';
import { IntegrationConfigModule } from '../../admin/integration-config.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([AuditLogEntity, SyncStatusEntity]),
    BullModule.registerQueue({ name: 'trh-fireflies-sync' }),
    IntegrationConfigModule,
  ],
  controllers: [FirefliesWebhookController],
  providers: [
    FirefliesService,
    FirefliesProcessor,
    AuditLogService,
    SyncStatusService,
  ],
  exports: [FirefliesService],
})
export class FirefliesModule {}
