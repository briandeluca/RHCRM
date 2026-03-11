import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { LicenseDbService } from './license-db.service';

@Processor('license-sync')
export class LicenseDbProcessor extends WorkerHost {
  private readonly logger = new Logger(LicenseDbProcessor.name);

  constructor(private readonly licenseDbService: LicenseDbService) {
    super();
  }

  async process(job: Job): Promise<void> {
    this.logger.log(`Processing license sync job ${job.id}`);
    const stats = await this.licenseDbService.runSync();
    this.logger.log(
      `Job ${job.id} complete: ${stats.created} created, ${stats.updated} updated, ${stats.errors} errors`,
    );
  }
}
