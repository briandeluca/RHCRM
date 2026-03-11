import { Injectable, Logger } from '@nestjs/common';
import { CustomerioService, CustomerioPersonData } from './customerio.service';
import { AuditLogService } from '../audit-log/audit-log.service';

const SOURCE = 'customerio';

// Known lifecycle stages that get discrete "became_X" events
const KNOWN_STAGES = ['lead', 'mql', 'sql', 'opportunity', 'customer', 'churned'];

@Injectable()
export class CustomerioLifecycleService {
  private readonly logger = new Logger(CustomerioLifecycleService.name);

  constructor(
    private readonly customerioService: CustomerioService,
    private readonly auditLog: AuditLogService,
  ) {}

  // Fire lifecycle change events in Customer.io
  // Called when the daily sync detects a person's lifecycle stage has changed
  async onLifecycleChange(
    personId: string,
    email: string,
    oldStage: string,
    newStage: string,
    personData: CustomerioPersonData,
  ): Promise<void> {
    if (!this.customerioService.isActive) return;

    try {
      // Update the person profile with the new lifecycle stage
      await this.customerioService.identifyPerson({
        ...personData,
        lifecycleStage: newStage,
      });

      // Fire generic lifecycle_stage_changed event
      await this.customerioService.trackEvent(personId, 'lifecycle_stage_changed', {
        old_stage: oldStage,
        new_stage: newStage,
        changed_at: new Date().toISOString(),
      });

      // Fire discrete "became_X" event for known stages
      const normalizedStage = newStage.toLowerCase();
      if (KNOWN_STAGES.includes(normalizedStage)) {
        await this.customerioService.trackEvent(personId, `became_${normalizedStage}`, {
          previous_stage: oldStage,
          changed_at: new Date().toISOString(),
        });
      }

      await this.auditLog.log('person', personId, 'customerio-lifecycle-change', SOURCE, {
        email,
        oldStage,
        newStage,
      });

      this.logger.log(`Lifecycle change for ${email}: ${oldStage} → ${newStage}`);
    } catch (err) {
      this.logger.warn(
        `Failed to fire lifecycle events for ${personId}: ${err instanceof Error ? err.message : err}`,
      );
    }
  }
}
