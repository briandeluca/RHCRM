import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn,
} from 'typeorm';

@Entity('trh_ai_usage_log')
export class AiUsageLogEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid', nullable: true })
  workflowId!: string;

  @Column({ type: 'varchar', length: 200, nullable: true })
  workflowName!: string;

  @Column({ type: 'varchar', length: 50, nullable: true })
  entityType!: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  entityId!: string;

  @Column({ type: 'varchar', length: 100, nullable: true })
  model!: string;

  @Column({ type: 'integer', default: 0 })
  inputTokens!: number;

  @Column({ type: 'integer', default: 0 })
  outputTokens!: number;

  @Column({ type: 'decimal', precision: 8, scale: 4, default: 0 })
  costUsd!: number;

  @Column({ type: 'integer', default: 0 })
  durationMs!: number;

  @Column({ type: 'boolean', default: true })
  success!: boolean;

  @Column({ type: 'text', nullable: true })
  errorMessage!: string;

  @CreateDateColumn()
  createdAt!: Date;
}
