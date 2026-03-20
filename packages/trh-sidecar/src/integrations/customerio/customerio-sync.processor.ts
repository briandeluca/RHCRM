import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { DataSource } from 'typeorm';
import { TwentyApiService } from '../../twenty-api/twenty-api.service';
import { CustomerioService, CustomerioPersonData } from './customerio.service';
import { CustomerioLifecycleService } from './customerio-lifecycle.service';
import { SyncStatusService } from '../sync-status/sync-status.service';
import { AuditLogService } from '../audit-log/audit-log.service';

const SOURCE = 'customerio';

interface SyncJobData {
  fullSync?: boolean;
}

@Processor('trh-customerio-sync')
export class CustomerioSyncProcessor extends WorkerHost {
  private readonly logger = new Logger(CustomerioSyncProcessor.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly twentyApi: TwentyApiService,
    private readonly customerioService: CustomerioService,
    private readonly lifecycleService: CustomerioLifecycleService,
    private readonly syncStatus: SyncStatusService,
    private readonly auditLog: AuditLogService,
  ) {
    super();
  }

  async process(job: Job): Promise<void> {
    const jobData = (job.data || {}) as SyncJobData;
    const isFullSync = jobData.fullSync === true;

    this.logger.log(`Starting Customer.io ${isFullSync ? 'full' : 'daily'} sync (job ${job.id})`);

    if (!this.customerioService.isActive) {
      this.logger.warn('Customer.io not configured, skipping sync');
      return;
    }

    let synced = 0;
    let errors = 0;
    let lifecycleChanges = 0;

    try {
      const persons = isFullSync
        ? await this.fetchAllPersons()
        : await this.fetchRecentPersons();

      this.logger.log(`Found ${persons.length} persons to sync`);

      // Cache company lookups during this sync run
      const companyCache = new Map<string, Record<string, unknown>>();

      for (const person of persons) {
        try {
          const email = this.extractEmail(person);
          if (!email) continue;

          // Enrich with company data
          const companyData = await this.resolveCompany(person, companyCache);

          // Enrich with tracking stats
          const trackingStats = await this.getTrackingStats(person.id as string);

          // Enrich with email engagement metrics
          const emailStats = await this.getEmailEngagementStats(person.id as string);

          const personData: CustomerioPersonData = {
            id: person.id as string,
            email,
            firstName: (person.name as Record<string, string>)?.firstName || '',
            lastName: (person.name as Record<string, string>)?.lastName || '',
            lifecycleStage: (person.lifecycleStage as string) || '',
            leadScore: person.leadScore as number | undefined,
            companyName: (companyData?.name as string) || (person.companyName as string) || undefined,
            rhSubscription: person.rhSubscription as string | undefined,
            icpFit: person.icpFit as number | undefined,
            icpConfidence: person.icpConfidence as number | undefined,
            leadSource: person.leadSource as string | undefined,
            companyIndustry: companyData?.industry as string | undefined,
            companySize: companyData?.employees as number | undefined,
            hasActiveSubscription: typeof person.rhSubscription === 'string' && person.rhSubscription.length > 0,
            lastWebsiteVisit: trackingStats.lastVisit || undefined,
            totalSessions: trackingStats.totalSessions,
            totalPageviews: trackingStats.totalPageviews,
            // Email engagement
            emailsSent: emailStats.emailsSent,
            emailsOpened: emailStats.emailsOpened,
            emailsClicked: emailStats.emailsClicked,
            emailsBounced: emailStats.emailsBounced,
            emailsUnsubscribed: emailStats.emailsUnsubscribed,
            emailOpenRate: emailStats.emailOpenRate,
            emailClickRate: emailStats.emailClickRate,
            lastEmailOpenedAt: emailStats.lastEmailOpenedAt || undefined,
            lastEmailClickedAt: emailStats.lastEmailClickedAt || undefined,
            emailEngagementScore: emailStats.engagementScore,
          };

          await this.customerioService.identifyPerson(personData);

          // Write email metrics to Twenty CRM person record
          await this.writeEmailMetricsToTwenty(person.id as string, emailStats);

          // Detect lifecycle stage changes
          const changed = await this.detectLifecycleChange(person.id as string, email, personData);
          if (changed) lifecycleChanges++;

          synced++;
        } catch (err) {
          errors++;
          this.logger.warn(`Failed to sync person ${person.id}: ${err}`);
        }
      }

      await this.syncStatus.markSuccess('customerio-daily-sync');
      await this.auditLog.log('sync', 'customerio-daily-sync', isFullSync ? 'full-sync' : 'daily-sync', SOURCE, {
        synced,
        errors,
        lifecycleChanges,
        total: persons.length,
      });

      this.logger.log(
        `Customer.io ${isFullSync ? 'full' : 'daily'} sync complete: ${synced} synced, ${errors} errors, ${lifecycleChanges} lifecycle changes`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await this.syncStatus.markError('customerio-daily-sync', msg);
      this.logger.error(`Customer.io sync failed: ${msg}`);
    }
  }

  private async fetchRecentPersons(): Promise<Record<string, unknown>[]> {
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    return this.twentyApi.findRecentlyUpdatedPersons(since);
  }

  private async fetchAllPersons(): Promise<Record<string, unknown>[]> {
    const allPersons: Record<string, unknown>[] = [];
    let offset = 0;
    const pageSize = 200;

    while (true) {
      const page = await this.twentyApi.findRecentlyUpdatedPersons(
        '2000-01-01T00:00:00Z',
        pageSize,
      );

      allPersons.push(...page);

      if (page.length < pageSize) break;
      offset += pageSize;

      if (allPersons.length >= 10000) {
        this.logger.warn('Full sync hit 10,000 person limit');
        break;
      }
    }

    return allPersons;
  }

  private async resolveCompany(
    person: Record<string, unknown>,
    cache: Map<string, Record<string, unknown>>,
  ): Promise<Record<string, unknown> | null> {
    const companyId = person.companyId as string | undefined;
    if (!companyId) return null;

    if (cache.has(companyId)) return cache.get(companyId)!;

    try {
      const company = await this.twentyApi.findCompanyByField('id', companyId);
      if (company) {
        cache.set(companyId, company);
        return company;
      }
    } catch (err) {
      this.logger.debug(`Could not resolve company ${companyId}: ${err}`);
    }

    return null;
  }

  private async getTrackingStats(personId: string): Promise<{
    totalSessions: number;
    totalPageviews: number;
    lastVisit: string | null;
  }> {
    try {
      const [result] = await this.dataSource.query(
        `SELECT
           COUNT(*)::int as total_sessions,
           COALESCE(SUM(pageview_count), 0)::int as total_pageviews,
           MAX(started_at) as last_visit
         FROM "trh_tracking_sessions"
         WHERE person_id = $1`,
        [personId],
      );

      return {
        totalSessions: result?.total_sessions || 0,
        totalPageviews: result?.total_pageviews || 0,
        lastVisit: result?.last_visit ? new Date(result.last_visit).toISOString() : null,
      };
    } catch {
      return { totalSessions: 0, totalPageviews: 0, lastVisit: null };
    }
  }

  // Compare current lifecycle stage to last-known state, fire events if changed
  private async detectLifecycleChange(
    personId: string,
    email: string,
    personData: CustomerioPersonData,
  ): Promise<boolean> {
    const currentStage = personData.lifecycleStage;
    if (!currentStage) return false;

    try {
      const [existing] = await this.dataSource.query(
        `SELECT last_lifecycle_stage FROM "trh_customerio_person_state" WHERE person_id = $1`,
        [personId],
      );

      const previousStage = existing?.last_lifecycle_stage || null;

      // Upsert the person state
      await this.dataSource.query(
        `INSERT INTO "trh_customerio_person_state" (person_id, last_lifecycle_stage, last_synced_at, updated_at)
         VALUES ($1, $2, now(), now())
         ON CONFLICT (person_id) DO UPDATE SET
           last_lifecycle_stage = $2,
           last_synced_at = now(),
           updated_at = now()`,
        [personId, currentStage],
      );

      // Fire lifecycle events if stage changed
      if (previousStage && previousStage !== currentStage) {
        await this.lifecycleService.onLifecycleChange(
          personId,
          email,
          previousStage,
          currentStage,
          personData,
        );
        return true;
      }

      return false;
    } catch (err) {
      this.logger.debug(`Lifecycle detection failed for ${personId}: ${err}`);
      return false;
    }
  }

  // Fetch email engagement metrics from our metrics table
  private async getEmailEngagementStats(personId: string): Promise<{
    emailsSent: number;
    emailsOpened: number;
    emailsClicked: number;
    emailsBounced: number;
    emailsUnsubscribed: number;
    emailOpenRate: number;
    emailClickRate: number;
    lastEmailOpenedAt: string | null;
    lastEmailClickedAt: string | null;
    engagementScore: number;
  }> {
    const empty = {
      emailsSent: 0, emailsOpened: 0, emailsClicked: 0,
      emailsBounced: 0, emailsUnsubscribed: 0,
      emailOpenRate: 0, emailClickRate: 0,
      lastEmailOpenedAt: null, lastEmailClickedAt: null,
      engagementScore: 0,
    };

    try {
      const [row] = await this.dataSource.query(
        `SELECT emails_sent, emails_opened, emails_clicked, emails_bounced, emails_unsubscribed,
                last_email_opened_at, last_email_clicked_at
         FROM "trh_customerio_email_metrics" WHERE person_id = $1`,
        [personId],
      );

      if (!row) return empty;

      const sent = row.emails_sent || 0;
      const opened = row.emails_opened || 0;
      const clicked = row.emails_clicked || 0;
      const bounced = row.emails_bounced || 0;
      const unsubscribed = row.emails_unsubscribed || 0;

      const openRate = sent > 0 ? Math.round((opened / sent) * 1000) / 1000 : 0;
      const clickRate = opened > 0 ? Math.round((clicked / opened) * 1000) / 1000 : 0;

      const lastOpenedAt = row.last_email_opened_at
        ? new Date(row.last_email_opened_at).toISOString() : null;
      const lastClickedAt = row.last_email_clicked_at
        ? new Date(row.last_email_clicked_at).toISOString() : null;

      // Engagement score: opens (30%), clicks (50%), recency (20%)
      const openScore = Math.min(opened / 10, 1) * 30;
      const clickScore = Math.min(clicked / 5, 1) * 50;
      const thirtyDaysAgo = Date.now() - 30 * 24 * 60 * 60 * 1000;
      const lastClickedMs = row.last_email_clicked_at ? new Date(row.last_email_clicked_at).getTime() : 0;
      const lastOpenedMs = row.last_email_opened_at ? new Date(row.last_email_opened_at).getTime() : 0;
      const recencyScore = lastClickedMs > thirtyDaysAgo ? 20 : lastOpenedMs > thirtyDaysAgo ? 10 : 0;
      const engagementScore = Math.round(openScore + clickScore + recencyScore);

      return {
        emailsSent: sent, emailsOpened: opened, emailsClicked: clicked,
        emailsBounced: bounced, emailsUnsubscribed: unsubscribed,
        emailOpenRate: openRate, emailClickRate: clickRate,
        lastEmailOpenedAt: lastOpenedAt, lastEmailClickedAt: lastClickedAt,
        engagementScore,
      };
    } catch {
      return empty;
    }
  }

  // Write all email engagement metrics to the person record in Twenty CRM
  private async writeEmailMetricsToTwenty(
    personId: string,
    stats: {
      emailsSent: number;
      emailsOpened: number;
      emailsClicked: number;
      emailsBounced: number;
      emailsUnsubscribed: number;
      emailOpenRate: number;
      emailClickRate: number;
      lastEmailOpenedAt: string | null;
      lastEmailClickedAt: string | null;
      engagementScore: number;
    },
  ): Promise<void> {
    // Only write if there's actual email activity
    if (stats.emailsSent === 0) return;

    try {
      await this.twentyApi.updatePerson(personId, {
        emailsSent: stats.emailsSent,
        emailsOpened: stats.emailsOpened,
        emailsClicked: stats.emailsClicked,
        emailsBounced: stats.emailsBounced,
        emailsUnsubscribed: stats.emailsUnsubscribed,
        emailOpenRate: stats.emailOpenRate,
        emailClickRate: stats.emailClickRate,
        lastEmailOpenedAt: stats.lastEmailOpenedAt,
        lastEmailClickedAt: stats.lastEmailClickedAt,
        emailEngagementScore: stats.engagementScore,
      });
    } catch (err) {
      // Non-fatal: CRM field write failure shouldn't break sync
      this.logger.debug(`Failed to write email metrics to Twenty for ${personId}: ${err}`);
    }
  }

  // Extract primary email from Twenty person record
  private extractEmail(person: Record<string, unknown>): string | null {
    const emails = person.emails as Record<string, unknown> | undefined;
    if (emails?.primaryEmail) return emails.primaryEmail as string;
    if (typeof person.email === 'string') return person.email;
    return null;
  }
}
