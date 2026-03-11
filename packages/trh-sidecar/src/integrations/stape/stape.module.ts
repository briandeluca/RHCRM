import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { StapeService } from './stape.service';
import { AuditLogEntity } from '../audit-log/audit-log.entity';
import { AuditLogService } from '../audit-log/audit-log.service';
import { SyncStatusEntity } from '../sync-status/sync-status.entity';
import { SyncStatusService } from '../sync-status/sync-status.service';
import { IntegrationConfigModule } from '../../admin/integration-config.module';
import { TrackingModule } from '../../tracking/tracking.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([AuditLogEntity, SyncStatusEntity]),
    IntegrationConfigModule,
    TrackingModule,
  ],
  providers: [
    StapeService,
    AuditLogService,
    SyncStatusService,
  ],
  exports: [StapeService],
})
export class StapeModule {}
