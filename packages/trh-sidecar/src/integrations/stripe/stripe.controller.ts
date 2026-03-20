import { Controller, Post, Req, Res, Logger, HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { Request, Response } from 'express';
import Stripe from 'stripe';
import { Redis } from 'ioredis';

const DEDUP_TTL_SECONDS = 86400; // 24 hours

@Controller('webhooks')
export class StripeWebhookController {
  private readonly logger = new Logger(StripeWebhookController.name);
  private readonly stripe: Stripe;
  private readonly webhookSecret: string;
  private readonly redis: Redis;

  constructor(
    private config: ConfigService,
    @InjectQueue('trh-stripe-sync') private readonly queue: Queue,
  ) {
    this.stripe = new Stripe(config.get<string>('env.stripeSecretKey')!);
    this.webhookSecret = config.get<string>('env.stripeWebhookSecret')!;

    const redisUrl = config.get<string>('env.redisUrl')!;
    const url = new URL(redisUrl);
    this.redis = new Redis({
      host: url.hostname,
      port: parseInt(url.port || '6379', 10),
      username: url.username || undefined,
      password: url.password || undefined,
    });
  }

  @Post('stripe')
  async handleWebhook(@Req() req: Request, @Res() res: Response): Promise<void> {
    const sig = req.headers['stripe-signature'] as string;
    const rawBody = (req as any).rawBody as Buffer;

    if (!sig || !rawBody) {
      res.status(HttpStatus.BAD_REQUEST).json({ error: 'Missing signature or body' });
      return;
    }

    // 1. Validate signature
    let event: Stripe.Event;
    try {
      event = this.stripe.webhooks.constructEvent(rawBody, sig, this.webhookSecret);
    } catch (err) {
      this.logger.warn(`Stripe signature validation failed: ${err}`);
      res.status(HttpStatus.BAD_REQUEST).json({ error: 'Invalid signature' });
      return;
    }

    // 2. Dedup by event ID (SET NX with 24hr TTL)
    const dedupKey = `stripe:event:${event.id}`;
    const isNew = await this.redis.set(dedupKey, '1', 'EX', DEDUP_TTL_SECONDS, 'NX');
    if (!isNew) {
      this.logger.debug(`Duplicate event ${event.id}, skipping`);
      res.status(HttpStatus.OK).json({ received: true, duplicate: true });
      return;
    }

    // 3. Enqueue for async processing
    await this.queue.add(event.type, {
      eventId: event.id,
      type: event.type,
      data: event.data.object,
      created: event.created,
    });

    this.logger.log(`Enqueued Stripe event ${event.id} (${event.type})`);

    // 4. Return 200 immediately
    res.status(HttpStatus.OK).json({ received: true });
  }
}
