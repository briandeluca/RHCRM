import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between, FindOptionsWhere } from 'typeorm';
import { AuditLogEntity } from './audit-log.entity';

export type AuditLogFilter = {
  source?: string;
  entityType?: string;
  entityId?: string;
  action?: string;
  fromDate?: Date;
  toDate?: Date;
  page: number;
  limit: number;
};

@Injectable()
export class AuditLogService {
  private readonly logger = new Logger(AuditLogService.name);

  constructor(
    @InjectRepository(AuditLogEntity)
    private readonly repo: Repository<AuditLogEntity>,
  ) {}

  async log(
    entityType: string,
    entityId: string,
    action: string,
    source: string,
    changes?: Record<string, unknown>,
  ): Promise<AuditLogEntity> {
    const entry = this.repo.create({
      entityType,
      entityId,
      action,
      source,
      changes,
    });
    const saved = await this.repo.save(entry);
    this.logger.debug(`Audit: ${action} ${entityType}/${entityId} via ${source}`);
    return saved;
  }

  async findByEntity(
    entityType: string,
    entityId: string,
    limit = 50,
  ): Promise<AuditLogEntity[]> {
    return this.repo.find({
      where: { entityType, entityId },
      order: { createdAt: 'DESC' },
      take: limit,
    });
  }

  async findRecent(limit = 20): Promise<AuditLogEntity[]> {
    return this.repo.find({
      order: { createdAt: 'DESC' },
      take: limit,
    });
  }

  async findBySource(source: string, limit = 50): Promise<AuditLogEntity[]> {
    return this.repo.find({
      where: { source },
      order: { createdAt: 'DESC' },
      take: limit,
    });
  }

  async findFiltered(
    filter: AuditLogFilter,
  ): Promise<{ data: AuditLogEntity[]; total: number }> {
    const where: FindOptionsWhere<AuditLogEntity> = {};

    if (filter.source) where.source = filter.source;
    if (filter.entityType) where.entityType = filter.entityType;
    if (filter.entityId) where.entityId = filter.entityId;
    if (filter.action) where.action = filter.action;

    if (filter.fromDate && filter.toDate) {
      where.createdAt = Between(filter.fromDate, filter.toDate);
    }

    const [data, total] = await this.repo.findAndCount({
      where,
      order: { createdAt: 'DESC' },
      skip: filter.page * filter.limit,
      take: filter.limit,
    });

    return { data, total };
  }
}
