import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, Index,
} from 'typeorm';

@Entity('trh_tracking_sessions')
@Index('IDX_trh_tracking_sessions_visitor_started', ['visitorId', 'startedAt'])
export class TrackingSessionEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index('IDX_trh_tracking_sessions_sid', { unique: true })
  @Column({ name: 'session_id', type: 'varchar', length: 64, unique: true })
  sessionId!: string;

  @Column({ name: 'visitor_id', type: 'varchar', length: 64 })
  visitorId!: string;

  @Index('IDX_trh_tracking_sessions_person', { where: '"person_id" IS NOT NULL' })
  @Column({ name: 'person_id', type: 'varchar', length: 64, nullable: true })
  personId!: string | null;

  @Column({ name: 'started_at', type: 'timestamptz', default: () => 'now()' })
  startedAt!: Date;

  @Column({ name: 'last_activity_at', type: 'timestamptz', default: () => 'now()' })
  lastActivityAt!: Date;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive!: boolean;

  @Column({ name: 'landing_page', type: 'text', nullable: true })
  landingPage!: string | null;

  @Column({ name: 'referrer', type: 'text', nullable: true })
  referrer!: string | null;

  @Column({ name: 'referrer_type', type: 'varchar', length: 32, nullable: true })
  referrerType!: string | null;

  @Column({ name: 'utm_source', type: 'varchar', length: 200, nullable: true })
  utmSource!: string | null;

  @Column({ name: 'utm_medium', type: 'varchar', length: 200, nullable: true })
  utmMedium!: string | null;

  @Column({ name: 'utm_campaign', type: 'varchar', length: 200, nullable: true })
  utmCampaign!: string | null;

  @Column({ name: 'utm_content', type: 'varchar', length: 200, nullable: true })
  utmContent!: string | null;

  @Column({ name: 'utm_term', type: 'varchar', length: 200, nullable: true })
  utmTerm!: string | null;

  @Column({ name: 'click_id', type: 'varchar', length: 500, nullable: true })
  clickId!: string | null;

  @Column({ name: 'click_id_type', type: 'varchar', length: 32, nullable: true })
  clickIdType!: string | null;

  @Column({ name: 'pageview_count', type: 'integer', default: 0 })
  pageviewCount!: number;

  @Column({ name: 'synced_to_twenty', type: 'boolean', default: false })
  syncedToTwenty!: boolean;

  @Column({ name: 'synced_to_customerio', type: 'boolean', default: false })
  syncedToCustomerio!: boolean;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
