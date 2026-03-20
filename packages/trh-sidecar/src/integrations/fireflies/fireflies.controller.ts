import { Controller, Post, Body, Res, Logger, HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { Response } from 'express';
import { Redis } from 'ioredis';
import { FirefliesWebhookPayload } from './fireflies.service';

const DEDUP_TTL_SECONDS = 86400; // 24 hours

@Controller('webhooks')
export class FirefliesWebhookController {
  private readonly logger = new Logger(FirefliesWebhookController.name);
  private readonly redis: Redis;

  constructor(
    private config: ConfigService,
    @InjectQueue('trh-fireflies-sync') private readonly queue: Queue,
  ) {
    const redisUrl = config.get<string>('env.redisUrl')!;
    const url = new URL(redisUrl);
    this.redis = new Redis({
      host: url.hostname,
      port: parseInt(url.port || '6379', 10),
      username: url.username || undefined,
      password: url.password || undefined,
    });
  }

  @Post('fireflies')
  async handleWebhook(
    @Body() body: FirefliesWebhookPayload,
    @Res() res: Response,
  ): Promise<void> {
    const meetingId = body.meetingId;

    if (!meetingId) {
      this.logger.warn('Fireflies webhook missing meetingId');
      res.status(HttpStatus.BAD_REQUEST).json({ error: 'Missing meetingId' });
      return;
    }

    // Dedup by meeting ID (SET NX with 24hr TTL)
    const dedupKey = `fireflies:transcript:${meetingId}`;
    const isNew = await this.redis.set(dedupKey, '1', 'EX', DEDUP_TTL_SECONDS, 'NX');
    if (!isNew) {
      this.logger.debug(`Duplicate Fireflies webhook for ${meetingId}, skipping`);
      res.status(HttpStatus.OK).json({ received: true, duplicate: true });
      return;
    }

    // Enqueue for async processing
    await this.queue.add('fireflies-transcript', {
      meetingId: body.meetingId,
      eventType: body.eventType,
      title: body.title,
      organizerEmail: body.organizerEmail,
    });

    this.logger.log(`Enqueued Fireflies transcript ${meetingId} (${body.eventType || 'unknown'})`);

    // Return 200 immediately
    res.status(HttpStatus.OK).json({ received: true });
  }
}
