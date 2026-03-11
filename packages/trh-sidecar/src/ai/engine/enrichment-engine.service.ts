import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { AiWorkflowEntity } from '../workflow/workflow.entity';
import { AiWorkflowRunEntity } from '../workflow/workflow-run.entity';
import { AiClientService } from '../ai-client.service';
import { UsageLogService } from '../usage-log/usage-log.service';
import { ContextAssemblerService, ContextConfig } from './context-assembler.service';
import { SkillAssemblerService } from './skill-assembler.service';
import { PromptRendererService } from './prompt-renderer.service';
import { OutputWriterService, OutputConfig } from './output-writer.service';

export type RunOptions = {
  dryRun?: boolean; // If true, assemble context + call LLM but don't write output
};

export type DryRunResult = {
  context: Record<string, unknown>;
  systemPrompt: string;
  userPrompt: string;
  llmResponse: Record<string, unknown>;
  inputTokens: number;
  outputTokens: number;
};

@Injectable()
export class EnrichmentEngineService {
  private readonly logger = new Logger(EnrichmentEngineService.name);

  constructor(
    @InjectRepository(AiWorkflowRunEntity)
    private readonly runRepo: Repository<AiWorkflowRunEntity>,
    private readonly contextAssembler: ContextAssemblerService,
    private readonly skillAssembler: SkillAssemblerService,
    private readonly promptRenderer: PromptRendererService,
    private readonly aiClient: AiClientService,
    private readonly outputWriter: OutputWriterService,
    private readonly usageLog: UsageLogService,
  ) {}

  async run(
    workflow: AiWorkflowEntity,
    entityId: string,
    triggerType: string,
    options: RunOptions = {},
  ): Promise<AiWorkflowRunEntity | DryRunResult> {
    // For dry runs, skip run tracking
    if (options.dryRun) {
      return this.dryRun(workflow, entityId);
    }

    // Create run record
    const run = await this.runRepo.save(
      this.runRepo.create({
        workflowId: workflow.id,
        entityType: workflow.entityType,
        entityId,
        triggerType,
        status: 'running',
        startedAt: new Date(),
      }),
    );

    const startMs = Date.now();

    try {
      // 1. Assemble context from Twenty data
      const context = await this.contextAssembler.assemble(
        workflow.entityType,
        entityId,
        workflow.contextConfig as ContextConfig,
      );

      run.contextSnapshot = context;

      // 2. Build system prompt: skills + workflow system prompt
      const fullSystemPrompt = await this.skillAssembler.buildSystemPrompt(workflow);

      // 3. Render user prompt template with context
      const userPrompt = await this.promptRenderer.render(
        workflow.userPromptTemplate,
        context,
      );

      // 4. Call LLM
      const llmResult = await this.aiClient.call({
        systemPrompt: fullSystemPrompt,
        userPrompt,
        model: workflow.model,
        temperature: Number(workflow.temperature),
        maxTokens: workflow.maxTokens,
      });

      const durationMs = Date.now() - startMs;

      // 5. Parse and validate output
      let parsedOutput: Record<string, unknown>;

      try {
        parsedOutput = JSON.parse(llmResult.content);
      } catch {
        // If not valid JSON, treat the whole response as raw text
        parsedOutput = { _raw_text: llmResult.content };
      }

      if (workflow.outputSchema) {
        this.validateAgainstSchema(parsedOutput, workflow.outputSchema);
      }

      run.llmResponse = parsedOutput;

      // 6. Write results to Twenty
      const { fieldsWritten } = await this.outputWriter.write(
        workflow.entityType,
        entityId,
        parsedOutput,
        workflow.outputConfig as OutputConfig,
        workflow.name,
      );

      run.fieldsWritten = fieldsWritten;

      // 7. Log usage
      await this.usageLog.log({
        workflowId: workflow.id,
        workflowName: workflow.name,
        entityType: workflow.entityType,
        entityId,
        model: workflow.model,
        inputTokens: llmResult.inputTokens,
        outputTokens: llmResult.outputTokens,
        costUsd: this.aiClient.estimateCost(
          llmResult.inputTokens,
          llmResult.outputTokens,
          workflow.model,
        ),
        durationMs,
        success: true,
      });

      run.status = 'completed';
      run.completedAt = new Date();

      this.logger.log(
        `Workflow "${workflow.name}" completed for ${workflow.entityType}/${entityId} ` +
          `(${llmResult.inputTokens}+${llmResult.outputTokens} tokens, ${durationMs}ms)`,
      );
    } catch (error) {
      const durationMs = Date.now() - startMs;

      run.status = 'failed';
      run.errorMessage = (error as Error).message;
      run.completedAt = new Date();

      // Log failed usage
      await this.usageLog.log({
        workflowId: workflow.id,
        workflowName: workflow.name,
        entityType: workflow.entityType,
        entityId,
        model: workflow.model,
        inputTokens: 0,
        outputTokens: 0,
        costUsd: 0,
        durationMs,
        success: false,
        errorMessage: (error as Error).message,
      });

      this.logger.error(
        `Workflow "${workflow.name}" failed for ${workflow.entityType}/${entityId}: ${(error as Error).message}`,
      );
    }

    return this.runRepo.save(run);
  }

