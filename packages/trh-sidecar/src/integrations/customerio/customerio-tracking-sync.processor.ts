import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { CustomerioTrackingSyncService } from './customerio-tracking-sync.service';
import { SyncStatusService } from '../sync-status/sync-status.service';

@Processor('trh-customerio-tracking-sync')
export class CustomerioTrackingSyncProcessor extends WorkerHost {
  private readonly logger = new Logger(CustomerioTrackingSyncProcessor.name);

  constructor(
    private readonly trackingSync: CustomerioTrackingSyncService,
    private readonly syncStatus: SyncStatusService,
  ) {
    super();
  }

  async process(job: Job): Promise<void> {
    try {
      if (job.name === 'sync-visitor') {
        // Triggered by identity resolution — sync sessions for a specific visitor
        const { visitorId } = job.data as { visitorId: string };
        this.logger.log(`Syncing tracking sessions for visitor ${visitorId} to Customer.io`);
        await this.trackingSync.syncSessionsForVisitor(visitorId);
      } else {
        // Manual trigger or scheduled — sync all pending sessions
        this.logger.log(`Syncing pending tracking sessions to Customer.io (job ${job.id})`);
        const synced = await this.trackingSync.syncPendingSessions();
        this.logger.log(`Customer.io tracking sync complete: ${synced} sessions synced`);
      }

      await this.syncStatus.markSuccess('customerio-tracking-sync');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await this.syncStatus.markError('customerio-tracking-sync', msg);
      this.logger.error(`Customer.io tracking sync failed: ${msg}`);
      throw err;
    }
  }
}
