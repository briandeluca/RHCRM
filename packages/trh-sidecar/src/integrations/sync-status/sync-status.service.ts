import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { SyncStatusEntity } from './sync-status.entity';

@Injectable()
export class SyncStatusService {
  private readonly logger = new Logger(SyncStatusService.name);

  constructor(
    @InjectRepository(SyncStatusEntity)
    private readonly repo: Repository<SyncStatusEntity>,
  ) {}

  async markSuccess(integrationName: string): Promise<void> {
    const now = new Date();
    await this.upsert(integrationName, {
      lastSyncAt: now,
      lastSuccessAt: now,
      lastError: undefined,
      isHealthy: true,
    });
    this.logger.log(`Sync success: ${integrationName}`);
  }

  async markError(integrationName: string, error: string): Promise<void> {
    await this.upsert(integrationName, {
      lastSyncAt: new Date(),
      lastError: error,
      isHealthy: false,
    });
    this.logger.error(`Sync error: ${integrationName} — ${error}`);
  }

  // All known integration names — matches BullMQ queue names
  static readonly KNOWN_INTEGRATIONS = [
    'stripe-enrichment',
    'rb2b',
    'calendly',
    'fireflies',
    'webflow',
    'customerio',
    'license-db',
    'ai-enrichment',
    'stape-sgtm',
    'gtm-tracking',
  ];

  async getAll(): Promise<SyncStatusEntity[]> {
    return this.repo.find({ order: { integrationName: 'ASC' } });
  }

  // Returns all known integrations merged with their DB records.
  // Integrations without a sync record get a placeholder.
  async getAllWithDefaults(): Promise<Partial<SyncStatusEntity>[]> {
    const dbRecords = await this.getAll();
    const dbMap = new Map(dbRecords.map((r) => [r.integrationName, r]));

    return SyncStatusService.KNOWN_INTEGRATIONS.map((name): Partial<SyncStatusEntity> => {
      const record = dbMap.get(name);
      if (record) {
        return record;
      }
      return {
        integrationName: name,
        isHealthy: true,
        lastSyncAt: undefined,
        lastSuccessAt: undefined,
        lastError: undefined,
        updatedAt: undefined,
      };
    });
  }

  async getByName(integrationName: string): Promise<SyncStatusEntity | null> {
    return this.repo.findOne({ where: { integrationName } });
  }

  private async upsert(
    integrationName: string,
    data: Partial<SyncStatusEntity>,
  ): Promise<void> {
    let record = await this.repo.findOne({ where: { integrationName } });
    if (!record) {
      record = this.repo.create({ integrationName, ...data });
    } else {
      Object.assign(record, data);
    }
    await this.repo.save(record);
  }
}
