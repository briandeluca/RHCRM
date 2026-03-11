import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';

import { AiSkillEntity } from './skill.entity';

export type CreateSkillDto = {
  name: string;
  description?: string;
  category: string;
  content: string;
  createdBy?: string;
};

export type UpdateSkillDto = {
  name?: string;
  description?: string;
  category?: string;
  content?: string;
};

@Injectable()
export class SkillService {
  private readonly logger = new Logger(SkillService.name);

  // Skill categories
  static readonly CATEGORIES = [
    'gtm',
    'sales_playbook',
    'product_knowledge',
    'support_kb',
    'competitive_intel',
  ] as const;

  constructor(
    @InjectRepository(AiSkillEntity)
    private readonly repo: Repository<AiSkillEntity>,
  ) {}

  async create(dto: CreateSkillDto): Promise<AiSkillEntity> {
    const tokenCount = this.estimateTokens(dto.content);

    const skill = this.repo.create({
      name: dto.name,
      description: dto.description,
      category: dto.category,
      content: dto.content,
      tokenCount,
      createdBy: dto.createdBy,
      version: 1,
      isActive: true,
    });

    const saved = await this.repo.save(skill);

    this.logger.log(`Created skill: ${saved.name} (${saved.id}) — ${tokenCount} tokens`);

    return saved;
  }

  async findAll(category?: string): Promise<AiSkillEntity[]> {
    const where: Record<string, unknown> = { isActive: true };

    if (category) {
      where.category = category;
    }

    return this.repo.find({
      where: where as any,
      order: { category: 'ASC', name: 'ASC' },
    });
  }

  async findById(id: string): Promise<AiSkillEntity> {
    const skill = await this.repo.findOne({ where: { id, isActive: true } });

    if (!skill) {
      throw new NotFoundException(`Skill ${id} not found`);
    }

    return skill;
  }

  async findByIds(ids: string[]): Promise<AiSkillEntity[]> {
    if (!ids || ids.length === 0) return [];

    return this.repo
      .createQueryBuilder('skill')
      .where('skill.id IN (:...ids)', { ids })
      .andWhere('skill.isActive = true')
      .getMany();
  }

  async update(id: string, dto: UpdateSkillDto): Promise<AiSkillEntity> {
    const skill = await this.findById(id);

    if (dto.name !== undefined) skill.name = dto.name;
    if (dto.description !== undefined) skill.description = dto.description;
    if (dto.category !== undefined) skill.category = dto.category;

    if (dto.content !== undefined) {
      skill.content = dto.content;
      skill.tokenCount = this.estimateTokens(dto.content);
    }

    // Increment version on any update
    skill.version = (skill.version || 1) + 1;

    const saved = await this.repo.save(skill);

    this.logger.log(`Updated skill: ${saved.name} (v${saved.version})`);

    return saved;
  }

  async softDelete(id: string): Promise<void> {
    const skill = await this.findById(id);

    skill.isActive = false;
    await this.repo.save(skill);

    this.logger.log(`Soft-deleted skill: ${skill.name} (${id})`);
  }

  // Token estimation: ~4 chars per token (rough but useful for budgeting)
  estimateTokens(content: string): number {
    if (!content) return 0;

    return Math.ceil(content.length / 4);
  }

  getCategories(): { value: string; label: string }[] {
    return [
      { value: 'gtm', label: 'GTM & Positioning' },
      { value: 'sales_playbook', label: 'Sales Playbook' },
      { value: 'product_knowledge', label: 'Product Knowledge' },
      { value: 'support_kb', label: 'Support Knowledge Base' },
      { value: 'competitive_intel', label: 'Competitive Intelligence' },
    ];
  }
}
