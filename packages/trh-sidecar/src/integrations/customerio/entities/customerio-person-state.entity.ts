import {
  Entity, Column, PrimaryColumn, UpdateDateColumn,
} from 'typeorm';

@Entity('trh_customerio_person_state')
export class CustomerioPersonStateEntity {
  @PrimaryColumn({ name: 'person_id', type: 'varchar', length: 64 })
  personId!: string;

  @Column({ name: 'last_lifecycle_stage', type: 'varchar', length: 50, nullable: true })
  lastLifecycleStage!: string | null;

  @Column({ name: 'last_synced_at', type: 'timestamptz', nullable: true })
  lastSyncedAt!: Date | null;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
