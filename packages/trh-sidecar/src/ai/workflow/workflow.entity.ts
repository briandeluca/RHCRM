import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn,
} from 'typeorm';

@Entity('trh_ai_workflows')
export class AiWorkflowEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'varchar', length: 200 })
  name!: string;

  @Column({ type: 'text', nullable: true })
  description!: string;

  @Column({ type: 'boolean', default: true })
  isActive!: boolean;

  // Entity scope
  @Column({ type: 'varchar', length: 50 })
  entityType!: string; // 'person', 'company', 'opportunity', 'ticket', etc.

  // Trigger config
  @Column({ type: 'jsonb', default: '[]' })
  triggers!: Record<string, unknown>[];

  // Context config
  @Column({ type: 'jsonb' })
  contextConfig!: Record<string, unknown>;

  // Skills
  @Column({ type: 'uuid', array: true, default: '{}' })
  skillIds!: string[];

  // Prompt
  @Column({ type: 'text' })
  systemPrompt!: string;

  @Column({ type: 'text' })
  userPromptTemplate!: string;

  @Column({ type: 'varchar', length: 100, default: 'claude-sonnet-4-5-20250929' })
  model!: string;

  @Column({ type: 'decimal', precision: 2, scale: 1, default: 0.3 })
  temperature!: number;

  @Column({ type: 'integer', default: 2000 })
  maxTokens!: number;

  // Output config
  @Column({ type: 'jsonb' })
  outputConfig!: Record<string, unknown>;

  // Validation
  @Column({ type: 'jsonb', nullable: true })
  outputSchema!: Record<string, unknown> | null;

  // Meta
  @Column({ type: 'varchar', length: 200, nullable: true })
  createdBy!: string;

  @CreateDateColumn()
  createdAt!: Date;

  @UpdateDateColumn()
  updatedAt!: Date;
}
