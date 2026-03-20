import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { TwentyApiService } from '../../twenty-api/twenty-api.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { SyncStatusService } from '../sync-status/sync-status.service';
import { IntegrationConfigService } from '../../admin/integration-config.service';
import { TrackingService } from '../../tracking/tracking.service';
import { createHash } from 'crypto';

const SOURCE = 'stape-sgtm';

// Events we send to sGTM for offline conversion tracking
export type StapeEventName =
  | 'purchase'           // Deal closed won → Google Ads, LinkedIn CAPI, Meta CAPI
  | 'deal_stage_change'  // Deal key stage change → ad platforms
  | 'qualified_lead'     // MQL/SQL reached → Google Ads, LinkedIn CAPI
  | 'begin_checkout'     // Trial started → ad platforms
  | 'generate_lead';     // Form submitted → Meta CAPI, Google Ads

export interface StapeEventData {
  eventName: StapeEventName;
  personId: string;
  email: string;
  // Conversion value (for purchase / begin_checkout)
  value?: number;
  currency?: string;
  // Context
  dealStage?: string;
  dealId?: string;
  product?: string;
  leadScore?: number;
  formName?: string;
}

export interface AttributionData {
  clickId: string | null;
  clickIdType: string | null;
  source: string | null;
  medium: string | null;
  campaign: string | null;
  emailEngaged?: boolean;
}

@Injectable()
export class StapeService implements OnModuleInit {
  private readonly logger = new Logger(StapeService.name);
  private sgtmDomain = '';
  private stapeClient: any = null;

  constructor(
    private readonly config: ConfigService,
    private readonly dataSource: DataSource,
    private readonly twentyApi: TwentyApiService,
    private readonly auditLog: AuditLogService,
    private readonly syncStatus: SyncStatusService,
    private readonly integrationConfig: IntegrationConfigService,
    private readonly trackingService: TrackingService,
  ) {}

  async onModuleInit(): Promise<void> {
    const { config: resolved, source } = await this.integrationConfig.resolveConfig('stape-sgtm');
    this.sgtmDomain = resolved?.sgtmDomain || '';

    if (this.sgtmDomain) {
      await this.initClient();
      this.logger.log(`Stape sGTM integration active (config from ${source})`);
    } else {
      this.logger.warn('Stape sGTM domain not configured — offline conversions disabled');
    }
  }

  private async initClient(): Promise<void> {
    try {
      // Dynamic import to handle cases where SDK is not installed
      const { default: StapeSGTM } = await import('stape-sgtm-nodejs');
      this.stapeClient = new StapeSGTM(this.sgtmDomain as any);
      this.logger.log(`Stape sGTM client initialized (${this.sgtmDomain})`);
    } catch {
      this.logger.warn('stape-sgtm-nodejs not available, falling back to direct HTTP');
      this.stapeClient = null;
    }
  }

  get isActive(): boolean {
    return !!this.sgtmDomain;
  }

  // Main method: send an offline conversion event to sGTM
  async sendEvent(data: StapeEventData): Promise<void> {
    if (!this.sgtmDomain) {
      this.logger.debug(`Stape not configured, skipping ${data.eventName} for ${data.personId}`);
      return;
    }

    // 1. Look up attribution data (click IDs) for this person
    const attribution = await this.getAttributionForPerson(data.personId);

    // 2. Build the event payload for sGTM
    const hashedEmail = this.hashEmail(data.email);
    const eventPayload = this.buildEventPayload(data, attribution, hashedEmail);

    // 3. Send to sGTM
    try {
      if (this.stapeClient) {
        await this.stapeClient.sendEventData(eventPayload);
      } else {
        await this.sendViaHttp(eventPayload);
      }

      this.logger.log(
        `Sent "${data.eventName}" to sGTM for person ${data.personId}` +
        (attribution.clickId ? ` (${attribution.clickIdType}:${attribution.clickId.slice(0, 12)}...)` : ' (no click ID)'),
      );

      // 4. Audit log + health status
      await this.auditLog.log('stape-event', data.personId, data.eventName, SOURCE, {
        hasClickId: !!attribution.clickId,
        clickIdType: attribution.clickIdType,
        value: data.value,
        dealId: data.dealId,
      });
      await this.syncStatus.markSuccess(SOURCE);
    } catch (err) {
      this.logger.error(`Failed to send "${data.eventName}" to sGTM: ${err}`);
      await this.syncStatus.markError(SOURCE, (err as Error).message);
      throw err;
    }
  }

