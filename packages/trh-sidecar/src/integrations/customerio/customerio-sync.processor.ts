import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { TwentyApiService } from '../../twenty-api/twenty-api.service';
import { CustomerioService } from './customerio.service';
import { SyncStatusService } from '../sync-status/sync-status.service';

@Processor('trh-customerio-sync')
export class CustomerioSyncProcessor extends WorkerHost {
  private readonly logger = new Logger(CustomerioSyncProcessor.name);

  constructor(
    private readonly twentyApi: TwentyApiService,
    private readonly customerioService: CustomerioService,
    private readonly syncStatus: SyncStatusService,
  ) {
    super();
  }

  async process(job: Job): Promise<void> {
    this.logger.log(`Starting Customer.io daily sync (job ${job.id})`);

    if (!this.customerioService.isActive) {
      this.logger.warn('Customer.io not configured, skipping daily sync');
      return;
    }

    let synced = 0;
    let errors = 0;

    try {
      // Query all persons updated in the last 24 hours from Twenty
      const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const recentPersons = await this.twentyApi.findRecentlyUpdatedPersons(since);

      this.logger.log(`Found ${recentPersons.length} persons updated since ${since}`);

      for (const person of recentPersons) {
        try {
          const email = this.extractEmail(person);
          if (!email) continue;

          await this.customerioService.identifyPerson({
            id: person.id,
            email,
            firstName: (person.name as Record<string, string>)?.firstName || '',
            lastName: (person.name as Record<string, string>)?.lastName || '',
            lifecycleStage: (person.lifecycleStage as string) || '',
            leadScore: person.leadScore as number | undefined,
            companyName: person.companyName as string | undefined,
            rhSubscription: person.rhSubscription as string | undefined,
            icpFit: person.icpFit as number | undefined,
            leadSource: person.leadSource as string | undefined,
          });

          synced++;
        } catch (err) {
          errors++;
          this.logger.warn(`Failed to sync person ${person.id}: ${err}`);
        }
      }

      await this.syncStatus.markSuccess('customerio-daily-sync');
      this.logger.log(`Customer.io daily sync complete: ${synced} synced, ${errors} errors`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await this.syncStatus.markError('customerio-daily-sync', msg);
      this.logger.error(`Customer.io daily sync failed: ${msg}`);
    }
  }

  // Extract primary email from Twenty person record
  // Twenty stores emails as a composite field: { primaryEmail: string, additionalEmails: string[] }
  private extractEmail(person: Record<string, unknown>): string | null {
    const emails = person.emails as Record<string, unknown> | undefined;
    if (emails?.primaryEmail) return emails.primaryEmail as string;

    // Fallback: check if email is stored as a string field
    if (typeof person.email === 'string') return person.email;

    return null;
  }
}
