import { Module, OnModuleInit, Logger } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { WebflowWebhookController } from './webflow.controller';
import { WebflowService } from './webflow.service';
import { WebflowProcessor } from './webflow.processor';
import { AuditLogEntity } from '../audit-log/audit-log.entity';
import { AuditLogService } from '../audit-log/audit-log.service';
import { CustomerioModule } from '../customerio/customerio.module';
import { TrackingModule } from '../../tracking/tracking.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([AuditLogEntity]),
    BullModule.registerQueue({ name: 'trh-webflow-sync' }),
    CustomerioModule,
    TrackingModule,
  ],
  controllers: [WebflowWebhookController],
  providers: [
    WebflowService,
    WebflowProcessor,
    AuditLogService,
  ],
  exports: [WebflowService],
})
export class WebflowModule implements OnModuleInit {
  private readonly logger = new Logger(WebflowModule.name);

  async onModuleInit(): Promise<void> {
    // Webflow is webhook-only — no API key needed on the sidecar side
    this.logger.log('Webflow Forms integration active (webhook-only, no credentials required)');
  }
}
