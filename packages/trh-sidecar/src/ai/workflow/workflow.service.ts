import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import * as fs from 'fs';
import * as path from 'path';

import { AiWorkflowEntity } from './workflow.entity';
import { AiWorkflowRunEntity } from './workflow-run.entity';
import { SkillService } from '../skills/skill.service';

export type CreateWorkflowDto = {
  name: string;
  description?: string;
  entityType: string;
  triggers?: Record<string, unknown>[];
  contextConfig: Record<string, unknown>;
  skillIds?: string[];
  systemPrompt: string;
  userPromptTemplate: string;
  model?: string;
  temperature?: number;
  maxTokens?: number;
  outputConfig: Record<string, unknown>;
  outputSchema?: Record<string, unknown>;
  createdBy?: string;
};

export type UpdateWorkflowDto = Partial<CreateWorkflowDto> & {
  isActive?: boolean;
};

@Injectable()
export class WorkflowService {
  private readonly logger = new Logger(WorkflowService.name);
  private readonly templatesDir = path.join(__dirname, '..', 'templates');

  constructor(
    @InjectRepository(AiWorkflowEntity)
    private readonly repo: Repository<AiWorkflowEntity>,
    @InjectRepository(AiWorkflowRunEntity)
    private readonly runRepo: Repository<AiWorkflowRunEntity>,
    @InjectQueue('trh-ai-enrichment')
    private readonly enrichmentQueue: Queue,
    private readonly skillService: SkillService,
  ) {}

  async create(dto: CreateWorkflowDto): Promise<AiWorkflowEntity> {
    const workflow = this.repo.create({
      name: dto.name,
      description: dto.description,
      entityType: dto.entityType,
      triggers: dto.triggers || [],
      contextConfig: dto.contextConfig,
      skillIds: dto.skillIds || [],
      systemPrompt: dto.systemPrompt,
      userPromptTemplate: dto.userPromptTemplate,
      model: dto.model || 'claude-sonnet-4-5-20250929',
      temperature: dto.temperature ?? 0.3,
      maxTokens: dto.maxTokens || 2000,
      outputConfig: dto.outputConfig,
      outputSchema: dto.outputSchema || null,
      createdBy: dto.createdBy,
      isActive: true,
    });

    const saved = await this.repo.save(workflow);

    this.logger.log(`Created workflow: ${saved.name} (${saved.id})`);

    return saved;
  }

  async findAll(): Promise<AiWorkflowEntity[]> {
    return this.repo.find({
      where: { isActive: true },
      order: { name: 'ASC' },
    });
  }

  async findById(id: string): Promise<AiWorkflowEntity> {
    const workflow = await this.repo.findOne({ where: { id } });

    if (!workflow) {
      throw new NotFoundException(`Workflow ${id} not found`);
    }

    return workflow;
  }

  async findActiveById(id: string): Promise<AiWorkflowEntity> {
    const workflow = await this.repo.findOne({ where: { id, isActive: true } });

    if (!workflow) {
      throw new NotFoundException(`Active workflow ${id} not found`);
    }

    return workflow;
  }

  async update(id: string, dto: UpdateWorkflowDto): Promise<AiWorkflowEntity> {
    const workflow = await this.findById(id);

    if (dto.name !== undefined) workflow.name = dto.name;
    if (dto.description !== undefined) workflow.description = dto.description;
    if (dto.entityType !== undefined) workflow.entityType = dto.entityType;
    if (dto.triggers !== undefined) workflow.triggers = dto.triggers;
    if (dto.contextConfig !== undefined) workflow.contextConfig = dto.contextConfig;
    if (dto.skillIds !== undefined) workflow.skillIds = dto.skillIds;
    if (dto.systemPrompt !== undefined) workflow.systemPrompt = dto.systemPrompt;
    if (dto.userPromptTemplate !== undefined) workflow.userPromptTemplate = dto.userPromptTemplate;
    if (dto.model !== undefined) workflow.model = dto.model;
    if (dto.temperature !== undefined) workflow.temperature = dto.temperature;
    if (dto.maxTokens !== undefined) workflow.maxTokens = dto.maxTokens;
    if (dto.outputConfig !== undefined) workflow.outputConfig = dto.outputConfig;
    if (dto.outputSchema !== undefined) workflow.outputSchema = dto.outputSchema;
    if (dto.isActive !== undefined) workflow.isActive = dto.isActive;

    const saved = await this.repo.save(workflow);

    this.logger.log(`Updated workflow: ${saved.name} (${saved.id})`);

    return saved;
  }

