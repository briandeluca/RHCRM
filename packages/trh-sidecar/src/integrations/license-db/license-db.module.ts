import { Module, OnModuleInit, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule, InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { LicenseDbService } from './license-db.service';
import { LicenseDbProcessor } from './license-db.processor';
import { AuditLogEntity } from '../audit-log/audit-log.entity';
import { AuditLogService } from '../audit-log/audit-log.service';
import { SyncStatusEntity } from '../sync-status/sync-status.entity';
import { SyncStatusService } from '../sync-status/sync-status.service';
import { IntegrationConfigModule } from '../../admin/integration-config.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([AuditLogEntity, SyncStatusEntity]),
    BullModule.registerQueue({ name: 'license-sync' }),
    IntegrationConfigModule,
  ],
  providers: [LicenseDbService, LicenseDbProcessor, AuditLogService, SyncStatusService],
  exports: [LicenseDbService],
})
export class LicenseDbModule implements OnModuleInit {
  private readonly logger = new Logger(LicenseDbModule.name);

  constructor(
    @InjectQueue('license-sync') private readonly queue: Queue,
    private readonly config: ConfigService,
  ) {}

  async onModuleInit(): Promise<void> {
    const intervalMs = this.config.get<number>('env.licenseSyncIntervalMs')!;

    // Add a repeatable job for periodic sync
    await this.queue.upsertJobScheduler(
      'license-sync-repeatable',
      { every: intervalMs },
      { name: 'license-sync' },
    );

    this.logger.log(
      `Scheduled license sync every ${intervalMs / 1000}s (${intervalMs / 60000} min)`,
    );
  }
}
