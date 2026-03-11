import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, Index,
} from 'typeorm';

@Entity('trh_tracking_events')
export class TrackingEventEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index('IDX_trh_tracking_events_session')
  @Column({ name: 'session_id', type: 'varchar', length: 64 })
  sessionId!: string;

  @Column({ name: 'visitor_id', type: 'varchar', length: 64 })
  visitorId!: string;

  @Index('IDX_trh_tracking_events_name')
  @Column({ name: 'event_name', type: 'varchar', length: 100 })
  eventName!: string;

  @Column({ name: 'properties', type: 'jsonb', nullable: true })
  properties!: Record<string, unknown> | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
