import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { FormConfigEntity } from './form-config.entity';

@Injectable()
export class FormConfigService {
  private readonly logger = new Logger(FormConfigService.name);

  constructor(
    @InjectRepository(FormConfigEntity)
    private readonly repo: Repository<FormConfigEntity>,
  ) {}

  async findAll(): Promise<FormConfigEntity[]> {
    return this.repo.find({ order: { formName: 'ASC' } });
  }

  async findActive(): Promise<FormConfigEntity[]> {
    return this.repo.find({
      where: { isActive: true },
      order: { formName: 'ASC' },
    });
  }

  async findByFormName(formName: string): Promise<FormConfigEntity | null> {
    return this.repo.findOne({ where: { formName, isActive: true } });
  }

  async create(data: Partial<FormConfigEntity>): Promise<FormConfigEntity> {
    const entity = this.repo.create(data);
    const saved = await this.repo.save(entity);
    this.logger.log(`Created form config: ${saved.formName}`);
    return saved;
  }

  async update(
    id: string,
    data: Partial<FormConfigEntity>,
  ): Promise<FormConfigEntity> {
    const existing = await this.repo.findOne({ where: { id } });

    if (!existing) {
      throw new NotFoundException(`Form config ${id} not found`);
    }

    Object.assign(existing, data);
    const saved = await this.repo.save(existing);
    this.logger.log(`Updated form config: ${saved.formName}`);
    return saved;
  }

  async remove(id: string): Promise<void> {
    const existing = await this.repo.findOne({ where: { id } });

    if (!existing) {
      throw new NotFoundException(`Form config ${id} not found`);
    }

    await this.repo.remove(existing);
    this.logger.log(`Removed form config: ${existing.formName}`);
  }
}
