import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn,
} from 'typeorm';

@Entity('trh_ai_workflow_runs')
export class AiWorkflowRunEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  workflowId!: string;

  @Column({ type: 'varchar', length: 50 })
  entityType!: string;

  @Column({ type: 'varchar', length: 100 })
  entityId!: string;

  @Column({ type: 'varchar', length: 50 })
  triggerType!: string;

  @Column({ type: 'varchar', length: 20, default: 'pending' })
  status!: string; // 'pending' | 'running' | 'completed' | 'failed'

  @Column({ type: 'jsonb', nullable: true })
  contextSnapshot!: Record<string, unknown>;

  @Column({ type: 'jsonb', nullable: true })
  llmResponse!: Record<string, unknown>;

  @Column({ type: 'jsonb', nullable: true })
  fieldsWritten!: Record<string, unknown>;

  @Column({ type: 'text', nullable: true })
  errorMessage!: string;

  @Column({ type: 'timestamptz', nullable: true })
  startedAt!: Date;

  @Column({ type: 'timestamptz', nullable: true })
  completedAt!: Date;

  @CreateDateColumn()
  createdAt!: Date;
}
