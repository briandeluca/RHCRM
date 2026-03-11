import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { FirefliesService, FirefliesWebhookPayload } from './fireflies.service';
import { SyncStatusService } from '../sync-status/sync-status.service';

@Processor('trh-fireflies-sync')
export class FirefliesProcessor extends WorkerHost {
  private readonly logger = new Logger(FirefliesProcessor.name);

  constructor(
    private readonly firefliesService: FirefliesService,
    private readonly syncStatus: SyncStatusService,
  ) {
    super();
  }

  async process(job: Job): Promise<void> {
    // Manual or scheduled sync — fetch and process recent transcripts
    if (job.name === 'manual-trigger' || job.name === 'fireflies-sync' || job.name === 'scheduled-sync') {
      this.logger.log(`Running Fireflies sync (${job.name}, job ${job.id})`);
      try {
        const stats = await this.firefliesService.syncRecentTranscripts();
        await this.syncStatus.markSuccess('fireflies');
        this.logger.log(
          `Fireflies sync complete: ${stats.processed} processed, ${stats.skipped} skipped, ${stats.errors} errors`,
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        await this.syncStatus.markError('fireflies', msg);
        this.logger.error(`Fireflies sync failed: ${msg}`);
        throw err;
      }
      return;
    }

    // Webhook-triggered transcript processing
    const payload = job.data as FirefliesWebhookPayload;
    this.logger.log(`Processing Fireflies transcript: ${payload.meetingId} (job ${job.id})`);

    try {
      await this.firefliesService.processTranscript(payload);
      await this.syncStatus.markSuccess('fireflies');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await this.syncStatus.markError('fireflies', msg);
      this.logger.error(`Failed to process transcript ${payload.meetingId}: ${msg}`);
      throw err; // BullMQ will retry based on queue config
    }
  }
}
