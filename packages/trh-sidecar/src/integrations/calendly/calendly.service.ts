import { Injectable, Logger } from '@nestjs/common';
import * as crypto from 'crypto';
import { TwentyApiService } from '../../twenty-api/twenty-api.service';
import { CustomerioService } from '../customerio/customerio.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { normalizeUtm } from '../../tracking/utm-normalizer';

const SOURCE = 'calendly';

// ── Calendly Webhook Types ─────────────────────────────────────────

export interface CalendlyWebhookEnvelope {
  event: 'invitee.created' | 'invitee.canceled';
  created_at: string;
  created_by: string;
  payload: CalendlyInviteePayload;
}

export interface CalendlyInviteePayload {
  uri: string;
  email: string;
  name: string;
  status: 'active' | 'canceled';
  timezone: string;
  created_at: string;
  updated_at: string;
  cancel_url: string;
  reschedule_url: string;
  scheduled_event: CalendlyScheduledEvent;
  questions_and_answers: CalendlyQA[];
  tracking: CalendlyTracking;
  rescheduled: boolean;
  old_invitee: string | null;
  new_invitee: string | null;
  cancellation?: CalendlyCancellation;
  text_reminder_number?: string | null;
}

export interface CalendlyScheduledEvent {
  uri: string;
  name: string;
  status: 'active' | 'canceled';
  start_time: string;
  end_time: string;
  event_type: string;
  location?: CalendlyLocation;
  invitees_counter: { total: number; active: number; limit: number };
  event_memberships: CalendlyEventMembership[];
  event_guests: CalendlyEventGuest[];
  created_at: string;
  updated_at: string;
}

export interface CalendlyEventMembership {
  user: string;
  user_email: string;
}

export interface CalendlyEventGuest {
  email: string;
  created_at: string;
  updated_at: string;
}

export interface CalendlyQA {
  question: string;
  answer: string;
  position: number;
}

export interface CalendlyTracking {
  utm_campaign: string | null;
  utm_source: string | null;
  utm_medium: string | null;
  utm_content: string | null;
  utm_term: string | null;
  salesforce_uuid: string | null;
}

export interface CalendlyCancellation {
  canceled_by: string;
  canceler_type: string;
  reason: string;
  created_at: string;
}

export interface CalendlyLocation {
  type: string;
  location?: string;
  join_url?: string;
}

type PersonRecord = Record<string, unknown> & {
  id: string;
  emails?: { primaryEmail?: string };
  name?: { firstName?: string; lastName?: string };
  companyId?: string;
  lifecycleStage?: string;
};

// ── Service ────────────────────────────────────────────────────────

@Injectable()
export class CalendlyService {
  private readonly logger = new Logger(CalendlyService.name);

  constructor(
    private readonly twentyApi: TwentyApiService,
    private readonly customerioService: CustomerioService,
    private readonly auditLog: AuditLogService,
  ) {}

  // ── Signature Verification ─────────────────────────────────────

  static verifySignature(sigHeader: string, rawBody: string, signingKey: string): boolean {
    try {
      const parts: Record<string, string> = {};
      for (const segment of sigHeader.split(',')) {
        const [key, value] = segment.split('=', 2);
        parts[key] = value;
      }

      const timestamp = parts['t'];
      const signature = parts['v1'];
      if (!timestamp || !signature) return false;

      const payload = `${timestamp}.${rawBody}`;
      const expected = crypto
        .createHmac('sha256', signingKey)
        .update(payload)
        .digest('hex');

      return crypto.timingSafeEqual(
        Buffer.from(signature),
        Buffer.from(expected),
      );
    } catch {
      return false;
    }
  }

  // ── Event Routing ──────────────────────────────────────────────

  async processWebhook(envelope: CalendlyWebhookEnvelope): Promise<void> {
    switch (envelope.event) {
      case 'invitee.created':
        await this.handleInviteeCreated(envelope.payload);
        break;
      case 'invitee.canceled':
        await this.handleInviteeCanceled(envelope.payload);
        break;
      default:
        this.logger.debug(`Ignoring Calendly event: ${envelope.event}`);
    }
  }

  // ── Invitee Created (includes reschedule) ──────────────────────

