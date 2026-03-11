import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, UpdateDateColumn, Index,
} from 'typeorm';

@Entity('trh_tracking_visitors')
export class TrackingVisitorEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index('IDX_trh_tracking_visitors_vid', { unique: true })
  @Column({ name: 'visitor_id', type: 'varchar', length: 64, unique: true })
  visitorId!: string;

  @Index('IDX_trh_tracking_visitors_person', { where: '"person_id" IS NOT NULL' })
  @Column({ name: 'person_id', type: 'varchar', length: 64, nullable: true })
  personId!: string | null;

  @Column({ name: 'first_seen_at', type: 'timestamptz', default: () => 'now()' })
  firstSeenAt!: Date;

  @Column({ name: 'last_seen_at', type: 'timestamptz', default: () => 'now()' })
  lastSeenAt!: Date;

  @Column({ name: 'first_referrer', type: 'text', nullable: true })
  firstReferrer!: string | null;

  @Column({ name: 'first_landing_page', type: 'text', nullable: true })
  firstLandingPage!: string | null;

  @Column({ name: 'first_utm_source', type: 'varchar', length: 200, nullable: true })
  firstUtmSource!: string | null;

  @Column({ name: 'first_utm_medium', type: 'varchar', length: 200, nullable: true })
  firstUtmMedium!: string | null;

  @Column({ name: 'first_utm_campaign', type: 'varchar', length: 200, nullable: true })
  firstUtmCampaign!: string | null;

  @Column({ name: 'identified_at', type: 'timestamptz', nullable: true })
  identifiedAt!: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
