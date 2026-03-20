import { Controller, Post, Body, Res, Logger, HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { Response } from 'express';
import { Redis } from 'ioredis';

const DEDUP_TTL_SECONDS = 300; // 5 minutes — prevents double-submit, not daily like RB2B

@Controller('webhooks')
export class WebflowWebhookController {
  private readonly logger = new Logger(WebflowWebhookController.name);
  private readonly redis: Redis;

  constructor(
    config: ConfigService,
    @InjectQueue('trh-webflow-sync') private readonly queue: Queue,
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

  @Post('webflow')
  async handleWebhook(
    @Body() body: Record<string, unknown>,
    @Res() res: Response,
  ): Promise<void> {
    // Webflow sends form data as flat key-value pairs
    // The GTM hidden field injector adds attribution fields to the same payload
    const email = (body.email || body.Email || body.EMAIL) as string;

    if (!email) {
      this.logger.warn('Webflow form webhook missing email field');
      res.status(HttpStatus.BAD_REQUEST).json({ error: 'Missing email' });
      return;
    }

    // Dedup: prevent double-submit (same email + form within 5 min)
    const formName = (body._form_name || body.formName || 'unknown') as string;
    const dedupKey = `webflow:form:${email}:${formName}:${Math.floor(Date.now() / 300000)}`;
    const isNew = await this.redis.set(dedupKey, '1', 'EX', DEDUP_TTL_SECONDS, 'NX');
    if (!isNew) {
      this.logger.debug(`Duplicate Webflow form submit ${email}/${formName}, skipping`);
      res.status(HttpStatus.OK).json({ received: true, duplicate: true });
      return;
    }

    // Enqueue for async processing
    await this.queue.add('webflow-form', {
      email,
      first_name: body.first_name || body.firstName || body['First Name'],
      last_name: body.last_name || body.lastName || body['Last Name'],
      company: body.company || body.Company || body.company_name,
      phone: body.phone || body.Phone,
      message: body.message || body.Message || body.comments,
      _form_name: formName,
      // Attribution fields from GTM hidden field injector
      utm_source: body.utm_source,
      utm_medium: body.utm_medium,
      utm_campaign: body.utm_campaign,
      utm_content: body.utm_content,
      utm_term: body.utm_term,
      click_id: body.click_id,
      click_id_type: body.click_id_type,
      landing_page: body.landing_page,
      referring_url: body.referring_url,
      captured_at: body.captured_at,
    });

    this.logger.log(`Enqueued Webflow form "${formName}" from ${email}`);
    res.status(HttpStatus.OK).json({ received: true });
  }
}