  private async handleInviteeCreated(payload: CalendlyInviteePayload): Promise<void> {
    const scheduledEvent = payload.scheduled_event;
    const organizerEmail = scheduledEvent.event_memberships[0]?.user_email?.toLowerCase() || '';

    // Build attendee list: primary invitee + event guests (exclude organizer)
    const allAttendees = [
      { email: payload.email, name: payload.name },
      ...scheduledEvent.event_guests.map((g) => ({ email: g.email, name: g.email })),
    ].filter((a) => a.email.toLowerCase() !== organizerEmail);

    if (allAttendees.length === 0) {
      this.logger.warn(`Calendly event ${payload.uri} has no external attendees, skipping`);
      return;
    }

    // Check if this is a reschedule (old_invitee set on the new booking)
    if (payload.old_invitee) {
      await this.handleReschedule(payload, allAttendees);
      return;
    }

    // 1. Match attendees to persons in Twenty (create if not found)
    const matchedPersons = await this.matchOrCreatePersons(allAttendees);

    // 2. Create attribution from Calendly tracking params
    const attribution = this.extractAttribution(payload.tracking);
    if (attribution) {
      for (const person of matchedPersons) {
        await this.twentyApi.createContactAttribution({
          personId: person.id,
          touchpointType: 'SESSION',
          ...attribution,
        });
      }
      this.logger.debug(`Created contactAttribution for ${matchedPersons.length} attendee(s)`);
    }

    // 3. Create meeting note
    const qAndA = payload.questions_and_answers || [];
    const noteBody = this.formatMeetingBody(payload, qAndA);

    const note = await this.twentyApi.createNote({
      title: scheduledEvent.name,
      body: noteBody,
    });

    // 4. Link note to persons, companies, opportunities
    await this.linkNoteToTargets(note.id, matchedPersons);

    // 5. Auto-associate persons with companies by email domain
    await this.autoAssociateCompanies(matchedPersons);

    // 6. Fire Customer.io events
    await this.fireCustomerioEvents(matchedPersons, allAttendees, payload);

    // 7. Audit log
    await this.auditLog.log('note', note.id, 'create', SOURCE, {
      inviteeUri: payload.uri,
      title: scheduledEvent.name,
      attendeeCount: matchedPersons.length,
      hasAttribution: !!attribution,
    });

    this.logger.log(
      `Processed Calendly invitee.created ${payload.uri}: ${matchedPersons.length} attendee(s), note ${note.id}`,
    );
  }

  // ── Reschedule (invitee.created with old_invitee) ──────────────

  private async handleReschedule(
    payload: CalendlyInviteePayload,
    allAttendees: Array<{ email: string; name: string }>,
  ): Promise<void> {
    const scheduledEvent = payload.scheduled_event;
    const existingNotes = await this.twentyApi.findNotes(
      `title[like]:%${scheduledEvent.name}%`,
      5,
    );

    if (existingNotes.length > 0) {
      const note = existingNotes[0] as Record<string, unknown>;
      const newBody =
        ((note.body as string) || '') +
        `\n\n---\n**Rescheduled:** ${new Date(scheduledEvent.start_time).toLocaleString()} → ${new Date(scheduledEvent.end_time).toLocaleString()}`;

      await this.twentyApi.updateNote(note.id as string, { body: newBody });

      await this.auditLog.log('note', note.id as string, 'reschedule', SOURCE, {
        inviteeUri: payload.uri,
        newStartTime: scheduledEvent.start_time,
      });

      this.logger.log(`Updated note ${note.id} for rescheduled Calendly booking`);
    } else {
      // No existing note found — treat as new booking
      this.logger.warn(`No existing note for rescheduled booking, creating new`);
      // Reset old_invitee to avoid infinite recursion
      const freshPayload = { ...payload, old_invitee: null };
      await this.handleInviteeCreated(freshPayload);
    }
  }

  // ── Invitee Canceled ───────────────────────────────────────────

  private async handleInviteeCanceled(payload: CalendlyInviteePayload): Promise<void> {
    // Reschedule fires cancel + create — skip the cancel half
    if (payload.rescheduled) {
      this.logger.debug(`Skipping cancel for rescheduled Calendly booking (new_invitee: ${payload.new_invitee})`);
      return;
    }

    const scheduledEvent = payload.scheduled_event;
    const existingNotes = await this.twentyApi.findNotes(
      `title[like]:%${scheduledEvent.name}%`,
      5,
    );

    if (existingNotes.length > 0) {
      const note = existingNotes[0] as Record<string, unknown>;
      const reason = payload.cancellation?.reason ? ` — ${payload.cancellation.reason}` : '';
      const newBody =
        ((note.body as string) || '') +
        `\n\n---\n**CANCELLED** (${new Date().toLocaleString()})${reason}`;

      await this.twentyApi.updateNote(note.id as string, {
        title: `[CANCELLED] ${note.title}`,
        body: newBody,
      });

      await this.auditLog.log('note', note.id as string, 'cancel', SOURCE, {
        inviteeUri: payload.uri,
        canceledBy: payload.cancellation?.canceled_by,
        cancelerType: payload.cancellation?.canceler_type,
      });

      this.logger.log(`Marked note ${note.id} as cancelled for Calendly booking`);
    } else {
      this.logger.warn(`No existing note found for cancelled Calendly booking ${payload.uri}`);
    }
  }

  // ── Helpers ────────────────────────────────────────────────────

