import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, DataSource } from 'typeorm';
import { TrackingVisitorEntity } from './entities/tracking-visitor.entity';
import { TrackingSessionEntity } from './entities/tracking-session.entity';
import { TrackingPageviewEntity } from './entities/tracking-pageview.entity';
import { TrackingEventEntity } from './entities/tracking-event.entity';
import { normalizeUtm } from './utm-normalizer';
import { classifyReferrer } from './referrer-classifier';

export interface PageviewData {
  vid: string;
  sid: string;
  url: string;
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

export interface EventData {
  vid: string;
  sid: string;
  eventName: string;
  properties?: Record<string, unknown>;
}

@Injectable()
export class TrackingService {
  private readonly logger = new Logger(TrackingService.name);

  constructor(
    @InjectRepository(TrackingVisitorEntity)
    private readonly visitors: Repository<TrackingVisitorEntity>,
    @InjectRepository(TrackingSessionEntity)
    private readonly sessions: Repository<TrackingSessionEntity>,
    @InjectRepository(TrackingPageviewEntity)
    private readonly pageviews: Repository<TrackingPageviewEntity>,
    @InjectRepository(TrackingEventEntity)
    private readonly events: Repository<TrackingEventEntity>,
    private readonly dataSource: DataSource,
  ) {}

  /**
   * Record a pageview — upserts visitor + session, inserts pageview row.
   * Uses raw SQL with ON CONFLICT for performance and race-condition safety.
   */
  async recordPageview(data: PageviewData): Promise<void> {
    const utm = normalizeUtm({
      source: data.utm_source,
      medium: data.utm_medium,
      campaign: data.utm_campaign,
      content: data.utm_content,
      term: data.utm_term,
    });

    const { referrerType } = classifyReferrer(data.referrer, utm.medium);

    let path: string | null = null;
    try {
      path = new URL(data.url).pathname;
    } catch { /* leave null */ }

    const qr = this.dataSource.createQueryRunner();
    try {
      await qr.connect();

      // 1. Upsert visitor
      await qr.query(
        `INSERT INTO "trh_tracking_visitors" (visitor_id, first_seen_at, last_seen_at, first_referrer, first_landing_page, first_utm_source, first_utm_medium, first_utm_campaign)
         VALUES ($1, now(), now(), $2, $3, $4, $5, $6)
         ON CONFLICT (visitor_id) DO UPDATE SET
           last_seen_at = now(),
           updated_at = now()`,
        [data.vid, data.referrer || null, data.url, utm.source, utm.medium, utm.campaign],
      );

      // 2. Upsert session
      await qr.query(
        `INSERT INTO "trh_tracking_sessions" (session_id, visitor_id, started_at, last_activity_at, landing_page, referrer, referrer_type, utm_source, utm_medium, utm_campaign, utm_content, utm_term, click_id, click_id_type, pageview_count)
         VALUES ($1, $2, now(), now(), $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 1)
         ON CONFLICT (session_id) DO UPDATE SET
           last_activity_at = now(),
           pageview_count = "trh_tracking_sessions".pageview_count + 1`,
        [
          data.sid, data.vid, data.url, data.referrer || null, referrerType,
          utm.source, utm.medium, utm.campaign, utm.content, utm.term,
          data.click_id || null, data.click_id_type || null,
        ],
      );

      // 3. Insert pageview
      await qr.query(
        `INSERT INTO "trh_tracking_pageviews" (session_id, visitor_id, url, path, title, referrer)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [data.sid, data.vid, data.url, path, data.title || null, data.referrer || null],
      );
    } finally {
      await qr.release();
    }

    this.logger.debug(`Pageview: vid=${data.vid} sid=${data.sid} url=${path || data.url}`);
  }

  /**
   * Record a custom event.
   */
  async recordEvent(data: EventData): Promise<void> {
    const qr = this.dataSource.createQueryRunner();
    try {
      await qr.connect();
      await qr.query(
        `INSERT INTO "trh_tracking_events" (session_id, visitor_id, event_name, properties)
         VALUES ($1, $2, $3, $4)`,
        [data.sid, data.vid, data.eventName, data.properties ? JSON.stringify(data.properties) : null],
      );
    } finally {
      await qr.release();
    }

    this.logger.debug(`Event: vid=${data.vid} name=${data.eventName}`);
  }

  /**
   * Find the most recent session with a click_id for a given person.
   * Used by Stape to get the best attribution for offline conversions.
   */
  async findBestSessionForPerson(personId: string): Promise<TrackingSessionEntity | null> {
    // Prefer sessions with a click_id (best for offline conversion matching)
    const withClickId = await this.sessions
      .createQueryBuilder('s')
      .where('s.person_id = :personId', { personId })
      .andWhere('s.click_id IS NOT NULL')
      .orderBy('s.started_at', 'DESC')
      .getOne();

    if (withClickId) return withClickId;

    // Fall back to most recent session without click_id
    return this.sessions.findOne({
      where: { personId },
      order: { startedAt: 'DESC' },
    });
  }
}
