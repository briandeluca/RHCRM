import { Controller, Post, Body, Req, Res, Logger, HttpStatus } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { Request, Response } from 'express';
import { Redis } from 'ioredis';
import { IntegrationConfigService } from '../../admin/integration-config.service';

const DEDUP_TTL_SECONDS = 86400; // 24 hours

@Controller('webhooks')
export class CalendlyWebhookController {
  private readonly logger = new Logger(CalendlyWebhookController.name);
  private readonly redis: Redis;

  constructor(
    config: ConfigService,
    @InjectQueue('trh-calendly-sync') private readonly queue: Queue,
    private readonly integrationConfig: IntegrationConfigService,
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

  @Post('calendly')
  async handleWebhook(
    @Req() req: Request,
    @Body() body: Record<string, unknown>,
    @Res() res: Response,
  ): Promise<void> {
    const event = body.event as string;
    const payload = body.payload as Record<string, unknown> | undefined;
    const inviteeUri = payload?.uri as string;

    if (!event || !inviteeUri) {
      this.logger.warn('Calendly webhook missing event or payload.uri');
      res.status(HttpStatus.BAD_REQUEST).json({ error: 'Missing event or payload.uri' });
      return;
    }

    // Optional signature verification
    const sigHeader = req.headers['calendly-webhook-signature'] as string | undefined;
    if (sigHeader) {
      const resolved = await this.integrationConfig.resolveConfig('calendly');
      const signingKey = resolved?.config?.signingKey as string;
      if (signingKey) {
        const rawBody = (req as unknown as { rawBody?: Buffer }).rawBody;
        if (!rawBody) {
          this.logger.warn('Calendly signature present but rawBody unavailable');
          res.status(HttpStatus.UNAUTHORIZED).json({ error: 'Cannot verify signature' });
          return;
        }
        const { CalendlyService } = await import('./calendly.service');
        const valid = CalendlyService.verifySignature(
          sigHeader,
          rawBody.toString('utf8'),
          signingKey,
        );
        if (!valid) {
          this.logger.warn('Calendly webhook signature verification failed');
          res.status(HttpStatus.UNAUTHORIZED).json({ error: 'Invalid signature' });
          return;
        }
      }
    }

    // Only handle invitee events
    const supportedEvents = ['invitee.created', 'invitee.canceled'];
    if (!supportedEvents.includes(event)) {
      this.logger.debug(`Ignoring Calendly event: ${event}`);
      res.status(HttpStatus.OK).json({ received: true, ignored: true });
      return;
    }

    // Dedup by invitee URI + event type
    const dedupKey = `calendly:${event}:${inviteeUri}`;
    const isNew = await this.redis.set(dedupKey, '1', 'EX', DEDUP_TTL_SECONDS, 'NX');
    if (!isNew) {
      this.logger.debug(`Duplicate Calendly ${event} for ${inviteeUri}, skipping`);
      res.status(HttpStatus.OK).json({ received: true, duplicate: true });
      return;
    }

    // Enqueue for async processing
    await this.queue.add(event, body);

    this.logger.log(`Enqueued Calendly ${event} for invitee ${inviteeUri}`);
    res.status(HttpStatus.OK).json({ received: true });
  }
}
