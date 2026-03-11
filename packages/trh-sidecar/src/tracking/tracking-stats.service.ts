import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';

export interface TrackingStats {
  totalVisitors: number;
  identifiedVisitors: number;
  anonymousVisitors: number;
  totalSessions: number;
  totalPageviews: number;
  totalEvents: number;
}

export interface TopSource {
  referrerType: string;
  utmSource: string | null;
  count: number;
}

export interface SessionRow {
  sessionId: string;
  visitorId: string;
  personId: string | null;
  startedAt: string;
  lastActivityAt: string;
  referrerType: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  clickId: string | null;
  clickIdType: string | null;
  pageviewCount: number;
  landingPage: string | null;
}

export interface VisitorDetail {
  visitorId: string;
  personId: string | null;
  firstSeenAt: string;
  lastSeenAt: string;
  firstReferrer: string | null;
  firstLandingPage: string | null;
  firstUtmSource: string | null;
  firstUtmMedium: string | null;
  firstUtmCampaign: string | null;
  identifiedAt: string | null;
  sessions: SessionRow[];
  pageviews: Array<{
    sessionId: string;
    url: string;
    path: string | null;
    title: string | null;
    createdAt: string;
  }>;
}

export interface SessionDetail {
  session: SessionRow;
  pageviews: Array<{
    url: string;
    path: string | null;
    title: string | null;
    referrer: string | null;
    createdAt: string;
  }>;
}

@Injectable()
export class TrackingStatsService {
  constructor(private readonly dataSource: DataSource) {}

  async getSummaryStats(fromDate: Date): Promise<TrackingStats> {
    const [visitors, sessions, pageviews, events] = await Promise.all([
      this.dataSource.query(
        `SELECT
           COUNT(*) AS total,
           COUNT(*) FILTER (WHERE person_id IS NOT NULL) AS identified,
           COUNT(*) FILTER (WHERE person_id IS NULL) AS anonymous
         FROM "trh_tracking_visitors"
         WHERE first_seen_at >= $1`,
        [fromDate.toISOString()],
      ),
      this.dataSource.query(
        `SELECT COUNT(*) AS total FROM "trh_tracking_sessions" WHERE started_at >= $1`,
        [fromDate.toISOString()],
      ),
      this.dataSource.query(
        `SELECT COUNT(*) AS total FROM "trh_tracking_pageviews" WHERE created_at >= $1`,
        [fromDate.toISOString()],
      ),
      this.dataSource.query(
        `SELECT COUNT(*) AS total FROM "trh_tracking_events" WHERE created_at >= $1`,
        [fromDate.toISOString()],
      ),
    ]);

    return {
      totalVisitors: Number(visitors[0]?.total || 0),
      identifiedVisitors: Number(visitors[0]?.identified || 0),
      anonymousVisitors: Number(visitors[0]?.anonymous || 0),
      totalSessions: Number(sessions[0]?.total || 0),
      totalPageviews: Number(pageviews[0]?.total || 0),
      totalEvents: Number(events[0]?.total || 0),
    };
  }

  async getTopSources(fromDate: Date, limit = 10): Promise<TopSource[]> {
    const rows = await this.dataSource.query(
      `SELECT
         COALESCE(referrer_type, 'unknown') AS "referrerType",
         utm_source AS "utmSource",
         COUNT(*) AS count
       FROM "trh_tracking_sessions"
       WHERE started_at >= $1
       GROUP BY referrer_type, utm_source
       ORDER BY count DESC
       LIMIT $2`,
      [fromDate.toISOString(), limit],
    );

    return rows.map((r: any) => ({
      referrerType: r.referrerType,
      utmSource: r.utmSource || null,
      count: Number(r.count),
    }));
  }

