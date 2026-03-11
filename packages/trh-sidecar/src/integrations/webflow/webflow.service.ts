import { Injectable, Logger } from '@nestjs/common';
import { TwentyApiService } from '../../twenty-api/twenty-api.service';
import { CustomerioService } from '../customerio/customerio.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { IdentityResolutionService } from '../../tracking/identity-resolution.service';
import { normalizeUtm } from '../../tracking/utm-normalizer';

const SOURCE = 'webflow-form';

// Form-specific lifecycle and event mappings
const FORM_EVENT_MAP: Record<string, { customerioEvent: string; lifecycleStage: string }> = {
  demo_request: { customerioEvent: 'demo_requested', lifecycleStage: 'LEAD' },
  trial_signup: { customerioEvent: 'trial_requested', lifecycleStage: 'LEAD' },
  partner_inquiry: { customerioEvent: 'partner_inquiry', lifecycleStage: 'LEAD' },
  newsletter: { customerioEvent: 'newsletter_subscribed', lifecycleStage: '' }, // No lifecycle change for newsletter
};

export interface WebflowFormPayload {
  // Core form fields
  email: string;
  first_name?: string;
  last_name?: string;
  company?: string;
  phone?: string;
  message?: string;
  _form_name?: string;
  // Attribution fields injected by GTM hidden field tag
  utm_source?: string;
  utm_medium?: string;
  utm_campaign?: string;
  utm_content?: string;
  utm_term?: string;
  click_id?: string;
  click_id_type?: string;
  landing_page?: string;
  referring_url?: string;
  captured_at?: string;
  // Tracking fields injected by trh-tracking.js
  _trh_vid?: string;
  _trh_sid?: string;
}

@Injectable()
export class WebflowService {
  private readonly logger = new Logger(WebflowService.name);

  constructor(
    private readonly twentyApi: TwentyApiService,
    private readonly customerioService: CustomerioService,
    private readonly auditLog: AuditLogService,
    private readonly identityResolution: IdentityResolutionService,
  ) {}

  async processFormSubmission(payload: WebflowFormPayload): Promise<void> {
    const { email } = payload;

    if (!email) {
      this.logger.warn('Webflow form payload missing email, skipping');
      return;
    }

    const formName = payload._form_name || 'website_form';

    // 1. Find or create person
    let person = await this.twentyApi.findPersonByEmail(email);
    let isNew = false;

    if (!person) {
      const lifecycleStage = FORM_EVENT_MAP[formName]?.lifecycleStage || 'LEAD';

      person = await this.twentyApi.createPerson({
        name: {
          firstName: payload.first_name || '',
          lastName: payload.last_name || '',
        },
        emails: { primaryEmail: email },
        phones: payload.phone ? { primaryPhoneNumber: payload.phone } : undefined,
        lifecycleStage: lifecycleStage || 'LEAD',
        leadSource: payload.utm_source || 'website_form',
      });
      isNew = true;
      this.logger.log(`Created new person ${person.id} from Webflow form "${formName}" (${email})`);
    }

    // 2. Link visitor to person (identity resolution)
    if (payload._trh_vid) {
      try {
        await this.identityResolution.linkVisitorToPerson(payload._trh_vid, person.id);
      } catch (err) {
        this.logger.warn(`Identity resolution failed for vid=${payload._trh_vid}: ${err}`);
      }
    }

    // 3. Create contactAttribution record with normalized UTM data
    const utm = normalizeUtm({
      source: payload.utm_source,
      medium: payload.utm_medium,
      campaign: payload.utm_campaign,
      content: payload.utm_content,
      term: payload.utm_term,
    });

    if (utm.source || payload.click_id) {
      await this.twentyApi.createContactAttribution({
        personId: person.id,
        touchpointType: isNew ? 'FIRST_TOUCH' : 'SESSION',
        source: utm.source,
        medium: utm.medium,
        campaign: utm.campaign,
        content: utm.content,
        term: utm.term,
        clickId: payload.click_id,
        clickIdType: payload.click_id_type,
        landingPage: payload.landing_page,
        referringUrl: payload.referring_url,
        capturedAt: payload.captured_at || new Date().toISOString(),
      });
      this.logger.debug(`Created contactAttribution for person ${person.id} (${utm.source}/${utm.medium})`);
    }

    // 4. Auto-associate with company by email domain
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

    // 5. Create note with form submission context
    const bodyParts: string[] = [];
    if (payload.message) bodyParts.push(`**Message:** ${payload.message}`);
    if (payload.company) bodyParts.push(`**Company:** ${payload.company}`);
    bodyParts.push(`**Source:** ${payload.utm_source || 'direct'}/${payload.utm_medium || 'none'}`);
    if (payload.utm_campaign) bodyParts.push(`**Campaign:** ${payload.utm_campaign}`);
    if (payload.landing_page) bodyParts.push(`**Landing page:** ${payload.landing_page}`);

    const note = await this.twentyApi.createNote({
      title: `Form: ${formName}`,
      body: bodyParts.join('\n'),
    });

    // Link note to the person
    await this.twentyApi.createNoteTarget({
      noteId: note.id,
      personId: person.id,
    });

    // 6. Sync to Customer.io
    if (this.customerioService.isActive) {
      try {
        // For newsletter-only forms, just identify + track event (no lifecycle change)
        const formConfig = FORM_EVENT_MAP[formName];

        await this.customerioService.identifyPerson({
          id: person.id,
          email,
          firstName: payload.first_name || '',
          lastName: payload.last_name || '',
          lifecycleStage: (person.lifecycleStage as string) || 'LEAD',
          companyName: payload.company,
          leadSource: payload.utm_source || 'website_form',
        });

        // Fire form-specific event
        const eventName = formConfig?.customerioEvent || 'form_submitted';
        await this.customerioService.trackEvent(person.id, eventName, {
          form_name: formName,
          source: payload.utm_source,
          medium: payload.utm_medium,
          campaign: payload.utm_campaign,
          landing_page: payload.landing_page,
        });

        // Also fire the generic form_submitted event if form-specific is different
        if (formConfig?.customerioEvent && formConfig.customerioEvent !== 'form_submitted') {
          await this.customerioService.trackEvent(person.id, 'form_submitted', {
            form_name: formName,
            source: payload.utm_source,
          });
        }
      } catch (err) {
        this.logger.warn(`Customer.io sync failed for person ${person.id}: ${err}`);
      }
    }

    // 7. Audit log
    await this.auditLog.log(
      'person',
      person.id,
      isNew ? 'create' : 'form-submit',
      SOURCE,
      {
        formName,
        email,
        hasAttribution: !!(payload.utm_source || payload.click_id),
        company: payload.company,
      },
    );
  }
}
