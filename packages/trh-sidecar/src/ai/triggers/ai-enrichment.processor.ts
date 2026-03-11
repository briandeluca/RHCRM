import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';

import { WorkflowService } from '../workflow/workflow.service';
import { EnrichmentEngineService } from '../engine/enrichment-engine.service';
import { ScheduledTriggerService } from './scheduled-trigger.service';

type RunWorkflowPayload = {
  workflowId: string;
  entityId: string;
  triggerType: string;
};

type ScheduledTriggerPayload = {
  workflowId: string;
  entityType: string;
  filter?: { field: string; operator: string; value: unknown };
};

@Processor('trh-ai-enrichment', { concurrency: 3 })
export class AiEnrichmentProcessor extends WorkerHost {
  private readonly logger = new Logger(AiEnrichmentProcessor.name);

  constructor(
    private readonly workflowService: WorkflowService,
    private readonly enrichmentEngine: EnrichmentEngineService,
    private readonly scheduledTrigger: ScheduledTriggerService,
  ) {
    super();
  }

  async process(job: Job<RunWorkflowPayload | ScheduledTriggerPayload>): Promise<unknown> {
    switch (job.name) {
      case 'run-workflow':
        return this.handleRunWorkflow(job as Job<RunWorkflowPayload>);

      case 'scheduled-trigger':
        return this.handleScheduledTrigger(job as Job<ScheduledTriggerPayload>);

      default:
        this.logger.warn(`Unknown job name: ${job.name}`);

        return null;
    }
  }

  private async handleRunWorkflow(job: Job<RunWorkflowPayload>): Promise<unknown> {
    const { workflowId, entityId, triggerType } = job.data;

    this.logger.debug(
      `Processing workflow run: ${workflowId} for entity ${entityId} (trigger: ${triggerType})`,
    );

    const workflow = await this.workflowService.findById(workflowId);

    if (!workflow || !workflow.isActive) {
      this.logger.warn(`Workflow ${workflowId} not found or inactive — skipping`);

      return null;
    }

    const run = await this.enrichmentEngine.run(workflow, entityId, triggerType);

    return { runId: (run as { id: string }).id };
  }

  private async handleScheduledTrigger(job: Job<ScheduledTriggerPayload>): Promise<unknown> {
    const { workflowId, entityType, filter } = job.data;

    this.logger.debug(
      `Processing scheduled trigger for workflow ${workflowId} (entity: ${entityType})`,
    );

    const enqueued = await this.scheduledTrigger.executeScheduledTrigger(
      workflowId,
      entityType,
      filter,
    );

    return { enqueued };
  }
}
