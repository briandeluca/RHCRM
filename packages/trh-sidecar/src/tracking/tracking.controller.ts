import {
  Controller, Get, Post, Body, Res, Logger, HttpCode, HttpStatus,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Response } from 'express';
import { readFileSync } from 'fs';
import { join } from 'path';
import { TrackingService } from './tracking.service';
import { IdentityResolutionService } from './identity-resolution.service';

interface PageviewBody {
  vid?: string;
  sid?: string;
  url?: string;
  referrer?: string;
  title?: string;
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  utm_term?: string;
  click_id?: string;
  click_id_type?: string;
}

interface EventBody {
  vid?: string;
  sid?: string;
  event_name?: string;
  properties?: Record<string, unknown>;
}

interface IdentifyBody {
  vid?: string;
  sid?: string;
  email?: string;
}

@Controller('api/tracking')
export class TrackingController {
  private readonly logger = new Logger(TrackingController.name);
  private readonly scriptCache: string;

  constructor(
    private readonly config: ConfigService,
    private readonly trackingService: TrackingService,
    private readonly identityResolution: IdentityResolutionService,
  ) {
    // Load the tracking script once at startup
    try {
      this.scriptCache = readFileSync(
        join(__dirname, 'trh-tracking.js'),
        'utf-8',
      );
      this.logger.log('Tracking script loaded');
    } catch {
      this.logger.warn('trh-tracking.js not found — tracking endpoint will 404');
      this.scriptCache = '';
    }
  }

  /**
   * GET /api/tracking/trh.js
   * Serves the client-side tracking script.
   * Public — no auth required (embedded on external sites like Webflow).
   */
  @Get('trh.js')
  serveScript(@Res() res: Response): void {
    if (!this.scriptCache) {
      res.status(404).send('// tracking script not found');
      return;
    }

    res
      .set({
        'Content-Type': 'application/javascript; charset=utf-8',
        'Cache-Control': 'public, max-age=3600, stale-while-revalidate=86400',
        'Access-Control-Allow-Origin': '*',
      })
      .send(this.scriptCache);
  }

  /**
   * POST /api/tracking/pageview
   * Beacon endpoint for server-side pageview tracking.
   * Public — no auth (called from external sites via sendBeacon).
   */
  @Post('pageview')
  @HttpCode(HttpStatus.NO_CONTENT)
  async recordPageview(@Body() body: PageviewBody): Promise<void> {
    if (!body.vid || !body.sid || !body.url) {
      this.logger.debug(`Pageview skipped — missing vid/sid/url`);
      return;
    }

    try {
      await this.trackingService.recordPageview({
        vid: body.vid,
        sid: body.sid,
        url: body.url,
        referrer: body.referrer,
        title: body.title,
        utm_source: body.utm_source,
        utm_medium: body.utm_medium,
        utm_campaign: body.utm_campaign,
        utm_content: body.utm_content,
        utm_term: body.utm_term,
        click_id: body.click_id,
        click_id_type: body.click_id_type,
      });
    } catch (err) {
      this.logger.warn(`Pageview recording failed: ${err}`);
    }
  }

  /**
   * POST /api/tracking/event
   * Custom event tracking endpoint.
   * Public — no auth (called from external sites via sendBeacon).
   */
  @Post('event')
  @HttpCode(HttpStatus.NO_CONTENT)
  async recordEvent(@Body() body: EventBody): Promise<void> {
    if (!body.vid || !body.sid || !body.event_name) {
      return;
    }

    try {
      await this.trackingService.recordEvent({
        vid: body.vid,
        sid: body.sid,
        eventName: body.event_name,
        properties: body.properties,
      });
    } catch (err) {
      this.logger.warn(`Event recording failed: ${err}`);
    }
  }

  /**
   * POST /api/tracking/identify
   * Identity resolution endpoint — links anonymous visitor to email.
   * Public — no auth (called from external sites via sendBeacon on form submit).
   * Records an identify event AND attempts to resolve the visitor to a CRM person.
   */
  @Post('identify')
  @HttpCode(HttpStatus.NO_CONTENT)
  async identify(@Body() body: IdentifyBody): Promise<void> {
    if (!body.vid || !body.email) {
      return;
    }

    try {
      // Record the identify event for auditing
      await this.trackingService.recordEvent({
        vid: body.vid,
        sid: body.sid || 'unknown',
        eventName: 'identify',
        properties: { email: body.email },
      });

      // Attempt to resolve visitor → person
      await this.identityResolution.resolveIdentity(body.vid, body.email);
    } catch (err) {
      this.logger.warn(`Identify failed: ${err}`);
    }
  }
}
