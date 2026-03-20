import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { TwentyMetadataService } from './twenty-metadata.service';

/**
 * Provisions custom objects in Twenty CRM at startup.
 * Idempotent — skips creation if objects already exist.
 */
@Injectable()
export class TwentySchemaProvisionerService implements OnModuleInit {
  private readonly logger = new Logger(TwentySchemaProvisionerService.name);

  constructor(private readonly metadata: TwentyMetadataService) {}

  async onModuleInit(): Promise<void> {
    try {
      await this.ensureMeetingTranscriptObjects();
      await this.ensureWebSessionObject();
      await this.ensurePersonEmailEngagementFields();
    } catch (err) {
      this.logger.error(
        `Failed to provision custom objects: ${err instanceof Error ? err.message : err}`,
      );
    }
  }

  private async ensureMeetingTranscriptObjects(): Promise<void> {
    // 1. meetingTranscript object
    let mtId = await this.metadata.findObjectByName('meetingTranscript');

    if (mtId) {
      this.logger.log('meetingTranscript object already exists');
    } else {
      this.logger.log('Creating meetingTranscript custom object...');
      mtId = await this.metadata.createObject({
        nameSingular: 'meetingTranscript',
        namePlural: 'meetingTranscripts',
        labelSingular: 'Meeting Transcript',
        labelPlural: 'Meeting Transcripts',
        description: 'Fireflies meeting transcripts with structured metadata',
        icon: 'IconMicrophone',
      });
      this.logger.log(`Created meetingTranscript object (id: ${mtId})`);

      // Add custom fields (title/name is auto-created with the object)
      const fields: Array<{
        name: string;
        label: string;
        type: string;
        description?: string;
      }> = [
        { name: 'meetingDate', label: 'Meeting Date', type: 'DATE_TIME', description: 'When the meeting occurred' },
        { name: 'organizer', label: 'Organizer', type: 'TEXT', description: 'Organizer email address' },
        { name: 'attendees', label: 'Attendees', type: 'TEXT', description: 'Comma-separated attendee emails' },
        { name: 'duration', label: 'Duration', type: 'NUMBER', description: 'Duration in seconds' },
        { name: 'transcriptUrl', label: 'Transcript URL', type: 'TEXT', description: 'Link to full transcript on Fireflies' },
        { name: 'audioUrl', label: 'Audio URL', type: 'TEXT', description: 'Link to audio recording' },
        { name: 'videoUrl', label: 'Video URL', type: 'TEXT', description: 'Link to video recording' },
        { name: 'firefliesTranscriptId', label: 'Fireflies ID', type: 'TEXT', description: 'Fireflies transcript ID for deduplication' },
      ];

      for (const field of fields) {
        try {
          await this.metadata.createField({
            objectMetadataId: mtId,
            ...field,
          });
          this.logger.debug(`  Created field: ${field.name}`);
        } catch (err) {
          this.logger.warn(`  Failed to create field ${field.name}: ${err instanceof Error ? err.message : err}`);
        }
      }

      this.logger.log('meetingTranscript fields created');
    }

    // 2. meetingTranscriptTarget object (polymorphic join table)
    let mttId = await this.metadata.findObjectByName('meetingTranscriptTarget');

    if (mttId) {
      this.logger.log('meetingTranscriptTarget object already exists');
    } else {
      this.logger.log('Creating meetingTranscriptTarget custom object...');
      mttId = await this.metadata.createObject({
        nameSingular: 'meetingTranscriptTarget',
        namePlural: 'meetingTranscriptTargets',
        labelSingular: 'Meeting Transcript Target',
        labelPlural: 'Meeting Transcript Targets',
        description: 'Links meeting transcripts to persons, companies, and opportunities',
        icon: 'IconLink',
      });
      this.logger.log(`Created meetingTranscriptTarget object (id: ${mttId})`);

      // Create relation fields
      const relations: Array<{
        name: string;
        label: string;
        targetName: string;
        targetFieldLabel: string;
        targetFieldIcon: string;
      }> = [
        {
          name: 'meetingTranscript',
          label: 'Meeting Transcript',
          targetName: 'meetingTranscript',
          targetFieldLabel: 'Targets',
          targetFieldIcon: 'IconList',
        },
        {
          name: 'person',
          label: 'Person',
          targetName: 'person',
          targetFieldLabel: 'Meeting Transcript Targets',
          targetFieldIcon: 'IconMicrophone',
        },
        {
          name: 'company',
          label: 'Company',
          targetName: 'company',
          targetFieldLabel: 'Meeting Transcript Targets',
          targetFieldIcon: 'IconMicrophone',
        },
        {
          name: 'opportunity',
          label: 'Opportunity',
          targetName: 'opportunity',
          targetFieldLabel: 'Meeting Transcript Targets',
          targetFieldIcon: 'IconMicrophone',
        },
      ];

      for (const rel of relations) {
        try {
          const targetId = await this.metadata.findObjectByName(rel.targetName);
          if (!targetId) {
            this.logger.warn(`  Target object "${rel.targetName}" not found, skipping relation`);
            continue;
          }
          await this.metadata.createRelationField({
            objectMetadataId: mttId,
            name: rel.name,
            label: rel.label,
            targetObjectMetadataId: targetId,
            targetFieldLabel: rel.targetFieldLabel,
            targetFieldIcon: rel.targetFieldIcon,
          });
          this.logger.debug(`  Created relation: ${rel.name} → ${rel.targetName}`);
        } catch (err) {
          this.logger.warn(`  Failed to create relation ${rel.name}: ${err instanceof Error ? err.message : err}`);
        }
      }

      this.logger.log('meetingTranscriptTarget relations created');
    }
  }

