import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuditLogEntity } from './audit-log/audit-log.entity';
import { AuditLogService } from './audit-log/audit-log.service';
import { SyncStatusEntity } from './sync-status/sync-status.entity';
import { SyncStatusService } from './sync-status/sync-status.service';
import { LicenseDbModule } from './license-db/license-db.module';
import { StripeModule } from './stripe/stripe.module';
import { FirefliesModule } from './fireflies/fireflies.module';
import { CustomerioModule } from './customerio/customerio.module';
import { Rb2bModule } from './rb2b/rb2b.module';
import { WebflowModule } from './webflow/webflow.module';
import { StapeModule } from './stape/stape.module';
import { CalendlyModule } from './calendly/calendly.module';
import { CompanyLinkerModule } from './company-linker/company-linker.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([AuditLogEntity, SyncStatusEntity]),
    CompanyLinkerModule,
    LicenseDbModule,
    StripeModule,
    FirefliesModule,
    CustomerioModule,
    Rb2bModule,
    WebflowModule,
    StapeModule,
    CalendlyModule,
  ],
  providers: [AuditLogService, SyncStatusService],
  exports: [AuditLogService, SyncStatusService, CompanyLinkerModule, LicenseDbModule, StripeModule, FirefliesModule, CustomerioModule, Rb2bModule, WebflowModule, StapeModule, CalendlyModule],
})
export class IntegrationsModule {}
