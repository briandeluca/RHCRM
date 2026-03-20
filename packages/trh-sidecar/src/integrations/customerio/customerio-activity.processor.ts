import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { DataSource } from 'typeorm';
import { TwentyApiService } from '../../twenty-api/twenty-api.service';
import { AuditLogService } from '../audit-log/audit-log.service';

const SOURCE = 'customerio';

// Maps Customer.io event types to human-readable note labels
const EVENT_LABELS: Record<string, string> = {
  email_sent: 'Email sent',
  email_opened: 'Email opened',
  email_clicked: 'Email link clicked',
  email_bounced: 'Email bounced',
  email_unsubscribed: 'Unsubscribed from email',
  email_complained: 'Email marked as spam',
};

// Maps Customer.io event types to metrics table columns
const EVENT_METRICS_MAP: Record<string, { countCol: string; tsCol?: string }> = {
  email_sent: { countCol: 'emails_sent', tsCol: 'last_email_sent_at' },
  email_opened: { countCol: 'emails_opened', tsCol: 'last_email_opened_at' },
  email_clicked: { countCol: 'emails_clicked', tsCol: 'last_email_clicked_at' },
  email_bounced: { countCol: 'emails_bounced' },
  email_unsubscribed: { countCol: 'emails_unsubscribed' },
  email_complained: { countCol: 'emails_complained' },
};

interface CustomerioActivityJob {
  eventType: string;
  customerId?: string;
  emailAddress?: string;
  subject?: string;
  campaignName?: string;
  actionName?: string;
  linkUrl?: string;
  timestamp?: number;
  eventId?: string;
}

@Processor('trh-customerio-activity')
export class CustomerioActivityProcessor extends WorkerHost {
  private readonly logger = new Logger(CustomerioActivityProcessor.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly twentyApi: TwentyApiService,
    private readonly auditLog: AuditLogService,
  ) {
    super();
  }

  async process(job: Job): Promise<void> {
    const data = job.data as CustomerioActivityJob;
    this.logger.log(`Processing Customer.io ${data.eventType} (job ${job.id})`);

    try {
      // Find the person in Twenty by Customer.io customer_id (which is the Twenty person ID)
      // or fall back to email lookup
      let personId = data.customerId;

      if (!personId && data.emailAddress) {
        const person = await this.twentyApi.findPersonByEmail(data.emailAddress);
        if (person) personId = person.id;
      }

      if (!personId) {
        this.logger.warn(`Cannot find person for Customer.io event: ${data.eventType} (${data.emailAddress})`);
        return;
      }

      // Create a note on the person's record for sales team visibility
      const label = EVENT_LABELS[data.eventType] || data.eventType;
      const timestamp = data.timestamp
        ? new Date(data.timestamp * 1000).toLocaleString()
        : new Date().toLocaleString();

      const bodyParts: string[] = [
        `**${label}:** ${data.subject || 'N/A'}`,
      ];

      if (data.campaignName) {
        bodyParts.push(`**Campaign:** ${data.campaignName}`);
      }
      if (data.actionName) {
        bodyParts.push(`**Action:** ${data.actionName}`);
      }
      if (data.linkUrl) {
        bodyParts.push(`**Link clicked:** ${data.linkUrl}`);
      }
      bodyParts.push(`**Time:** ${timestamp}`);

      const note = await this.twentyApi.createNote({
        title: `${label}: ${data.subject || 'Email activity'}`,
        body: bodyParts.join('\n'),
      });

      // Link note to the person
      await this.twentyApi.createNoteTarget({
        noteId: note.id,
        personId,
      });

      // Increment email engagement metrics
      await this.upsertEmailMetrics(personId, data.eventType, data.timestamp);

      await this.auditLog.log('note', note.id, 'customerio-email-activity', SOURCE, {
        eventType: data.eventType,
        personId,
        subject: data.subject,
        campaignName: data.campaignName,
      });

      this.logger.log(`Created email activity note for person ${personId}: ${label}`);
    } catch (err) {
      this.logger.error(`Failed to process Customer.io activity: ${err}`);
      throw err; // BullMQ will retry
    }
  }

  // Upsert email engagement metrics for a person
  private async upsertEmailMetrics(
    personId: string,
    eventType: string,
    eventTimestamp?: number,
  ): Promise<void> {
    const mapping = EVENT_METRICS_MAP[eventType];
    if (!mapping) return;

    const ts = eventTimestamp ? new Date(eventTimestamp * 1000) : new Date();

    try {
      if (mapping.tsCol) {
        // Event type has both a counter and a timestamp column
        await this.dataSource.query(
          `INSERT INTO "trh_customerio_email_metrics" ("person_id", "${mapping.countCol}", "${mapping.tsCol}", "updated_at")
           VALUES ($1, 1, $2, now())
           ON CONFLICT ("person_id") DO UPDATE SET
             "${mapping.countCol}" = "trh_customerio_email_metrics"."${mapping.countCol}" + 1,
             "${mapping.tsCol}" = GREATEST("trh_customerio_email_metrics"."${mapping.tsCol}", $2),
             "updated_at" = now()`,
          [personId, ts],
        );
      } else {
        // Event type only has a counter column
        await this.dataSource.query(
          `INSERT INTO "trh_customerio_email_metrics" ("person_id", "${mapping.countCol}", "updated_at")
           VALUES ($1, 1, now())
           ON CONFLICT ("person_id") DO UPDATE SET
             "${mapping.countCol}" = "trh_customerio_email_metrics"."${mapping.countCol}" + 1,
             "updated_at" = now()`,
          [personId],
        );
      }
    } catch (err) {
      // Non-fatal: log and continue — the Note was already created
      this.logger.warn(`Failed to upsert email metrics for person ${personId}: ${err}`);
    }
  }
}
