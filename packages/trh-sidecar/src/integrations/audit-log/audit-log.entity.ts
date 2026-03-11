import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  Index,
} from 'typeorm';

@Entity('trh_audit_log')
@Index(['entityType', 'entityId'])
export class AuditLogEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'entity_type', length: 64 })
  entityType!: string;

  @Column({ name: 'entity_id', length: 64 })
  entityId!: string;

  @Column({ length: 32 })
  action!: string;

  @Column({ length: 64 })
  source!: string;

  @Column({ type: 'jsonb', nullable: true })
  changes?: Record<string, unknown>;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
