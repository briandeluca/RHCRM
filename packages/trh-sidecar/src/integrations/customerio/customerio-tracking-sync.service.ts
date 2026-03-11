import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { CustomerioService } from './customerio.service';
import { AuditLogService } from '../audit-log/audit-log.service';

const SOURCE = 'customerio';

@Injectable()
export class CustomerioTrackingSyncService {
  private readonly logger = new Logger(CustomerioTrackingSyncService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly customerioService: CustomerioService,
    private readonly auditLog: AuditLogService,
  ) {}

  // Sync pending identified sessions to Customer.io as website_session events
  async syncPendingSessions(limit = 100): Promise<number> {
    if (!this.customerioService.isActive) {
      this.logger.warn('Customer.io not configured, skipping tracking sync');
      return 0;
    }

    const sessions = await this.dataSource.query(
      `SELECT
         id, session_id, visitor_id, person_id, started_at,
         referrer, referrer_type, utm_source, utm_medium, utm_campaign,
         landing_page, pageview_count
       FROM "trh_tracking_sessions"
       WHERE person_id IS NOT NULL AND synced_to_customerio = false
       ORDER BY started_at DESC
       LIMIT $1`,
      [limit],
    );

    if (sessions.length === 0) return 0;

    let synced = 0;
    for (const session of sessions) {
      try {
        await this.syncSession(session);
        synced++;
      } catch (err) {
        this.logger.warn(
          `Failed to sync session ${session.session_id} to Customer.io: ${err instanceof Error ? err.message : err}`,
        );
      }
    }

    if (synced > 0) {
      this.logger.log(`Synced ${synced}/${sessions.length} tracking sessions to Customer.io`);
    }

    return synced;
  }

  // Sync all sessions for a specific visitor (called after identity resolution)
  async syncSessionsForVisitor(visitorId: string): Promise<void> {
    if (!this.customerioService.isActive) return;

    const sessions = await this.dataSource.query(
      `SELECT
         id, session_id, visitor_id, person_id, started_at,
         referrer, referrer_type, utm_source, utm_medium, utm_campaign,
         landing_page, pageview_count
       FROM "trh_tracking_sessions"
       WHERE visitor_id = $1 AND person_id IS NOT NULL AND synced_to_customerio = false`,
      [visitorId],
    );

    for (const session of sessions) {
      try {
        await this.syncSession(session);
      } catch (err) {
        this.logger.warn(
          `Failed to sync session ${session.session_id} for visitor ${visitorId}: ${err instanceof Error ? err.message : err}`,
        );
      }
    }
  }

  private async syncSession(session: Record<string, unknown>): Promise<void> {
    // Fetch pageview paths for this session
    const pageviews = await this.dataSource.query(
      `SELECT path, title FROM "trh_tracking_pageviews"
       WHERE session_id = $1 ORDER BY created_at`,
      [session.session_id],
    );

    const pagesVisited = pageviews.map((pv: Record<string, string>) => pv.path).filter(Boolean);

    await this.customerioService.trackEvent(
      session.person_id as string,
      'website_session',
      {
        landing_page: session.landing_page || '',
        referrer: session.referrer || '',
        referrer_type: session.referrer_type || '',
        utm_source: session.utm_source || '',
        utm_medium: session.utm_medium || '',
        utm_campaign: session.utm_campaign || '',
        pageview_count: session.pageview_count || 0,
        pages_visited: pagesVisited,
        session_start: session.started_at,
      },
    );

    await this.dataSource.query(
      `UPDATE "trh_tracking_sessions" SET synced_to_customerio = true WHERE id = $1`,
      [session.id],
    );

    await this.auditLog.log(
      'session',
      session.session_id as string,
      'customerio-tracking-sync',
      SOURCE,
      {
        personId: session.person_id,
        pageviewCount: session.pageview_count,
        landingPage: session.landing_page,
      },
    );
  }
}
