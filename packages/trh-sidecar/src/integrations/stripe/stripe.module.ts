import { Module, OnModuleInit, Logger } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule, InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { StripeWebhookController } from './stripe.controller';
import { StripeService } from './stripe.service';
import { StripeProcessor } from './stripe.processor';
import { StripeEnrichmentProcessor } from './stripe-enrichment.processor';
import { AuditLogEntity } from '../audit-log/audit-log.entity';
import { AuditLogService } from '../audit-log/audit-log.service';
import { SyncStatusEntity } from '../sync-status/sync-status.entity';
import { SyncStatusService } from '../sync-status/sync-status.service';
import { CompanyLinkerModule } from '../company-linker/company-linker.module';
import { IntegrationConfigModule } from '../../admin/integration-config.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([AuditLogEntity, SyncStatusEntity]),
    BullModule.registerQueue(
      { name: 'trh-stripe-sync' },
      { name: 'trh-stripe-enrichment' },
    ),
    CompanyLinkerModule,
    IntegrationConfigModule,
  ],
  controllers: [StripeWebhookController],
  providers: [
    StripeService,
    StripeProcessor,
    StripeEnrichmentProcessor,
    AuditLogService,
    SyncStatusService,
  ],
  exports: [StripeService],
})
export class StripeModule implements OnModuleInit {
  private readonly logger = new Logger(StripeModule.name);

  constructor(
    @InjectQueue('trh-stripe-enrichment') private readonly enrichmentQueue: Queue,
  ) {}

  async onModuleInit(): Promise<void> {
    // Schedule daily enrichment at 2 AM (cron pattern)
    await this.enrichmentQueue.upsertJobScheduler(
      'stripe-daily-enrichment',
      { pattern: '0 2 * * *' },
      { name: 'stripe-daily-enrichment' },
    );
    this.logger.log('Scheduled Stripe daily enrichment at 2:00 AM');
  }
}
