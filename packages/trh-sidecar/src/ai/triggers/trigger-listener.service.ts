import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

import { WorkflowService } from '../workflow/workflow.service';
import { TwentyApiService } from '../../twenty-api/twenty-api.service';

// Trigger definition types
type OnCreateTrigger = { type: 'on_create' };
type OnUpdateTrigger = { type: 'on_update'; watch_fields: string[] };
type OnStageChangeTrigger = {
  type: 'on_stage_change';
  from_stages?: string[];
  to_stages?: string[];
};

type RecordChangeTrigger = OnCreateTrigger | OnUpdateTrigger | OnStageChangeTrigger;

// Track last-seen state per entity to detect changes
type RecordSnapshot = {
  id: string;
  updatedAt: string;
  fields: Record<string, unknown>;
};

@Injectable()
export class TriggerListenerService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TriggerListenerService.name);
  private pollInterval: NodeJS.Timeout | null = null;
  private readonly pollIntervalMs = 30_000; // 30 seconds
  private lastPollTime: string;

  // In-memory snapshots for change detection
  private readonly snapshots = new Map<string, RecordSnapshot>();

  constructor(
    private readonly config: ConfigService,
    private readonly workflowService: WorkflowService,
    private readonly twentyApi: TwentyApiService,
  ) {
    // Start polling from 5 minutes ago to catch any missed events
    this.lastPollTime = new Date(Date.now() - 5 * 60_000).toISOString();
  }

  async onModuleInit() {
    const apiKey = this.config.get<string>('env.anthropicApiKey');

    if (!apiKey) {
      this.logger.warn('ANTHROPIC_API_KEY not set — trigger listener disabled');

      return;
    }

    // Start polling loop
    this.pollInterval = setInterval(() => this.poll(), this.pollIntervalMs);
    this.logger.log(`Trigger listener started (polling every ${this.pollIntervalMs / 1000}s)`);
  }

  private async poll(): Promise<void> {
    try {
      // Get all workflows with record-change triggers
      const createWorkflows = await this.workflowService.findByTriggerType('on_create');
      const updateWorkflows = await this.workflowService.findByTriggerType('on_update');
      const stageWorkflows = await this.workflowService.findByTriggerType('on_stage_change');

      // Collect all entity types we need to watch
      const entityTypes = new Set<string>();

      [...createWorkflows, ...updateWorkflows, ...stageWorkflows].forEach((wf) =>
        entityTypes.add(wf.entityType),
      );

      const since = this.lastPollTime;

      this.lastPollTime = new Date().toISOString();

      for (const entityType of entityTypes) {
        await this.pollEntityType(
          entityType,
          since,
          createWorkflows.filter((wf) => wf.entityType === entityType),
          updateWorkflows.filter((wf) => wf.entityType === entityType),
          stageWorkflows.filter((wf) => wf.entityType === entityType),
        );
      }
    } catch (error) {
      this.logger.error(`Trigger poll failed: ${(error as Error).message}`);
    }
  }

  private async pollEntityType(
    entityType: string,
    since: string,
    createWorkflows: Awaited<ReturnType<typeof this.workflowService.findByTriggerType>>,
    updateWorkflows: Awaited<ReturnType<typeof this.workflowService.findByTriggerType>>,
    stageWorkflows: Awaited<ReturnType<typeof this.workflowService.findByTriggerType>>,
  ): Promise<void> {
    try {
      const entityPlural = this.getEntityPlural(entityType);
      const filter = `updatedAt[gte]:${since}`;

      const res = await this.twentyApi.restGet<{
        data: Record<string, Record<string, unknown>[]>;
      }>(`/${entityPlural}?filter=${encodeURIComponent(filter)}&limit=100`);

      const records = res.data?.[entityPlural] || [];

      for (const record of records) {
        const recordId = record.id as string;
        const snapshotKey = `${entityType}:${recordId}`;
        const previous = this.snapshots.get(snapshotKey);

        // Detect on_create: no previous snapshot exists
        if (!previous && createWorkflows.length > 0) {
          // Check if record was created within this poll window
          const createdAt = record.createdAt as string;

          if (createdAt && createdAt >= since) {
            for (const wf of createWorkflows) {
              this.logger.log(`on_create trigger: ${wf.name} for ${entityType}/${recordId}`);
              await this.workflowService.enqueueRun(wf.id, recordId, 'on_create');
            }
          }
        }

        // Detect on_update: compare watched fields
        if (previous && updateWorkflows.length > 0) {
          for (const wf of updateWorkflows) {
            const triggers = (wf.triggers as RecordChangeTrigger[]).filter(
              (t) => t.type === 'on_update',
            ) as OnUpdateTrigger[];

            for (const trigger of triggers) {
              const changed = trigger.watch_fields.some(
                (field) => record[field] !== previous.fields[field],
              );

              if (changed) {
                this.logger.log(`on_update trigger: ${wf.name} for ${entityType}/${recordId}`);
                await this.workflowService.enqueueRun(wf.id, recordId, 'on_update');

                break; // Only fire once per workflow per record
              }
            }
          }
        }

        // Detect on_stage_change: compare stage field
        if (previous && stageWorkflows.length > 0) {
          const oldStage = previous.fields.stage as string;
          const newStage = record.stage as string;

          if (oldStage !== newStage) {
            for (const wf of stageWorkflows) {
              const triggers = (wf.triggers as RecordChangeTrigger[]).filter(
                (t) => t.type === 'on_stage_change',
              ) as OnStageChangeTrigger[];

              for (const trigger of triggers) {
                const fromMatch =
                  !trigger.from_stages?.length || trigger.from_stages.includes(oldStage);
                const toMatch =
                  !trigger.to_stages?.length || trigger.to_stages.includes(newStage);

                if (fromMatch && toMatch) {
                  this.logger.log(
                    `on_stage_change trigger: ${wf.name} for ${entityType}/${recordId} ` +
                      `(${oldStage} → ${newStage})`,
                  );
                  await this.workflowService.enqueueRun(wf.id, recordId, 'on_stage_change');

                  break;
                }
              }
            }
          }
        }

        // Update snapshot
        this.snapshots.set(snapshotKey, {
          id: recordId,
          updatedAt: record.updatedAt as string,
          fields: { ...record },
        });
      }
    } catch (error) {
      this.logger.warn(`Failed to poll ${entityType}: ${(error as Error).message}`);
    }
  }

  private getEntityPlural(entity: string): string {
    const map: Record<string, string> = {
      person: 'people',
      company: 'companies',
      opportunity: 'opportunities',
      ticket: 'tickets',
    };

    return map[entity] || `${entity}s`;
  }

  onModuleDestroy() {
    if (this.pollInterval) {
      clearInterval(this.pollInterval);
      this.logger.log('Trigger listener stopped');
    }
  }
}
