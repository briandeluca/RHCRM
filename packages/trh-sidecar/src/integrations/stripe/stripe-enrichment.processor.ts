import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { StripeService } from './stripe.service';

@Processor('trh-stripe-enrichment')
export class StripeEnrichmentProcessor extends WorkerHost {
  private readonly logger = new Logger(StripeEnrichmentProcessor.name);

  constructor(private readonly stripeService: StripeService) {
    super();
  }

  async process(job: Job): Promise<void> {
    this.logger.log(`Running Stripe daily enrichment (job ${job.id})`);
    const stats = await this.stripeService.runDailyEnrichment();
    this.logger.log(`Enrichment complete: ${stats.updated} updated, ${stats.errors} errors`);
  }
}
