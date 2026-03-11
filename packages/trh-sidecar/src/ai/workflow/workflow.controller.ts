import {
  Controller, Get, Post, Patch, Delete,
  Body, Param, Query, HttpCode, HttpStatus,
} from '@nestjs/common';

import { WorkflowService, CreateWorkflowDto, UpdateWorkflowDto } from './workflow.service';
import { EnrichmentEngineService } from '../engine/enrichment-engine.service';
import { UsageLogService } from '../usage-log/usage-log.service';

@Controller('api/ai')
export class WorkflowController {
  constructor(
    private readonly workflowService: WorkflowService,
    private readonly enrichmentEngine: EnrichmentEngineService,
    private readonly usageLogService: UsageLogService,
  ) {}

  // --- Workflow CRUD ---

  @Post('workflows')
  async create(@Body() dto: CreateWorkflowDto) {
    return this.workflowService.create(dto);
  }

  @Get('workflows')
  async findAll() {
    return this.workflowService.findAll();
  }

  @Get('workflows/:id')
  async findById(@Param('id') id: string) {
    return this.workflowService.findById(id);
  }

  @Patch('workflows/:id')
  async update(@Param('id') id: string, @Body() dto: UpdateWorkflowDto) {
    return this.workflowService.update(id, dto);
  }

  @Delete('workflows/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(@Param('id') id: string) {
    await this.workflowService.softDelete(id);
  }

  // --- Trigger + Run ---

  @Post('workflows/:id/run')
  async triggerRun(
    @Param('id') id: string,
    @Body() body: { entityId: string },
  ) {
    const workflow = await this.workflowService.findActiveById(id);

    // Enqueue via BullMQ for async processing
    const { jobId } = await this.workflowService.enqueueRun(
      workflow.id,
      body.entityId,
      'manual',
    );

    return { message: 'Workflow run enqueued', workflowId: id, jobId };
  }

  @Post('workflows/:id/test')
  async dryRun(
    @Param('id') id: string,
    @Body() body: { entityId: string },
  ) {
    const workflow = await this.workflowService.findActiveById(id);

    // Run synchronously in dry-run mode (no writes)
    const result = await this.enrichmentEngine.run(
      workflow,
      body.entityId,
      'dry_run',
      { dryRun: true },
    );

    return result;
  }

  // --- Run History ---

  @Get('workflows/:id/runs')
  async getRuns(
    @Param('id') id: string,
    @Query('limit') limit?: string,
    @Query('offset') offset?: string,
  ) {
    return this.workflowService.getRuns(
      id,
      limit ? parseInt(limit, 10) : 50,
      offset ? parseInt(offset, 10) : 0,
    );
  }

  @Get('workflows/:id/runs/:runId')
  async getRunById(
    @Param('id') id: string,
    @Param('runId') runId: string,
  ) {
    return this.workflowService.getRunById(id, runId);
  }

  // --- Templates ---

  @Get('templates')
  listTemplates() {
    return this.workflowService.listTemplates();
  }

  @Post('workflows/from-template')
  async createFromTemplate(@Body() body: { templateName: string }) {
    return this.workflowService.createFromTemplate(body.templateName);
  }

  // --- Usage ---

  @Get('usage')
  async getUsage(
    @Query('from') from?: string,
    @Query('to') to?: string,
  ) {
    const fromDate = from ? new Date(from) : undefined;
    const toDate = to ? new Date(to) : undefined;

    return this.usageLogService.getSummary(fromDate, toDate);
  }
}
