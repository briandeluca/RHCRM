import { Injectable, Logger } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { TwentyApiService } from '../twenty-api/twenty-api.service';

@Injectable()
export class WebSessionSyncService {
  private readonly logger = new Logger(WebSessionSyncService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly twentyApi: TwentyApiService,
  ) {}

  /**
   * Sync pending identified sessions to Twenty CRM as webSession records.
   * Called manually via admin API or after identity resolution.
   */
  async syncPendingSessions(limit = 100): Promise<number> {
    const sessions = await this.dataSource.query(
      `SELECT
         id, session_id, person_id, started_at, referrer, referrer_type,
         utm_source, utm_medium, utm_campaign, click_id, click_id_type,
         landing_page, pageview_count
       FROM "trh_tracking_sessions"
       WHERE person_id IS NOT NULL AND synced_to_twenty = false
       ORDER BY started_at DESC
       LIMIT $1`,
      [limit],
    );

    if (sessions.length === 0) return 0;

    let synced = 0;
    for (const session of sessions) {
      try {
        await this.twentyApi.createRecord('webSessions', {
          name: `Session ${new Date(session.started_at).toLocaleDateString()}`,
          sessionDate: session.started_at,
          referrer: session.referrer || '',
          referrerType: session.referrer_type || '',
          utmSource: session.utm_source || '',
          utmMedium: session.utm_medium || '',
          utmCampaign: session.utm_campaign || '',
          clickId: session.click_id || '',
          clickIdType: session.click_id_type || '',
          landingPage: session.landing_page || '',
          pageviewCount: session.pageview_count || 0,
          sidecarSessionId: session.session_id,
          personId: session.person_id,
        });

        await this.dataSource.query(
          `UPDATE "trh_tracking_sessions" SET synced_to_twenty = true WHERE id = $1`,
          [session.id],
        );
        synced++;
      } catch (err) {
        this.logger.warn(
          `Failed to sync session ${session.session_id} to Twenty: ${err instanceof Error ? err.message : err}`,
        );
      }
    }

    if (synced > 0) {
      this.logger.log(`Synced ${synced}/${sessions.length} sessions to Twenty CRM`);
    }

    return synced;
  }

  /**
   * Sync all sessions for a specific visitor (called after identity resolution).
   */
  async syncSessionsForVisitor(visitorId: string): Promise<void> {
    const sessions = await this.dataSource.query(
      `SELECT
         id, session_id, person_id, started_at, referrer, referrer_type,
         utm_source, utm_medium, utm_campaign, click_id, click_id_type,
         landing_page, pageview_count
       FROM "trh_tracking_sessions"
       WHERE visitor_id = $1 AND person_id IS NOT NULL AND synced_to_twenty = false`,
      [visitorId],
    );

    for (const session of sessions) {
      try {
        await this.twentyApi.createRecord('webSessions', {
          name: `Session ${new Date(session.started_at).toLocaleDateString()}`,
          sessionDate: session.started_at,
          referrer: session.referrer || '',
          referrerType: session.referrer_type || '',
          utmSource: session.utm_source || '',
          utmMedium: session.utm_medium || '',
          utmCampaign: session.utm_campaign || '',
          clickId: session.click_id || '',
          clickIdType: session.click_id_type || '',
          landingPage: session.landing_page || '',
          pageviewCount: session.pageview_count || 0,
          sidecarSessionId: session.session_id,
          personId: session.person_id,
        });

        await this.dataSource.query(
          `UPDATE "trh_tracking_sessions" SET synced_to_twenty = true WHERE id = $1`,
          [session.id],
        );
      } catch (err) {
        this.logger.warn(
          `Failed to sync session ${session.session_id} for visitor ${visitorId}: ${err instanceof Error ? err.message : err}`,
        );
      }
    }
  }
}
