import { Injectable, Logger, Optional } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { DataSource } from 'typeorm';
import { TwentyApiService } from '../twenty-api/twenty-api.service';
import { WebSessionSyncService } from './web-session-sync.service';

@Injectable()
export class IdentityResolutionService {
  private readonly logger = new Logger(IdentityResolutionService.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly twentyApi: TwentyApiService,
    private readonly webSessionSync: WebSessionSyncService,
    @InjectQueue('trh-customerio-tracking-sync') @Optional()
    private readonly cioTrackingQueue?: Queue,
  ) {}

  /**
   * Resolve an anonymous visitor to a known person by email.
   * Called from: /identify endpoint (form submit beacon) and integration webhooks.
   *
   * Does NOT create persons — that's the integration's job (Webflow, RB2B, etc.).
   * Only links existing visitors to existing persons.
   */
  async resolveIdentity(
    visitorId: string,
    email: string,
  ): Promise<{ personId: string | null; isNew: boolean }> {
    if (!visitorId || !email) {
      return { personId: null, isNew: false };
    }

    try {
      const person = await this.twentyApi.findPersonByEmail(email);
      if (!person) {
        this.logger.debug(`No person found for email ${email} — skipping identity resolution`);
        return { personId: null, isNew: false };
      }

      await this.linkVisitorToPerson(visitorId, person.id);

      // Sync newly-identified sessions to Twenty CRM
      this.webSessionSync.syncSessionsForVisitor(visitorId).catch((err) => {
        this.logger.warn(`Post-identity webSession sync failed for ${visitorId}: ${err}`);
      });

      // Sync tracking sessions to Customer.io as events
      this.cioTrackingQueue?.add('sync-visitor', { visitorId }).catch((err) => {
        this.logger.warn(`Post-identity Customer.io tracking sync failed for ${visitorId}: ${err}`);
      });

      return { personId: person.id, isNew: false };
    } catch (err) {
      this.logger.warn(`Identity resolution failed for vid=${visitorId} email=${email}: ${err}`);
      return { personId: null, isNew: false };
    }
  }

  /**
   * Directly link a visitor to a person (called by integrations that already know the personId).
   * Idempotent — only sets person_id if not already set on visitor.
   * Backfills all sessions for this visitor.
   */
  async linkVisitorToPerson(visitorId: string, personId: string): Promise<void> {
    if (!visitorId || !personId) return;

    const qr = this.dataSource.createQueryRunner();
    try {
      await qr.connect();

      // Set person_id on visitor (idempotent — only if currently null)
      const visitorResult = await qr.query(
        `UPDATE "trh_tracking_visitors"
         SET person_id = $1, identified_at = now(), updated_at = now()
         WHERE visitor_id = $2 AND person_id IS NULL`,
        [personId, visitorId],
      );

      // Backfill all sessions for this visitor
      await qr.query(
        `UPDATE "trh_tracking_sessions"
         SET person_id = $1
         WHERE visitor_id = $2 AND person_id IS NULL`,
        [personId, visitorId],
      );

      const rowsUpdated = visitorResult?.[1] || 0;
      if (rowsUpdated > 0) {
        this.logger.log(`Linked visitor ${visitorId} to person ${personId}`);
      } else {
        this.logger.debug(`Visitor ${visitorId} already linked (or not found)`);
      }
    } finally {
      await qr.release();
    }
  }
}
