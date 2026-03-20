import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TrackClient, RegionUS } from 'customerio-node';
import { IntegrationConfigService } from '../../admin/integration-config.service';

export interface CustomerioPersonData {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
  lifecycleStage: string;
  leadScore?: number;
  companyName?: string;
  rhSubscription?: string;
  icpFit?: number;
  icpConfidence?: number;
  leadSource?: string;
  // Segment/audience sync fields
  companyIndustry?: string;
  companySize?: number;
  hasActiveSubscription?: boolean;
  lastWebsiteVisit?: string;
  totalSessions?: number;
  totalPageviews?: number;
  // Email engagement metrics
  emailsSent?: number;
  emailsOpened?: number;
  emailsClicked?: number;
  emailsBounced?: number;
  emailsUnsubscribed?: number;
  emailOpenRate?: number;
  emailClickRate?: number;
  lastEmailOpenedAt?: string;
  lastEmailClickedAt?: string;
  emailEngagementScore?: number;
}

@Injectable()
export class CustomerioService implements OnModuleInit {
  private readonly logger = new Logger(CustomerioService.name);
  private cio: TrackClient | null = null;

  constructor(
    private config: ConfigService,
    private integrationConfig: IntegrationConfigService,
  ) {}

  async onModuleInit(): Promise<void> {
    const { config: resolved, source } = await this.integrationConfig.resolveConfig('customerio');
    const siteId = resolved?.siteId;
    const apiKey = resolved?.apiKey;

    if (siteId && apiKey) {
      this.cio = new TrackClient(siteId, apiKey, { region: RegionUS });
      this.logger.log(`Customer.io integration active (config from ${source})`);
    } else {
      this.logger.warn('Customer.io SDK not initialized — missing credentials');
    }
  }

  private ensureClient(): TrackClient {
    if (!this.cio) {
      throw new Error('Customer.io client not initialized (missing credentials)');
    }
    return this.cio;
  }

  // Sync person profile to Customer.io
  // Call on create, update, lifecycle change, or during daily batch sync
  async identifyPerson(person: CustomerioPersonData): Promise<void> {
    const cio = this.ensureClient();

    await cio.identify(person.id, {
      email: person.email,
      first_name: person.firstName,
      last_name: person.lastName,
      lifecycle_stage: person.lifecycleStage,
      lead_score: person.leadScore,
      company_name: person.companyName,
      rh_subscription: person.rhSubscription,
      icp_fit: person.icpFit,
      icp_confidence: person.icpConfidence,
      lead_source: person.leadSource,
      company_industry: person.companyIndustry,
      company_size: person.companySize,
      has_active_subscription: person.hasActiveSubscription,
      last_website_visit: person.lastWebsiteVisit,
      total_sessions: person.totalSessions,
      total_pageviews: person.totalPageviews,
      // Email engagement
      emails_sent: person.emailsSent,
      emails_opened: person.emailsOpened,
      emails_clicked: person.emailsClicked,
      emails_bounced: person.emailsBounced,
      emails_unsubscribed: person.emailsUnsubscribed,
      email_open_rate: person.emailOpenRate,
      email_click_rate: person.emailClickRate,
      last_email_opened_at: person.lastEmailOpenedAt,
      last_email_clicked_at: person.lastEmailClickedAt,
      email_engagement_score: person.emailEngagementScore,
    });

    this.logger.debug(`Identified person ${person.id} (${person.email}) in Customer.io`);
  }

  // Fire event that triggers Customer.io campaigns/sequences
  async trackEvent(personId: string, eventName: string, data?: Record<string, unknown>): Promise<void> {
    const cio = this.ensureClient();

    await cio.track(personId, { name: eventName, data });

    this.logger.debug(`Tracked event "${eventName}" for person ${personId}`);
  }

  // Suppress (unsubscribe) a person — stops all messaging
  async suppress(personId: string): Promise<void> {
    const cio = this.ensureClient();

    await cio.suppress(personId);

    this.logger.log(`Suppressed person ${personId} in Customer.io`);
  }

  // Convenience: identify + fire lifecycle event in one call
  async handleLifecycleChange(
    person: CustomerioPersonData,
    newStage: string,
    eventData?: Record<string, unknown>,
  ): Promise<void> {
    await this.identifyPerson({ ...person, lifecycleStage: newStage });
    await this.trackEvent(person.id, `became_${newStage.toLowerCase()}`, eventData);
  }

  // Check if the service is configured and ready
  get isActive(): boolean {
    return this.cio !== null;
  }
}
