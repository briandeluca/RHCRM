import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';

// Entities
import { AiSkillEntity } from './skills/skill.entity';
import { AiWorkflowEntity } from './workflow/workflow.entity';
import { AiWorkflowRunEntity } from './workflow/workflow-run.entity';
import { AiUsageLogEntity } from './usage-log/usage-log.entity';

// Services
import { AiClientService } from './ai-client.service';
import { SkillService } from './skills/skill.service';
import { UsageLogService } from './usage-log/usage-log.service';
import { WorkflowService } from './workflow/workflow.service';

// Engine
import { ContextAssemblerService } from './engine/context-assembler.service';
import { SkillAssemblerService } from './engine/skill-assembler.service';
import { PromptRendererService } from './engine/prompt-renderer.service';
import { OutputWriterService } from './engine/output-writer.service';
import { EnrichmentEngineService } from './engine/enrichment-engine.service';

// Triggers
import { TriggerListenerService } from './triggers/trigger-listener.service';
import { ScheduledTriggerService } from './triggers/scheduled-trigger.service';
import { AiEnrichmentProcessor } from './triggers/ai-enrichment.processor';

// Controllers
import { SkillController } from './skills/skill.controller';
import { WorkflowController } from './workflow/workflow.controller';

// Twenty API (imported from parent module)
import { TwentyApiModule } from '../twenty-api/twenty-api.module';
import { IntegrationConfigModule } from '../admin/integration-config.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      AiSkillEntity,
      AiWorkflowEntity,
      AiWorkflowRunEntity,
      AiUsageLogEntity,
    ]),
    BullModule.registerQueue({ name: 'trh-ai-enrichment' }),
    TwentyApiModule,
    IntegrationConfigModule,
  ],
  controllers: [SkillController, WorkflowController],
  providers: [
    // Core
    AiClientService,
    SkillService,
    UsageLogService,
    WorkflowService,

    // Engine
    ContextAssemblerService,
    SkillAssemblerService,
    PromptRendererService,
    OutputWriterService,
    EnrichmentEngineService,

    // Triggers
    TriggerListenerService,
    ScheduledTriggerService,
    AiEnrichmentProcessor,
  ],
  exports: [
    AiClientService,
    SkillService,
    WorkflowService,
    EnrichmentEngineService,
    UsageLogService,
  ],
})
export class AiModule {}
