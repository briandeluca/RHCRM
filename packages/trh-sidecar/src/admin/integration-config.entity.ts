import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
  UpdateDateColumn,
  CreateDateColumn,
} from 'typeorm';

@Entity('trh_integration_configs')
export class IntegrationConfigEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ name: 'integration_name', length: 64, unique: true })
  integrationName!: string;

  @Column({ name: 'is_enabled', default: false })
  isEnabled!: boolean;

  @Column({ name: 'config_data', type: 'text', nullable: true })
  configData?: string; // AES-256-GCM encrypted JSON

  @Column({ name: 'updated_by', length: 200, nullable: true })
  updatedBy?: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt!: Date;
}
