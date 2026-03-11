import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between, MoreThanOrEqual } from 'typeorm';

import { AiUsageLogEntity } from './usage-log.entity';

export type LogUsageParams = {
  workflowId?: string;
  workflowName?: string;
  entityType?: string;
  entityId?: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  durationMs: number;
  success: boolean;
  errorMessage?: string;
};

export type UsageSummary = {
  totalCalls: number;
  successfulCalls: number;
  failedCalls: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalCostUsd: number;
  avgDurationMs: number;
  byWorkflow: {
    workflowId: string;
    workflowName: string;
    calls: number;
    inputTokens: number;
    outputTokens: number;
    costUsd: number;
  }[];
  byModel: {
    model: string;
    calls: number;
    inputTokens: number;
    outputTokens: number;
    costUsd: number;
  }[];
};

@Injectable()
export class UsageLogService {
  private readonly logger = new Logger(UsageLogService.name);

  constructor(
    @InjectRepository(AiUsageLogEntity)
    private readonly repo: Repository<AiUsageLogEntity>,
  ) {}

  async log(params: LogUsageParams): Promise<AiUsageLogEntity | null> {
    try {
      const entry = this.repo.create({
        workflowId: params.workflowId,
        workflowName: params.workflowName,
        entityType: params.entityType,
        entityId: params.entityId,
        model: params.model,
        inputTokens: params.inputTokens,
        outputTokens: params.outputTokens,
        costUsd: params.costUsd,
        durationMs: params.durationMs,
        success: params.success,
        errorMessage: params.errorMessage,
      });

      return await this.repo.save(entry);
    } catch (error) {
      // Usage logging should never block the main flow
      this.logger.error(`Failed to log AI usage: ${(error as Error).message}`);

      return null;
    }
  }

  async getSummary(fromDate?: Date, toDate?: Date): Promise<UsageSummary> {
    const where: Record<string, unknown> = {};

    if (fromDate && toDate) {
      where.createdAt = Between(fromDate, toDate);
    } else if (fromDate) {
      where.createdAt = MoreThanOrEqual(fromDate);
    }

    const entries = await this.repo.find({ where: where as any });

    const totalCalls = entries.length;
    const successfulCalls = entries.filter((e) => e.success).length;
    const failedCalls = totalCalls - successfulCalls;
    const totalInputTokens = entries.reduce((sum, e) => sum + (e.inputTokens || 0), 0);
    const totalOutputTokens = entries.reduce((sum, e) => sum + (e.outputTokens || 0), 0);
    const totalCostUsd = entries.reduce((sum, e) => sum + Number(e.costUsd || 0), 0);
    const avgDurationMs =
      totalCalls > 0
        ? Math.round(entries.reduce((sum, e) => sum + (e.durationMs || 0), 0) / totalCalls)
        : 0;

    // Group by workflow
    const workflowMap = new Map<string, {
      workflowId: string;
      workflowName: string;
      calls: number;
      inputTokens: number;
      outputTokens: number;
      costUsd: number;
    }>();

    for (const entry of entries) {
      const key = entry.workflowId || 'unknown';

      if (!workflowMap.has(key)) {
        workflowMap.set(key, {
          workflowId: key,
          workflowName: entry.workflowName || 'Unknown',
          calls: 0,
          inputTokens: 0,
          outputTokens: 0,
          costUsd: 0,
        });
      }

      const wf = workflowMap.get(key)!;

      wf.calls++;
      wf.inputTokens += entry.inputTokens || 0;
      wf.outputTokens += entry.outputTokens || 0;
      wf.costUsd += Number(entry.costUsd || 0);
    }

    // Group by model
    const modelMap = new Map<string, {
      model: string;
      calls: number;
      inputTokens: number;
      outputTokens: number;
      costUsd: number;
    }>();

    for (const entry of entries) {
      const key = entry.model || 'unknown';

      if (!modelMap.has(key)) {
        modelMap.set(key, {
          model: key,
          calls: 0,
          inputTokens: 0,
          outputTokens: 0,
          costUsd: 0,
        });
      }

      const m = modelMap.get(key)!;

      m.calls++;
      m.inputTokens += entry.inputTokens || 0;
      m.outputTokens += entry.outputTokens || 0;
      m.costUsd += Number(entry.costUsd || 0);
    }

    return {
      totalCalls,
      successfulCalls,
      failedCalls,
      totalInputTokens,
      totalOutputTokens,
      totalCostUsd: Math.round(totalCostUsd * 10000) / 10000,
      avgDurationMs,
      byWorkflow: Array.from(workflowMap.values()),
      byModel: Array.from(modelMap.values()),
    };
  }
}