  private async ensureWebSessionObject(): Promise<void> {
    let wsId = await this.metadata.findObjectByName('webSession');

    if (wsId) {
      this.logger.log('webSession object already exists');
      return;
    }

    this.logger.log('Creating webSession custom object...');
    wsId = await this.metadata.createObject({
      nameSingular: 'webSession',
      namePlural: 'webSessions',
      labelSingular: 'Web Session',
      labelPlural: 'Web Sessions',
      description: 'Website tracking sessions with UTM attribution and pageview data',
      icon: 'IconWorld',
    });
    this.logger.log(`Created webSession object (id: ${wsId})`);

    // Add fields
    const fields: Array<{
      name: string;
      label: string;
      type: string;
      description?: string;
    }> = [
      { name: 'sessionDate', label: 'Session Date', type: 'DATE_TIME', description: 'When the session started' },
      { name: 'referrer', label: 'Referrer', type: 'TEXT', description: 'Raw referrer URL' },
      { name: 'referrerType', label: 'Referrer Type', type: 'TEXT', description: 'Classification: organic, paid, social, email, direct, referral' },
      { name: 'utmSource', label: 'UTM Source', type: 'TEXT', description: 'Normalized utm_source' },
      { name: 'utmMedium', label: 'UTM Medium', type: 'TEXT', description: 'Normalized utm_medium' },
      { name: 'utmCampaign', label: 'UTM Campaign', type: 'TEXT', description: 'Normalized utm_campaign' },
      { name: 'clickId', label: 'Click ID', type: 'TEXT', description: 'Ad platform click ID (gclid, fbclid, etc.)' },
      { name: 'clickIdType', label: 'Click ID Type', type: 'TEXT', description: 'Click ID platform: google, facebook, linkedin' },
      { name: 'landingPage', label: 'Landing Page', type: 'TEXT', description: 'First page URL of the session' },
      { name: 'pageviewCount', label: 'Pageview Count', type: 'NUMBER', description: 'Number of pages viewed in session' },
      { name: 'sidecarSessionId', label: 'Session ID', type: 'TEXT', description: 'Internal session ID for deduplication' },
    ];

    for (const field of fields) {
      try {
        await this.metadata.createField({
          objectMetadataId: wsId,
          ...field,
        });
        this.logger.debug(`  Created field: ${field.name}`);
      } catch (err) {
        this.logger.warn(`  Failed to create field ${field.name}: ${err instanceof Error ? err.message : err}`);
      }
    }

    // Create relation to person
    try {
      const personId = await this.metadata.findObjectByName('person');
      if (personId) {
        await this.metadata.createRelationField({
          objectMetadataId: wsId,
          name: 'person',
          label: 'Person',
          targetObjectMetadataId: personId,
          targetFieldLabel: 'Web Sessions',
          targetFieldIcon: 'IconWorld',
        });
        this.logger.debug('  Created relation: webSession → person');
      } else {
        this.logger.warn('  Person object not found, skipping relation');
      }
    } catch (err) {
      this.logger.warn(`  Failed to create person relation: ${err instanceof Error ? err.message : err}`);
    }

    this.logger.log('webSession object + fields created');
  }

  // Add email engagement metric fields to the built-in Person object
  private async ensurePersonEmailEngagementFields(): Promise<void> {
    const personId = await this.metadata.findObjectByName('person');
    if (!personId) {
      this.logger.warn('Person object not found, skipping email engagement fields');
      return;
    }

    const fields: Array<{
      name: string;
      label: string;
      type: string;
      description: string;
    }> = [
      { name: 'emailsSent', label: 'Emails Sent', type: 'NUMBER', description: 'Total emails sent via Customer.io' },
      { name: 'emailsOpened', label: 'Emails Opened', type: 'NUMBER', description: 'Total emails opened' },
      { name: 'emailsClicked', label: 'Emails Clicked', type: 'NUMBER', description: 'Total email links clicked' },
      { name: 'emailsBounced', label: 'Emails Bounced', type: 'NUMBER', description: 'Total emails bounced' },
      { name: 'emailsUnsubscribed', label: 'Emails Unsubscribed', type: 'NUMBER', description: 'Total email unsubscribes' },
      { name: 'emailOpenRate', label: 'Email Open Rate', type: 'NUMBER', description: 'Open rate (0-1 decimal)' },
      { name: 'emailClickRate', label: 'Email Click Rate', type: 'NUMBER', description: 'Click rate (0-1 decimal)' },
      { name: 'lastEmailOpenedAt', label: 'Last Email Opened', type: 'DATE_TIME', description: 'When the last email was opened' },
      { name: 'lastEmailClickedAt', label: 'Last Email Clicked', type: 'DATE_TIME', description: 'When the last email link was clicked' },
      { name: 'emailEngagementScore', label: 'Email Engagement Score', type: 'NUMBER', description: 'Computed engagement score (0-100)' },
    ];

    let created = 0;
    let skipped = 0;

    for (const field of fields) {
      try {
        const exists = await this.metadata.fieldExists(personId, field.name);
        if (exists) {
          skipped++;
          continue;
        }

        await this.metadata.createField({
          objectMetadataId: personId,
          ...field,
        });
        created++;
        this.logger.debug(`  Created Person field: ${field.name}`);
      } catch (err) {
        this.logger.warn(`  Failed to create Person field ${field.name}: ${err instanceof Error ? err.message : err}`);
      }
    }

    this.logger.log(`Person email engagement fields: ${created} created, ${skipped} already existed`);
  }
}