  // Retrieve the best attribution data for a person.
  // Priority: tracking sessions with click_id → Twenty contactAttributions → fallback empty
  async getAttributionForPerson(personId: string): Promise<AttributionData> {
    // 1. Check tracking sessions first (most reliable — server-side captured)
    try {
      const bestSession = await this.trackingService.findBestSessionForPerson(personId);
      if (bestSession?.clickId) {
        return {
          clickId: bestSession.clickId,
          clickIdType: bestSession.clickIdType || null,
          source: bestSession.utmSource || null,
          medium: bestSession.utmMedium || null,
          campaign: bestSession.utmCampaign || null,
        };
      }
      // Session exists but no click_id — use its UTM data as fallback candidate
      if (bestSession) {
        return {
          clickId: null,
          clickIdType: null,
          source: bestSession.utmSource || null,
          medium: bestSession.utmMedium || null,
          campaign: bestSession.utmCampaign || null,
        };
      }
    } catch (err) {
      this.logger.debug(`Tracking session lookup failed for person ${personId}: ${err}`);
    }

    // 2. Fall back to Twenty contactAttributions
    try {
      const attributions = await this.twentyApi.findContactAttributionsByPerson(personId);

      for (const attr of attributions) {
        if (attr.clickId) {
          return {
            clickId: attr.clickId as string,
            clickIdType: attr.clickIdType as string,
            source: (attr.source as string) || null,
            medium: (attr.medium as string) || null,
            campaign: (attr.campaign as string) || null,
          };
        }
      }

      if (attributions.length > 0) {
        const latest = attributions[0];
        return {
          clickId: null,
          clickIdType: null,
          source: (latest.source as string) || null,
          medium: (latest.medium as string) || null,
          campaign: (latest.campaign as string) || null,
        };
      }
    } catch (err) {
      this.logger.warn(`Failed to fetch attribution for person ${personId}: ${err}`);
    }

    // 3. Check email engagement as attribution source
    try {
      const [metrics] = await this.dataSource.query(
        `SELECT emails_clicked, last_email_clicked_at
         FROM "trh_customerio_email_metrics" WHERE person_id = $1`,
        [personId],
      );
      if (metrics?.emails_clicked > 0) {
        return {
          clickId: null,
          clickIdType: null,
          source: 'email',
          medium: 'email',
          campaign: null,
          emailEngaged: true,
        };
      }
    } catch (err) {
      this.logger.debug(`Email metrics lookup failed for person ${personId}: ${err}`);
    }

    return { clickId: null, clickIdType: null, source: null, medium: null, campaign: null };
  }

  // Build the sGTM event payload — this maps to what sGTM tags expect
  private buildEventPayload(
    data: StapeEventData,
    attribution: AttributionData,
    hashedEmail: string,
  ): Record<string, unknown> {
    const payload: Record<string, unknown> = {
      event_name: data.eventName,
      // User data (hashed for privacy)
      user_data: {
        sha256_email_address: hashedEmail,
      },
      // Click IDs for offline conversion matching
      ...(attribution.clickId && attribution.clickIdType === 'google' && { gclid: attribution.clickId }),
      ...(attribution.clickId && attribution.clickIdType === 'linkedin' && { li_fat_id: attribution.clickId }),
      ...(attribution.clickId && attribution.clickIdType === 'facebook' && { fbclid: attribution.clickId }),
      // UTM data
      ...(attribution.source && { traffic_source: attribution.source }),
      ...(attribution.medium && { traffic_medium: attribution.medium }),
      ...(attribution.campaign && { traffic_campaign: attribution.campaign }),
      ...(attribution.emailEngaged && { email_engaged: true }),
    };

    // Event-specific fields
    switch (data.eventName) {
      case 'purchase':
        payload.value = data.value || 0;
        payload.currency = data.currency || 'USD';
        payload.transaction_id = data.dealId;
        payload.product = data.product;
        break;

      case 'deal_stage_change':
        payload.deal_stage = data.dealStage;
        payload.value = data.value || 0;
        payload.transaction_id = data.dealId;
        break;

      case 'qualified_lead':
        payload.lead_score = data.leadScore;
        break;

      case 'begin_checkout':
        payload.value = data.value || 0;
        payload.currency = data.currency || 'USD';
        payload.product = data.product;
        break;

      case 'generate_lead':
        payload.form_name = data.formName;
        break;
    }

    return payload;
  }

  // Direct HTTP fallback if stape-sgtm-nodejs SDK isn't available
  private async sendViaHttp(eventPayload: Record<string, unknown>): Promise<void> {
    const url = `${this.sgtmDomain}/data`;
    const res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(eventPayload),
    });

    if (!res.ok) {
      const body = await res.text();
      throw new Error(`sGTM POST failed (${res.status}): ${body.slice(0, 300)}`);
    }
  }

  // SHA-256 hash email for ad platform privacy compliance
  private hashEmail(email: string): string {
    return createHash('sha256')
      .update(email.trim().toLowerCase())
      .digest('hex');
  }

  // Convenience methods for common CRM events

  async trackDealWon(personId: string, email: string, dealId: string, value: number, product?: string): Promise<void> {
    await this.sendEvent({
      eventName: 'purchase',
      personId,
      email,
      value,
      currency: 'USD',
      dealId,
      product,
    });
  }

  async trackDealStageChange(personId: string, email: string, dealId: string, stage: string, value?: number): Promise<void> {
    await this.sendEvent({
      eventName: 'deal_stage_change',
      personId,
      email,
      dealStage: stage,
      dealId,
      value,
    });
  }

  async trackQualifiedLead(personId: string, email: string, leadScore?: number): Promise<void> {
    await this.sendEvent({
      eventName: 'qualified_lead',
      personId,
      email,
      leadScore,
    });
  }

  async trackTrialStarted(personId: string, email: string, value?: number, product?: string): Promise<void> {
    await this.sendEvent({
      eventName: 'begin_checkout',
      personId,
      email,
      value,
      product,
    });
  }

  async trackFormSubmitted(personId: string, email: string, formName: string): Promise<void> {
    await this.sendEvent({
      eventName: 'generate_lead',
      personId,
      email,
      formName,
    });
  }
}
