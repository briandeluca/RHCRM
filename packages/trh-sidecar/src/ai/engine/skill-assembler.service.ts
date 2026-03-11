import { Injectable, Logger } from '@nestjs/common';

import { SkillService } from '../skills/skill.service';
import { AiWorkflowEntity } from '../workflow/workflow.entity';

@Injectable()
export class SkillAssemblerService {
  private readonly logger = new Logger(SkillAssemblerService.name);

  // Consistent ordering for skill categories
  private readonly categoryOrder = [
    'gtm',
    'sales_playbook',
    'product_knowledge',
    'support_kb',
    'competitive_intel',
  ];

  constructor(private readonly skillService: SkillService) {}

  // Build the full system prompt: skills content + workflow system prompt
  async buildSystemPrompt(workflow: AiWorkflowEntity): Promise<string> {
    const parts: string[] = [];

    // 1. Load and prepend referenced skills
    if (workflow.skillIds && workflow.skillIds.length > 0) {
      const skills = await this.skillService.findByIds(workflow.skillIds);

      // Sort by category for consistent ordering
      skills.sort(
        (a, b) =>
          this.categoryOrder.indexOf(a.category) -
          this.categoryOrder.indexOf(b.category),
      );

      for (const skill of skills) {
        parts.push(
          `<skill name="${skill.name}" category="${skill.category}">\n${skill.content}\n</skill>`,
        );
      }

      this.logger.debug(
        `Assembled ${skills.length} skills for workflow ${workflow.name}`,
      );
    }

    // 2. Append the workflow's own system prompt (always last — has final say)
    parts.push(workflow.systemPrompt);

    return parts.join('\n\n');
  }

  // Estimate total token count for skill selection UI
  async estimateTokens(
    skillIds: string[],
  ): Promise<{
    total: number;
    breakdown: { id: string; name: string; tokens: number }[];
  }> {
    if (!skillIds || skillIds.length === 0) {
      return { total: 0, breakdown: [] };
    }

    const skills = await this.skillService.findByIds(skillIds);
    const breakdown = skills.map((s) => ({
      id: s.id,
      name: s.name,
      tokens: s.tokenCount || 0,
    }));

    return {
      total: breakdown.reduce((sum, s) => sum + s.tokens, 0),
      breakdown,
    };
  }
}
