import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  CreateDateColumn,
  UpdateDateColumn,
} from 'typeorm';

@Entity('trh_form_configs')
export class FormConfigEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'form_name', length: 200, unique: true })
  formName!: string;

  @Column({ name: 'display_name', length: 200, nullable: true })
  displayName?: string;

  @Column({ name: 'lifecycle_stage', length: 50, default: 'LEAD' })
  lifecycleStage!: string;

  @Column({ name: 'customer_io_event', length: 100, nullable: true })
  customerIoEvent?: string;

  @Column({ name: 'create_opportunity', default: false })
  createOpportunity!: boolean;

  @Column({ name: 'opportunity_pipeline', length: 100, nullable: true })
  opportunityPipeline?: string;

  @Column({ name: 'notify_owner', default: false })
  notifyOwner!: boolean;

  @Column({ name: 'is_active', default: true })
  isActive!: boolean;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
