import { Module, OnModuleInit, Logger } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { CalendlyWebhookController } from './calendly.controller';
import { CalendlyService } from './calendly.service';
import { CalendlyProcessor } from './calendly.processor';
import { AuditLogEntity } from '../audit-log/audit-log.entity';
import { AuditLogService } from '../audit-log/audit-log.service';
import { CustomerioModule } from '../customerio/customerio.module';
import { IntegrationConfigModule } from '../../admin/integration-config.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([AuditLogEntity]),
    BullModule.registerQueue({ name: 'trh-calendly-sync' }),
    CustomerioModule,
    IntegrationConfigModule,
  ],
  controllers: [CalendlyWebhookController],
  providers: [
    CalendlyService,
    CalendlyProcessor,
    AuditLogService,
  ],
  exports: [CalendlyService],
})
export class CalendlyModule implements OnModuleInit {
  private readonly logger = new Logger(CalendlyModule.name);

  async onModuleInit(): Promise<void> {
    this.logger.log('Calendly integration active (webhook receiver + optional API key for subscription management)');
  }
}