  async getRecentSessions(
    fromDate: Date,
    page: number,
    limit: number,
  ): Promise<{ sessions: SessionRow[]; total: number }> {
    const offset = page * limit;

    const [rows, countResult] = await Promise.all([
      this.dataSource.query(
        `SELECT
           session_id AS "sessionId",
           visitor_id AS "visitorId",
           person_id AS "personId",
           started_at AS "startedAt",
           last_activity_at AS "lastActivityAt",
           referrer_type AS "referrerType",
           utm_source AS "utmSource",
           utm_medium AS "utmMedium",
           utm_campaign AS "utmCampaign",
           click_id AS "clickId",
           click_id_type AS "clickIdType",
           pageview_count AS "pageviewCount",
           landing_page AS "landingPage"
         FROM "trh_tracking_sessions"
         WHERE started_at >= $1
         ORDER BY started_at DESC
         LIMIT $2 OFFSET $3`,
        [fromDate.toISOString(), limit, offset],
      ),
      this.dataSource.query(
        `SELECT COUNT(*) AS total FROM "trh_tracking_sessions" WHERE started_at >= $1`,
        [fromDate.toISOString()],
      ),
    ]);

    return {
      sessions: rows,
      total: Number(countResult[0]?.total || 0),
    };
  }

  async getVisitorDetail(visitorId: string): Promise<VisitorDetail | null> {
    const [visitors, sessions, pageviews] = await Promise.all([
      this.dataSource.query(
        `SELECT
           visitor_id AS "visitorId",
           person_id AS "personId",
           first_seen_at AS "firstSeenAt",
           last_seen_at AS "lastSeenAt",
           first_referrer AS "firstReferrer",
           first_landing_page AS "firstLandingPage",
           first_utm_source AS "firstUtmSource",
           first_utm_medium AS "firstUtmMedium",
           first_utm_campaign AS "firstUtmCampaign",
           identified_at AS "identifiedAt"
         FROM "trh_tracking_visitors"
         WHERE visitor_id = $1`,
        [visitorId],
      ),
      this.dataSource.query(
        `SELECT
           session_id AS "sessionId",
           visitor_id AS "visitorId",
           person_id AS "personId",
           started_at AS "startedAt",
           last_activity_at AS "lastActivityAt",
           referrer_type AS "referrerType",
           utm_source AS "utmSource",
           utm_medium AS "utmMedium",
           utm_campaign AS "utmCampaign",
           click_id AS "clickId",
           click_id_type AS "clickIdType",
           pageview_count AS "pageviewCount",
           landing_page AS "landingPage"
         FROM "trh_tracking_sessions"
         WHERE visitor_id = $1
         ORDER BY started_at DESC`,
        [visitorId],
      ),
      this.dataSource.query(
        `SELECT
           session_id AS "sessionId",
           url,
           path,
           title,
           created_at AS "createdAt"
         FROM "trh_tracking_pageviews"
         WHERE visitor_id = $1
         ORDER BY created_at DESC
         LIMIT 200`,
        [visitorId],
      ),
    ]);

    if (visitors.length === 0) return null;

    return {
      ...visitors[0],
      sessions,
      pageviews,
    };
  }

  async getSessionDetail(sessionId: string): Promise<SessionDetail | null> {
    const [sessions, pageviews] = await Promise.all([
      this.dataSource.query(
        `SELECT
           session_id AS "sessionId",
           visitor_id AS "visitorId",
           person_id AS "personId",
           started_at AS "startedAt",
           last_activity_at AS "lastActivityAt",
           referrer_type AS "referrerType",
           utm_source AS "utmSource",
           utm_medium AS "utmMedium",
           utm_campaign AS "utmCampaign",
           click_id AS "clickId",
           click_id_type AS "clickIdType",
           pageview_count AS "pageviewCount",
           landing_page AS "landingPage"
         FROM "trh_tracking_sessions"
         WHERE session_id = $1`,
        [sessionId],
      ),
      this.dataSource.query(
        `SELECT
           url,
           path,
           title,
           referrer,
           created_at AS "createdAt"
         FROM "trh_tracking_pageviews"
         WHERE session_id = $1
         ORDER BY created_at ASC`,
        [sessionId],
      ),
    ]);

    if (sessions.length === 0) return null;

    return {
      session: sessions[0],
      pageviews,
    };
  }
}
