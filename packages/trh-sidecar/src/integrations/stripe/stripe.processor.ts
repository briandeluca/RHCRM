import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { StripeService } from './stripe.service';

@Processor('trh-stripe-sync')
export class StripeProcessor extends WorkerHost {
  private readonly logger = new Logger(StripeProcessor.name);

  constructor(private readonly stripeService: StripeService) {
    super();
  }

  async process(job: Job): Promise<void> {
    const { type, data } = job.data as { eventId: string; type: string; data: Record<string, unknown> };
    this.logger.log(`Processing Stripe event: ${type} (job ${job.id})`);

    switch (type) {
      case 'customer.subscription.created':
      case 'customer.subscription.updated':
        await this.stripeService.handleSubscriptionEvent(data);
        break;

      case 'customer.subscription.deleted':
        await this.stripeService.handleSubscriptionDeleted(data);
        break;

      case 'invoice.payment_failed':
        await this.stripeService.handlePaymentFailed(data);
        break;

      case 'invoice.paid':
        await this.stripeService.handlePaymentSucceeded(data);
        break;

      default:
        this.logger.debug(`Unhandled Stripe event type: ${type}`);
    }
  }
}
