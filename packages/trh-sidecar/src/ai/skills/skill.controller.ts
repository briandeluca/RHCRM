import {
  Controller, Get, Post, Patch, Delete,
  Body, Param, Query, HttpCode, HttpStatus,
} from '@nestjs/common';

import { SkillService, CreateSkillDto, UpdateSkillDto } from './skill.service';

@Controller('api/ai/skills')
export class SkillController {
  constructor(private readonly skillService: SkillService) {}

  @Post()
  async create(@Body() dto: CreateSkillDto) {
    return this.skillService.create(dto);
  }

  @Get()
  async findAll(@Query('category') category?: string) {
    return this.skillService.findAll(category);
  }

  @Get('categories')
  getCategories() {
    return this.skillService.getCategories();
  }

  @Get(':id')
  async findById(@Param('id') id: string) {
    return this.skillService.findById(id);
  }

  @Patch(':id')
  async update(@Param('id') id: string, @Body() dto: UpdateSkillDto) {
    return this.skillService.update(id, dto);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(@Param('id') id: string) {
    await this.skillService.softDelete(id);
  }

  @Post('estimate-tokens')
  estimateTokens(@Body() body: { content: string }) {
    return {
      tokenCount: this.skillService.estimateTokens(body.content),
    };
  }
}