  private async dryRun(
    workflow: AiWorkflowEntity,
    entityId: string,
  ): Promise<DryRunResult> {
    // 1. Assemble context
    const context = await this.contextAssembler.assemble(
      workflow.entityType,
      entityId,
      workflow.contextConfig as ContextConfig,
    );

    // 2. Build system prompt
    const systemPrompt = await this.skillAssembler.buildSystemPrompt(workflow);

    // 3. Render user prompt
    const userPrompt = await this.promptRenderer.render(
      workflow.userPromptTemplate,
      context,
    );

    // 4. Call LLM (but don't write output)
    const llmResult = await this.aiClient.call({
      systemPrompt,
      userPrompt,
      model: workflow.model,
      temperature: Number(workflow.temperature),
      maxTokens: workflow.maxTokens,
    });

    let parsedOutput: Record<string, unknown>;

    try {
      parsedOutput = JSON.parse(llmResult.content);
    } catch {
      parsedOutput = { _raw_text: llmResult.content };
    }

    return {
      context,
      systemPrompt,
      userPrompt,
      llmResponse: parsedOutput,
      inputTokens: llmResult.inputTokens,
      outputTokens: llmResult.outputTokens,
    };
  }

  // Simple JSON Schema validation (key/type checks)
  private validateAgainstSchema(
    output: Record<string, unknown>,
    schema: Record<string, unknown>,
  ): void {
    const schemaObj = schema as {
      required?: string[];
      properties?: Record<string, { type?: string; minimum?: number; maximum?: number }>;
    };

    // Check required fields
    if (schemaObj.required) {
      for (const field of schemaObj.required) {
        if (output[field] === undefined || output[field] === null) {
          throw new Error(`Schema validation failed: missing required field "${field}"`);
        }
      }
    }

    // Check property types
    if (schemaObj.properties) {
      for (const [key, prop] of Object.entries(schemaObj.properties)) {
        const value = output[key];

        if (value === undefined || value === null) continue;

        if (prop.type === 'string' && typeof value !== 'string') {
          throw new Error(`Schema validation: "${key}" expected string, got ${typeof value}`);
        }

        if (prop.type === 'number' && typeof value !== 'number') {
          throw new Error(`Schema validation: "${key}" expected number, got ${typeof value}`);
        }

        if (prop.type === 'array' && !Array.isArray(value)) {
          throw new Error(`Schema validation: "${key}" expected array, got ${typeof value}`);
        }

        if (prop.type === 'number' && typeof value === 'number') {
          if (prop.minimum !== undefined && value < prop.minimum) {
            throw new Error(`Schema validation: "${key}" must be >= ${prop.minimum}`);
          }

          if (prop.maximum !== undefined && value > prop.maximum) {
            throw new Error(`Schema validation: "${key}" must be <= ${prop.maximum}`);
          }
        }
      }
    }
  }
}
