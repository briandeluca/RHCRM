import { Controller, Post, Body, Res, Logger, HttpStatus } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { Response } from 'express';

// Customer.io webhook payload for email activity events
export interface CustomerioWebhookPayload {
  event_type: string; // email_sent, email_opened, email_clicked, email_bounced, email_unsubscribed, email_complained
  data: {
    customer_id?: string;
    email_address?: string;
    subject?: string;
    campaign_name?: string;
    action_name?: string;
    link_url?: string; // for email_clicked
    timestamp?: number;
    [key: string]: unknown;
  };
  timestamp: number;
  event_id?: string;
}

@Controller('webhooks')
export class CustomerioWebhookController {
  private readonly logger = new Logger(CustomerioWebhookController.name);

  constructor(
    @InjectQueue('trh-customerio-activity') private readonly queue: Queue,
  ) {}

  @Post('customerio')
  async handleWebhook(
    @Body() body: CustomerioWebhookPayload,
    @Res() res: Response,
  ): Promise<void> {
    const eventType = body.event_type;

    if (!eventType) {
      this.logger.warn('Customer.io webhook missing event_type');
      res.status(HttpStatus.BAD_REQUEST).json({ error: 'Missing event_type' });
      return;
    }

    // Only process email activity events we care about
    const supportedEvents = [
      'email_sent', 'email_opened', 'email_clicked',
      'email_bounced', 'email_unsubscribed', 'email_complained',
    ];

    if (!supportedEvents.includes(eventType)) {
      this.logger.debug(`Ignoring Customer.io event: ${eventType}`);
      res.status(HttpStatus.OK).json({ received: true, ignored: true });
      return;
    }

    // Enqueue for async processing
    await this.queue.add(eventType, {
      eventType,
      customerId: body.data?.customer_id,
      emailAddress: body.data?.email_address,
      subject: body.data?.subject,
      campaignName: body.data?.campaign_name,
      actionName: body.data?.action_name,
      linkUrl: body.data?.link_url,
      timestamp: body.timestamp,
      eventId: body.event_id,
    });

    this.logger.log(`Enqueued Customer.io ${eventType} for ${body.data?.email_address || body.data?.customer_id}`);

    res.status(HttpStatus.OK).json({ received: true });
  }
}
