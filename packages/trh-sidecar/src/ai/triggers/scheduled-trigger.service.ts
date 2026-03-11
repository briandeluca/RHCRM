import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';

import { WorkflowService } from '../workflow/workflow.service';
import { TwentyApiService } from '../../twenty-api/twenty-api.service';

type ScheduledTrigger = {
  type: 'scheduled';
  cron: string;
  filter?: {
    field: string;
    operator: string;
    value: unknown;
  };
};

@Injectable()
export class ScheduledTriggerService implements OnModuleInit {
  private readonly logger = new Logger(ScheduledTriggerService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly workflowService: WorkflowService,
    private readonly twentyApi: TwentyApiService,
    @InjectQueue('trh-ai-enrichment')
    private readonly enrichmentQueue: Queue,
  ) {}

  async onModuleInit() {
    const apiKey = this.config.get<string>('env.anthropicApiKey');

    if (!apiKey) {
      this.logger.warn('ANTHROPIC_API_KEY not set — scheduled triggers disabled');

      return;
    }

    await this.registerScheduledJobs();
  }

  // Register BullMQ repeatable jobs for all workflows with scheduled triggers
  async registerScheduledJobs(): Promise<void> {
    // Clear any stale repeatable jobs first
    const existing = await this.enrichmentQueue.getRepeatableJobs();

    for (const job of existing) {
      if (job.name === 'scheduled-trigger') {
        await this.enrichmentQueue.removeRepeatableByKey(job.key);
      }
    }

    const workflows = await this.workflowService.findByTriggerType('scheduled');

    let registered = 0;

    for (const wf of workflows) {
      const scheduledTriggers = (wf.triggers as Record<string, unknown>[]).filter(
        (t) => t.type === 'scheduled',
      ) as unknown as ScheduledTrigger[];

      for (const trigger of scheduledTriggers) {
        if (!trigger.cron) continue;

        await this.enrichmentQueue.add(
          'scheduled-trigger',
          {
            workflowId: wf.id,
            entityType: wf.entityType,
            filter: trigger.filter || null,
          },
          {
            repeat: { pattern: trigger.cron },
            removeOnComplete: 50,
            removeOnFail: 100,
          },
        );

        registered++;

        this.logger.log(
          `Registered scheduled trigger for "${wf.name}" — cron: ${trigger.cron}`,
        );
      }
    }

    this.logger.log(`Registered ${registered} scheduled triggers`);
  }

  // Called by the BullMQ processor when a scheduled job fires
  async executeScheduledTrigger(
    workflowId: string,
    entityType: string,
    filter?: { field: string; operator: string; value: unknown },
  ): Promise<number> {
    const entityPlural = this.getEntityPlural(entityType);
    let filterStr = '';

    // Build filter for matching records
    if (filter) {
      const opMap: Record<string, string> = {
        not_in: 'not_in',
        in: 'in',
        equals: 'eq',
        not_equals: 'neq',
        gt: 'gt',
        lt: 'lt',
      };

      const op = opMap[filter.operator] || filter.operator;

      if (Array.isArray(filter.value)) {
        filterStr = `${filter.field}[${op}]:${(filter.value as string[]).join(',')}`;
      } else {
        filterStr = `${filter.field}[${op}]:${filter.value}`;
      }
    }

    try {
      const url = filterStr
        ? `/${entityPlural}?filter=${encodeURIComponent(filterStr)}&limit=200`
        : `/${entityPlural}?limit=200`;

      const res = await this.twentyApi.restGet<{
        data: Record<string, { id: string }[]>;
      }>(url);

      const records = res.data?.[entityPlural] || [];

      // Enqueue enrichment runs with rate limiting (max 10 concurrent)
      let enqueued = 0;

      for (const record of records) {
        await this.workflowService.enqueueRun(workflowId, record.id, 'scheduled');
        enqueued++;

        // Throttle: add small delay every 10 records to prevent overwhelming the LLM
        if (enqueued % 10 === 0) {
          await new Promise((r) => setTimeout(r, 1000));
        }
      }

      this.logger.log(
        `Scheduled trigger for workflow ${workflowId}: enqueued ${enqueued}/${records.length} records`,
      );

      return enqueued;
    } catch (error) {
      this.logger.error(
        `Scheduled trigger failed for workflow ${workflowId}: ${(error as Error).message}`,
      );
      throw error;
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
}