  private async matchOrCreatePersons(
    attendees: Array<{ email: string; name: string }>,
  ): Promise<PersonRecord[]> {
    const matchedPersons: PersonRecord[] = [];

    for (const attendee of attendees) {
      let person = (await this.twentyApi.findPersonByEmail(attendee.email)) as PersonRecord | null;

      if (!person) {
        const nameParts = attendee.name.split(' ');
        const firstName = nameParts[0] || '';
        const lastName = nameParts.slice(1).join(' ') || '';

        person = (await this.twentyApi.createPerson({
          name: { firstName, lastName },
          emails: { primaryEmail: attendee.email },
          lifecycleStage: 'LEAD',
          leadSource: SOURCE,
        })) as PersonRecord;
        this.logger.log(`Created new person ${person.id} from Calendly booking (${attendee.email})`);
      }

      matchedPersons.push(person);
    }

    return matchedPersons;
  }

  private async linkNoteToTargets(noteId: string, persons: PersonRecord[]): Promise<void> {
    for (const person of persons) {
      await this.twentyApi.createNoteTarget({ noteId, personId: person.id });

      if (person.companyId) {
        await this.twentyApi.createNoteTarget({ noteId, companyId: person.companyId as string });

        try {
          const opportunities = await this.twentyApi.findOpportunitiesByCompany(
            person.companyId as string,
          );
          for (const opp of opportunities) {
            await this.twentyApi.createNoteTarget({ noteId, opportunityId: opp.id });
          }
        } catch (err) {
          this.logger.warn(`Failed to link note to opportunities for company ${person.companyId}: ${err}`);
        }
      }
    }
  }

  private async autoAssociateCompanies(persons: PersonRecord[]): Promise<void> {
    for (const person of persons) {
      if (!person.companyId) {
        const domain = ((person.emails?.primaryEmail as string) || '').split('@')[1];
        if (domain) {
          const company = await this.twentyApi.findCompanyByDomain(domain);
          if (company) {
            await this.twentyApi.updatePerson(person.id, { companyId: company.id });
            this.logger.log(`Auto-linked person ${person.id} to company ${company.id} via domain`);
          }
        }
      }
    }
  }

  private async fireCustomerioEvents(
    matchedPersons: PersonRecord[],
    attendees: Array<{ email: string; name: string }>,
    payload: CalendlyInviteePayload,
  ): Promise<void> {
    if (!this.customerioService.isActive) return;

    const scheduledEvent = payload.scheduled_event;
    const organizerEmail = scheduledEvent.event_memberships[0]?.user_email || '';

    for (const person of matchedPersons) {
      try {
        const attendee = attendees.find(
          (a) => a.email.toLowerCase() === ((person.emails?.primaryEmail as string) || '').toLowerCase(),
        );

        await this.customerioService.identifyPerson({
          id: person.id,
          email: attendee?.email || '',
          firstName: (person.name?.firstName as string) || '',
          lastName: (person.name?.lastName as string) || '',
          lifecycleStage: (person.lifecycleStage as string) || 'LEAD',
          leadSource: SOURCE,
        });

        await this.customerioService.trackEvent(person.id, 'meeting_booked', {
          title: scheduledEvent.name,
          startTime: scheduledEvent.start_time,
          organizer: organizerEmail,
        });
      } catch (err) {
        this.logger.warn(`Customer.io sync failed for person ${person.id}: ${err}`);
      }
    }
  }

  private extractAttribution(tracking: CalendlyTracking): Record<string, unknown> | null {
    if (!tracking) return null;

    const hasData = tracking.utm_source || tracking.utm_campaign;
    if (!hasData) return null;

    const utm = normalizeUtm({
      source: tracking.utm_source,
      medium: tracking.utm_medium,
      campaign: tracking.utm_campaign,
    });

    return {
      source: utm.source,
      medium: utm.medium,
      campaign: utm.campaign,
      capturedAt: new Date().toISOString(),
    };
  }

  private formatMeetingBody(
    payload: CalendlyInviteePayload,
    qAndA: CalendlyQA[],
  ): string {
    const parts: string[] = [];
    const scheduledEvent = payload.scheduled_event;

    const start = new Date(scheduledEvent.start_time).toLocaleString();
    const end = new Date(scheduledEvent.end_time).toLocaleString();
    parts.push(`**When:** ${start} – ${end}`);

    const organizerEmail = scheduledEvent.event_memberships[0]?.user_email || 'unknown';
    parts.push(`**Organizer:** ${organizerEmail}`);

    // Primary invitee + guests
    const allNames = [
      `${payload.name} (${payload.email})`,
      ...scheduledEvent.event_guests.map((g) => g.email),
    ];
    parts.push(`**Attendees:** ${allNames.join(', ')}`);

    if (qAndA.length > 0) {
      parts.push('\n**Pre-meeting questions:**');
      for (const qa of qAndA.sort((a, b) => a.position - b.position)) {
        parts.push(`- **${qa.question}:** ${qa.answer}`);
      }
    }

    if (scheduledEvent.location?.join_url) {
      parts.push(`\n**Meeting link:** ${scheduledEvent.location.join_url}`);
    }

    // Invitee URI as reference
    const inviteeId = payload.uri.split('/').pop() || payload.uri;
    parts.push(`\n**Calendly Invitee ID:** ${inviteeId}`);

    return parts.join('\n');
  }
}
