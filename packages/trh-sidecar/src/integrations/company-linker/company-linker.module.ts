import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { CompanyLinkerService } from './company-linker.service';
import { AuditLogEntity } from '../audit-log/audit-log.entity';
import { AuditLogService } from '../audit-log/audit-log.service';

@Module({
  imports: [TypeOrmModule.forFeature([AuditLogEntity])],
  providers: [CompanyLinkerService, AuditLogService],
  exports: [CompanyLinkerService],
})
export class CompanyLinkerModule {}
