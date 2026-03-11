import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { CalendlyService, CalendlyWebhookEnvelope } from './calendly.service';

@Processor('trh-calendly-sync')
export class CalendlyProcessor extends WorkerHost {
  private readonly logger = new Logger(CalendlyProcessor.name);

  constructor(private readonly calendlyService: CalendlyService) {
    super();
  }

  async process(job: Job): Promise<void> {
    const envelope = job.data as CalendlyWebhookEnvelope;
    const inviteeUri = envelope.payload?.uri || 'unknown';
    this.logger.log(`Processing Calendly ${envelope.event} for ${inviteeUri} (job ${job.id})`);

    try {
      await this.calendlyService.processWebhook(envelope);
    } catch (err) {
      this.logger.error(`Calendly processing failed for ${inviteeUri}: ${err}`);
      throw err; // BullMQ will retry
    }
  }
}
