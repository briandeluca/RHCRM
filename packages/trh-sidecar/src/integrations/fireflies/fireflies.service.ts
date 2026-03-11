import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TwentyApiService } from '../../twenty-api/twenty-api.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { IntegrationConfigService } from '../../admin/integration-config.service';

const SOURCE = 'fireflies';

// Time window for matching a Fireflies transcript to an existing meeting note (ms)
const MATCH_WINDOW_MS = 30 * 60 * 1000; // +/- 30 minutes

interface TwentyRecord {
  id: string;
  [key: string]: unknown;
}

interface FirefliesTranscript {
  id: string;
  title: string;
  date: string; // ISO timestamp
  duration: number; // seconds
  organizer_email: string;
  participants: string[];
  transcript_url: string;
  audio_url?: string;
  video_url?: string;
  summary?: {
    overview?: string;
    action_items?: string[];
    keywords?: string[];
    shorthand_bullet?: string[];
  };
  sentences?: Array<{
    speaker_name: string;
    text: string;
    start_time: number;
    end_time: number;
  }>;
}

export interface FirefliesWebhookPayload {
  meetingId: string;
  eventType: string;
  // Some webhook payloads include basic metadata
  title?: string;
  organizerEmail?: string;
}

@Injectable()
export class FirefliesService implements OnModuleInit {
  private readonly logger = new Logger(FirefliesService.name);
  private apiKey = '';
  private titleFilter = '';

  constructor(
    private config: ConfigService,
    private twentyApi: TwentyApiService,
    private auditLog: AuditLogService,
    private integrationConfig: IntegrationConfigService,
  ) {}

  async onModuleInit(): Promise<void> {
    const { config: resolved, source } = await this.integrationConfig.resolveConfig('fireflies');
    const key = resolved?.apiKey;
    if (key) {
      this.apiKey = key;
      this.titleFilter = resolved?.titleFilter || '';
      this.logger.log(`Fireflies integration active (config from ${source})${this.titleFilter ? `, title filter: "${this.titleFilter}"` : ''}`);
    } else {
      this.logger.warn('Fireflies API key not configured — integration inactive');
    }
  }

  // ── Fireflies GraphQL API ──────────────────────────────────────────