  async softDelete(id: string): Promise<void> {
    const workflow = await this.findById(id);

    workflow.isActive = false;
    await this.repo.save(workflow);

    this.logger.log(`Soft-deleted workflow: ${workflow.name} (${id})`);
  }

  // Enqueue a workflow run via BullMQ
  async enqueueRun(
    workflowId: string,
    entityId: string,
    triggerType: string,
  ): Promise<{ jobId: string }> {
    const job = await this.enrichmentQueue.add(
      'run-workflow',
      { workflowId, entityId, triggerType },
      {
        attempts: 2,
        backoff: { type: 'exponential', delay: 5000 },
        removeOnComplete: 100,
        removeOnFail: 200,
      },
    );

    return { jobId: job.id || '' };
  }

  // Run history
  async getRuns(
    workflowId: string,
    limit = 50,
    offset = 0,
  ): Promise<{ runs: AiWorkflowRunEntity[]; total: number }> {
    const [runs, total] = await this.runRepo.findAndCount({
      where: { workflowId },
      order: { createdAt: 'DESC' },
      take: limit,
      skip: offset,
    });

    return { runs, total };
  }

  async getRunById(workflowId: string, runId: string): Promise<AiWorkflowRunEntity> {
    const run = await this.runRepo.findOne({
      where: { id: runId, workflowId },
    });

    if (!run) {
      throw new NotFoundException(`Run ${runId} not found for workflow ${workflowId}`);
    }

    return run;
  }

  // Templates
  listTemplates(): { name: string; description: string; entityType: string }[] {
    try {
      const files = fs.readdirSync(this.templatesDir).filter((f) => f.endsWith('.template.json'));

      return files.map((f) => {
        const raw = fs.readFileSync(path.join(this.templatesDir, f), 'utf-8');
        const template = JSON.parse(raw);

        return {
          name: template.name,
          description: template.description,
          entityType: template.entityType,
        };
      });
    } catch {
      return [];
    }
  }

  async createFromTemplate(templateName: string): Promise<AiWorkflowEntity> {
    const fileName = `${templateName}.template.json`;
    const filePath = path.join(this.templatesDir, fileName);

    if (!fs.existsSync(filePath)) {
      throw new NotFoundException(`Template "${templateName}" not found`);
    }

    const raw = fs.readFileSync(filePath, 'utf-8');
    const template = JSON.parse(raw);

    // Auto-attach skills by matching category
    let skillIds: string[] = [];

    if (template.skillCategories && template.skillCategories.length > 0) {
      const allSkills = await this.skillService.findAll();
      const matching = allSkills.filter((s) =>
        template.skillCategories.includes(s.category),
      );

      skillIds = matching.map((s) => s.id);

      this.logger.log(
        `Template "${templateName}" auto-attached ${skillIds.length} skills`,
      );
    }

    return this.create({
      name: template.name,
      description: template.description,
      entityType: template.entityType,
      triggers: template.triggers,
      contextConfig: template.contextConfig,
      skillIds,
      systemPrompt: template.systemPrompt,
      userPromptTemplate: template.userPromptTemplate,
      outputConfig: template.outputConfig,
      outputSchema: template.outputSchema,
      createdBy: 'template',
    });
  }

  // Find workflows with specific trigger types (used by trigger system)
  async findByTriggerType(triggerType: string): Promise<AiWorkflowEntity[]> {
    const all = await this.findAll();

    return all.filter((wf) =>
      (wf.triggers as Record<string, unknown>[])?.some(
        (t) => t.type === triggerType,
      ),
    );
  }
}
