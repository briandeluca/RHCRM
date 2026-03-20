import { Controller, Post, Body, Res, Logger, HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { Response } from 'express';
import { Redis } from 'ioredis';

const DEDUP_TTL_SECONDS = 86400; // 24 hours

@Controller('webhooks')
export class Rb2bWebhookController {
  private readonly logger = new Logger(Rb2bWebhookController.name);
  private readonly redis: Redis;

  constructor(
    config: ConfigService,
    @InjectQueue('trh-rb2b-sync') private readonly queue: Queue,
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

  @Post('rb2b')
  async handleWebhook(
    @Body() body: Record<string, unknown>,
    @Res() res: Response,
  ): Promise<void> {
    const email = body.email as string;

    if (!email) {
      this.logger.warn('RB2B webhook missing email');
      res.status(HttpStatus.BAD_REQUEST).json({ error: 'Missing email' });
      return;
    }

    // Dedup by email + date (one enrichment per person per day)
    const today = new Date().toISOString().slice(0, 10);
    const dedupKey = `rb2b:visitor:${email}:${today}`;
    const isNew = await this.redis.set(dedupKey, '1', 'EX', DEDUP_TTL_SECONDS, 'NX');
    if (!isNew) {
      this.logger.debug(`Duplicate RB2B visitor ${email} today, skipping`);
      res.status(HttpStatus.OK).json({ received: true, duplicate: true });
      return;
    }

    // Enqueue for async processing
    await this.queue.add('rb2b-visitor', {
      email,
      first_name: body.first_name,
      last_name: body.last_name,
      company_name: body.company_name,
      job_title: body.job_title,
      linkedin_url: body.linkedin_url,
      phone: body.phone,
      // Attribution fields
      utm_source: body.utm_source,
      utm_medium: body.utm_medium,
      utm_campaign: body.utm_campaign,
      utm_content: body.utm_content,
      utm_term: body.utm_term,
      click_id: body.click_id,
      click_id_type: body.click_id_type,
      landing_page: body.landing_page,
      referring_url: body.referring_url,
      // Platform-specific click IDs
      gclid: body.gclid,
      fbclid: body.fbclid,
      li_fat_id: body.li_fat_id,
    });

    this.logger.log(`Enqueued RB2B visitor ${email}`);
    res.status(HttpStatus.OK).json({ received: true });
  }
}
