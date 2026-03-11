import { Injectable, Logger } from '@nestjs/common';
import { TwentyApiService } from '../../twenty-api/twenty-api.service';
import { CustomerioService } from '../customerio/customerio.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { normalizeUtm } from '../../tracking/utm-normalizer';

const SOURCE = 'rb2b';

export interface Rb2bPersonPayload {
  email: string;
  first_name?: string;
  last_name?: string;
  company_name?: string;
  job_title?: string;
  linkedin_url?: string;
  phone?: string;
  // Attribution fields (from RB2B's visitor tracking)
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  utm_term?: string;
  click_id?: string;
  click_id_type?: string;
  landing_page?: string;
  referring_url?: string;
  gclid?: string;
  fbclid?: string;
  li_fat_id?: string;
}

@Injectable()
export class Rb2bService {
  private readonly logger = new Logger(Rb2bService.name);

  constructor(
    private readonly twentyApi: TwentyApiService,
    private readonly customerioService: CustomerioService,
    private readonly auditLog: AuditLogService,
  ) {}

  async processVisitor(payload: Rb2bPersonPayload): Promise<void> {
    const { email } = payload;

    if (!email) {
      this.logger.warn('RB2B payload missing email, skipping');
      return;
    }

    // 1. Find or create person in Twenty
    let person = await this.twentyApi.findPersonByEmail(email);
    let isNew = false;

    if (!person) {
      person = await this.twentyApi.createPerson({
        name: {
          firstName: payload.first_name || '',
          lastName: payload.last_name || '',
        },
        emails: { primaryEmail: email },
        phones: payload.phone ? { primaryPhoneNumber: payload.phone } : undefined,
        jobTitle: payload.job_title || '',
        linkedinLink: payload.linkedin_url ? { url: payload.linkedin_url, label: 'LinkedIn' } : undefined,
        lifecycleStage: 'LEAD',
        leadSource: SOURCE,
      });
      isNew = true;
      this.logger.log(`Created new person ${person.id} from RB2B (${email})`);
    } else {
      // Enrich ONLY empty fields — never overwrite existing data
      const updates: Record<string, unknown> = {};

      if (!person.jobTitle && payload.job_title) {
        updates.jobTitle = payload.job_title;
      }
      if (!person.linkedinLink && payload.linkedin_url) {
        updates.linkedinLink = { url: payload.linkedin_url, label: 'LinkedIn' };
      }
      if (!person.phones && payload.phone) {
        updates.phones = { primaryPhoneNumber: payload.phone };
      }

      if (Object.keys(updates).length > 0) {
        await this.twentyApi.updatePerson(person.id, updates);
        this.logger.log(`Enriched person ${person.id} with RB2B data: ${Object.keys(updates).join(', ')}`);
      } else {
        this.logger.debug(`Person ${person.id} already has all RB2B fields, no enrichment needed`);
      }
    }

    // 2. Create contactAttribution record with full UTM data + click IDs
    const attribution = this.buildAttribution(payload);
    if (attribution) {
      await this.twentyApi.createContactAttribution({
        personId: person.id,
        touchpointType: isNew ? 'FIRST_TOUCH' : 'SESSION',
        ...attribution,
      });
      this.logger.debug(`Created contactAttribution for person ${person.id}`);
    }

    // 3. Auto-associate with company by email domain
    if (!person.companyId) {
      const domain = email.split('@')[1];
      if (domain) {
        const company = await this.twentyApi.findCompanyByDomain(domain);
        if (company) {
          await this.twentyApi.updatePerson(person.id, { companyId: company.id });
          this.logger.log(`Auto-linked person ${person.id} to company ${company.id} via domain "${domain}"`);
        }
      }
    }

    // 4. Sync to Customer.io
    if (this.customerioService.isActive) {
      try {
        await this.customerioService.identifyPerson({
          id: person.id,
          email,
          firstName: payload.first_name || '',
          lastName: payload.last_name || '',
          lifecycleStage: (person.lifecycleStage as string) || 'LEAD',
          companyName: payload.company_name,
          leadSource: SOURCE,
        });
      } catch (err) {
        this.logger.warn(`Customer.io sync failed for person ${person.id}: ${err}`);
      }
    }

    // 5. Audit log
    await this.auditLog.log(
      'person',
      person.id,
      isNew ? 'create' : 'enrich',
      SOURCE,
      {
        email,
        companyName: payload.company_name,
        jobTitle: payload.job_title,
        hasAttribution: !!attribution,
      },
    );
  }

  // Normalize click IDs from various formats RB2B may send
  private buildAttribution(payload: Rb2bPersonPayload): Record<string, unknown> | null {
    const hasUtms = payload.utm_source || payload.utm_medium || payload.utm_campaign;

    // Resolve click ID: explicit field OR platform-specific fields
    let clickId = payload.click_id;
    let clickIdType = payload.click_id_type;

    if (!clickId) {
      if (payload.gclid) {
        clickId = payload.gclid;
        clickIdType = 'google';
      } else if (payload.li_fat_id) {
        clickId = payload.li_fat_id;
        clickIdType = 'linkedin';
      } else if (payload.fbclid) {
        clickId = payload.fbclid;
        clickIdType = 'facebook';
      }
    }

    if (!hasUtms && !clickId) return null;

    const utm = normalizeUtm({
      source: payload.utm_source,
      medium: payload.utm_medium,
      campaign: payload.utm_campaign,
      content: payload.utm_content,
      term: payload.utm_term,
    });

    return {
      source: utm.source,
      medium: utm.medium,
      campaign: utm.campaign,
      content: utm.content,
      term: utm.term,
      clickId,
      clickIdType,
      landingPage: payload.landing_page,
      referringUrl: payload.referring_url,
      capturedAt: new Date().toISOString(),
    };
  }
}