  private async fetchTranscript(transcriptId: string): Promise<FirefliesTranscript | null> {
    if (!this.apiKey) {
      this.logger.warn('FIREFLIES_API_KEY not set, skipping transcript fetch');
      return null;
    }

    const query = `
      query Transcript($id: String!) {
        transcript(id: $id) {
          id
          title
          date
          duration
          organizer_email
          participants
          transcript_url
          audio_url
          video_url
          sentences {
            speaker_name
            text
            start_time
            end_time
          }
        }
      }
    `;

    try {
      const res = await fetch('https://api.fireflies.ai/graphql', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({
          query,
          variables: { id: transcriptId },
        }),
      });

      if (!res.ok) {
        const body = await res.text();
        throw new Error(`Fireflies API ${res.status}: ${body.slice(0, 300)}`);
      }

      const json = await res.json() as { data?: { transcript?: FirefliesTranscript }; errors?: unknown[] };

      if (json.errors) {
        throw new Error(`Fireflies GraphQL errors: ${JSON.stringify(json.errors).slice(0, 300)}`);
      }

      return json.data?.transcript || null;
    } catch (err) {
      this.logger.error(`Failed to fetch Fireflies transcript ${transcriptId}: ${err}`);
      return null;
    }
  }

  // ── List Recent Transcripts ──────────────────────────────────────

  private async listRecentTranscripts(): Promise<Array<{ id: string; title: string; date: string }>> {
    if (!this.apiKey) return [];

    const query = `
      query RecentTranscripts {
        transcripts(limit: 50) {
          id
          title
          date
          organizer_email
        }
      }
    `;

    try {
      const res = await fetch('https://api.fireflies.ai/graphql', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${this.apiKey}`,
        },
        body: JSON.stringify({ query }),
      });

      if (!res.ok) {
        const body = await res.text();
        throw new Error(`Fireflies API ${res.status}: ${body.slice(0, 300)}`);
      }

      const json = await res.json() as {
        data?: { transcripts?: Array<{ id: string; title: string; date: string }> };
        errors?: unknown[];
      };

      if (json.errors) {
        throw new Error(`Fireflies GraphQL errors: ${JSON.stringify(json.errors).slice(0, 300)}`);
      }

      return json.data?.transcripts || [];
    } catch (err) {
      this.logger.error(`Failed to list Fireflies transcripts: ${err}`);
      return [];
    }
  }

  // ── Manual / Scheduled Sync ─────────────────────────────────────

  async syncRecentTranscripts(): Promise<{ processed: number; skipped: number; errors: number }> {
    // Reload config to pick up any changes made via admin panel since startup
    const { config: resolved } = await this.integrationConfig.resolveConfig('fireflies');
    if (resolved?.apiKey) {
      this.apiKey = resolved.apiKey;
      this.titleFilter = resolved.titleFilter || '';
    }

    if (!this.apiKey) {
      throw new Error('Fireflies API key not configured');
    }

    const stats = { processed: 0, skipped: 0, errors: 0 };

    // 1. List recent transcripts from Fireflies API
    const allTranscripts = await this.listRecentTranscripts();
    if (allTranscripts.length === 0) {
      this.logger.log('No recent transcripts found in Fireflies');
      return stats;
    }

    // 1b. Apply title filter if configured (comma-separated, any match)
    const filterKeywords = this.titleFilter
      ? this.titleFilter.split(',').map(k => k.trim().toLowerCase()).filter(Boolean)
      : [];
    const transcripts = filterKeywords.length > 0
      ? allTranscripts.filter(t => {
          const title = t.title?.toLowerCase() || '';
          return filterKeywords.some(kw => title.includes(kw));
        })
      : allTranscripts;

    if (filterKeywords.length > 0) {
      this.logger.log(`Title filter [${filterKeywords.join(', ')}]: ${transcripts.length}/${allTranscripts.length} transcripts matched`);
    }

    if (transcripts.length === 0) {
      this.logger.log('No transcripts matched the title filter');
      return stats;
    }

    // 2. Build set of already-processed transcript IDs from audit log
    const recentAudit = await this.auditLog.findBySource(SOURCE, 500);
    const processedIds = new Set<string>();
    for (const entry of recentAudit) {
      const changes = entry.changes as Record<string, unknown> | undefined;
      if (changes?.firefliesTranscriptId) {
        processedIds.add(String(changes.firefliesTranscriptId));
      }
    }

    this.logger.log(
      `Fireflies sync: ${transcripts.length} transcripts found, ${processedIds.size} already processed`,
    );

    // 3. Process new transcripts
    for (const t of transcripts) {
      if (processedIds.has(t.id)) {
        stats.skipped++;
        continue;
      }

      // Also check if a meetingTranscript record already exists for this Fireflies ID
      const existing = await this.twentyApi.findMeetingTranscriptByFirefliesId(t.id);
      if (existing) {
        stats.skipped++;
        continue;
      }

      try {
        await this.processTranscript({ meetingId: t.id, eventType: 'Transcription completed' });
        stats.processed++;
      } catch (err) {
        this.logger.error(`Failed to sync transcript ${t.id}: ${err}`);
        stats.errors++;
      }
    }

    return stats;
  }

  // ── Meeting Note Matching ──────────────────────────────────────────

  /**
   * Try to match a Fireflies transcript to an existing meeting note in Twenty.
   * Matching criteria: attendee emails overlap AND meeting time within +/- 30 min window.
   *
   * Strategy: look up each participant as a person in Twenty, then search for
   * notes associated with those persons that have a meeting time close to the transcript date.
   */
  private async findMatchingNote(
    transcript: FirefliesTranscript,
  ): Promise<TwentyRecord | null> {
    const transcriptDate = new Date(transcript.date).getTime();
    const windowStart = new Date(transcriptDate - MATCH_WINDOW_MS).toISOString();
    const windowEnd = new Date(transcriptDate + MATCH_WINDOW_MS).toISOString();

    // Search for notes created within the time window that contain meeting-related content
    // We use the createdAt range filter to narrow candidates, then check body for attendee overlap
    try {
      const filter = `createdAt[gte]:${windowStart},createdAt[lte]:${windowEnd}`;
      const candidates = await this.twentyApi.findNotes(filter, 50);

      if (candidates.length === 0) return null;

      // Score each candidate by participant email overlap
      const participantEmails = new Set(
        transcript.participants.map((p) => p.toLowerCase().trim()),
      );

      for (const note of candidates) {
        // Twenty notes use bodyV2 composite: { blocknote, markdown }
        const bodyV2 = note.bodyV2 as { markdown?: string; blocknote?: string } | undefined;
        const body = bodyV2?.markdown || '';
        // Check if any participant email appears in the note body
        // (Calendly meeting notes include attendee emails in the formatted body)
        let matchCount = 0;
        for (const email of participantEmails) {
          if (body.toLowerCase().includes(email)) matchCount++;
        }
        // Match if at least one external participant email found in the note
        if (matchCount > 0) {
          this.logger.log(
            `Matched transcript ${transcript.id} to note ${note.id} (${matchCount} email overlaps)`,
          );
          return note;
        }
      }
    } catch (err) {
      this.logger.warn(`Note matching failed for transcript ${transcript.id}: ${err}`);
    }

    return null;
  }

  // ── Note Body Formatting ───────────────────────────────────────────

  private formatTranscriptBody(transcript: FirefliesTranscript): string {
    const parts: string[] = [];

    if (transcript.transcript_url) {
      parts.push(`[View Full Transcript](${transcript.transcript_url})`);
    }
    if (transcript.audio_url) {
      parts.push(`[Audio Recording](${transcript.audio_url})`);
    }
    if (transcript.video_url) {
      parts.push(`[Video Recording](${transcript.video_url})`);
    }

    return parts.join('\n\n');
  }

  // ── Main Processing ────────────────────────────────────────────────

  async processTranscript(webhookPayload: FirefliesWebhookPayload): Promise<void> {
    const { meetingId } = webhookPayload;
    this.logger.log(`Processing Fireflies transcript: ${meetingId}`);

    // 1. Fetch full transcript from Fireflies API
    const transcript = await this.fetchTranscript(meetingId);
    if (!transcript) {
      this.logger.warn(`Could not fetch transcript ${meetingId}, skipping`);
      return;
    }

    // 2. Normalize + deduplicate participant emails — Fireflies may return comma-separated strings
    const emailSet = new Set<string>();
    for (const entry of transcript.participants) {
      for (const email of entry.split(',')) {
        const trimmed = email.trim().toLowerCase();
        if (trimmed && trimmed.includes('@')) {
          emailSet.add(trimmed);
        }
      }
    }
    const participantEmails = [...emailSet];

    // 3. Match participants to persons in Twenty
    const matchedPersons: TwentyRecord[] = [];
    for (const email of participantEmails) {
      const person = await this.twentyApi.findPersonByEmail(email);
      if (person) {
        matchedPersons.push(person);
      }
    }

    this.logger.log(
      `Transcript ${meetingId}: ${matchedPersons.length}/${participantEmails.length} participants matched`,
    );

    // 3. Try to match to an existing meeting note (e.g., from Calendly booking)
    const existingNote = await this.findMatchingNote(transcript);
    if (existingNote) {
      // Update existing note: append transcript data to body
      const existingBodyV2 = existingNote.bodyV2 as { markdown?: string } | undefined;
      const currentBody = existingBodyV2?.markdown || '';
      const separator = '\n\n---\n\n';
      const transcriptBody = this.formatTranscriptBody(transcript);
      const updatedBody = currentBody + separator + transcriptBody;

      await this.twentyApi.updateNote(existingNote.id, {
        bodyV2: { markdown: updatedBody },
      });

      await this.auditLog.log('note', existingNote.id, 'fireflies-enrich', SOURCE, {
        firefliesTranscriptId: transcript.id,
        transcriptUrl: transcript.transcript_url,
        matchedPersonCount: matchedPersons.length,
      });

      this.logger.log(`Enriched existing note ${existingNote.id} with transcript ${transcript.id}`);
    } else {
      // No existing note found — create a Meeting Transcript record
      const newMT = await this.twentyApi.createMeetingTranscript({
        name: transcript.title || `Meeting — ${new Date(transcript.date).toLocaleDateString()}`,
        meetingDate: new Date(Number(transcript.date) || transcript.date).toISOString(),
        organizer: transcript.organizer_email || '',
        attendees: participantEmails.join(', '),
        duration: transcript.duration || 0,
        transcriptUrl: transcript.transcript_url || '',
        audioUrl: transcript.audio_url || '',
        videoUrl: transcript.video_url || '',
        firefliesTranscriptId: transcript.id,
      });

      // Associate transcript with matched persons via meetingTranscriptTargets
      for (const person of matchedPersons) {
        try {
          await this.twentyApi.createMeetingTranscriptTarget({
            meetingTranscriptId: newMT.id,
            personId: person.id,
          });
        } catch (err) {
          this.logger.warn(`Failed to link transcript ${newMT.id} to person ${person.id}: ${err}`);
        }
      }

      // Also link to companies and opportunities for matched persons
      const linkedCompanyIds = new Set<string>();
      for (const person of matchedPersons) {
        const companyId = person.companyId as string | undefined;
        if (companyId && !linkedCompanyIds.has(companyId)) {
          linkedCompanyIds.add(companyId);
          try {
            await this.twentyApi.createMeetingTranscriptTarget({
              meetingTranscriptId: newMT.id,
              companyId,
            });

            // Link to active opportunities for the company
            const opportunities = await this.twentyApi.findOpportunitiesByCompany(companyId);
            for (const opp of opportunities) {
              const stage = (opp.stage as string) || '';
              if (!stage.toLowerCase().includes('closed')) {
                await this.twentyApi.createMeetingTranscriptTarget({
                  meetingTranscriptId: newMT.id,
                  opportunityId: opp.id,
                });
              }
            }
          } catch (err) {
            this.logger.warn(`Failed to link transcript ${newMT.id} to company ${companyId}: ${err}`);
          }
        }
      }

      // Create MEETING attribution for each matched person
      const meetingDate = new Date(Number(transcript.date) || transcript.date).toISOString();
      for (const person of matchedPersons) {
        try {
          await this.twentyApi.createContactAttribution({
            personId: person.id,
            touchpointType: 'MEETING',
            source: 'fireflies',
            medium: 'meeting',
            campaign: transcript.title || 'Meeting',
            capturedAt: meetingDate,
          });
        } catch (err) {
          this.logger.warn(`Failed to create MEETING attribution for person ${person.id}: ${err}`);
        }
      }

      await this.auditLog.log('meetingTranscript', newMT.id, 'fireflies-create', SOURCE, {
        firefliesTranscriptId: transcript.id,
        transcriptUrl: transcript.transcript_url,
        matchedPersonCount: matchedPersons.length,
        linkedCompanyCount: linkedCompanyIds.size,
      });

      this.logger.log(
        `Created meetingTranscript ${newMT.id} from transcript ${transcript.id} ` +
        `(${matchedPersons.length} persons, ${linkedCompanyIds.size} companies)`,
      );
    }
  }
}
