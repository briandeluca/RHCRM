import { Module, OnModuleInit, Logger } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { Rb2bWebhookController } from './rb2b.controller';
import { Rb2bService } from './rb2b.service';
import { Rb2bProcessor } from './rb2b.processor';
import { AuditLogEntity } from '../audit-log/audit-log.entity';
import { AuditLogService } from '../audit-log/audit-log.service';
import { CustomerioModule } from '../customerio/customerio.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([AuditLogEntity]),
    BullModule.registerQueue({ name: 'trh-rb2b-sync' }),
    CustomerioModule,
  ],
  controllers: [Rb2bWebhookController],
  providers: [
    Rb2bService,
    Rb2bProcessor,
    AuditLogService,
  ],
  exports: [Rb2bService],
})
export class Rb2bModule implements OnModuleInit {
  private readonly logger = new Logger(Rb2bModule.name);

  async onModuleInit(): Promise<void> {
    // RB2B is webhook-only — no API key needed on the sidecar side
    this.logger.log('RB2B integration active (webhook-only, no credentials required)');
  }
}
