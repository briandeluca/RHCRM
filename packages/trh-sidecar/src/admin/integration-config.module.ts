import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { IntegrationConfigEntity } from './integration-config.entity';
import { IntegrationConfigService } from './integration-config.service';

/**
 * Shared module for IntegrationConfigService.
 * Import this in any module that needs to resolve integration credentials
 * (DB-first with env var fallback).
 */
@Module({
  imports: [TypeOrmModule.forFeature([IntegrationConfigEntity])],
  providers: [IntegrationConfigService],
  exports: [IntegrationConfigService],
})
export class IntegrationConfigModule {}
