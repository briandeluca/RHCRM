import {
  Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, Index,
} from 'typeorm';

@Entity('trh_tracking_pageviews')
export class TrackingPageviewEntity {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Index('IDX_trh_tracking_pageviews_session')
  @Column({ name: 'session_id', type: 'varchar', length: 64 })
  sessionId!: string;

  @Index('IDX_trh_tracking_pageviews_visitor')
  @Column({ name: 'visitor_id', type: 'varchar', length: 64 })
  visitorId!: string;

  @Column({ name: 'url', type: 'text' })
  url!: string;

  @Column({ name: 'path', type: 'varchar', length: 500, nullable: true })
  path!: string | null;

  @Column({ name: 'title', type: 'varchar', length: 500, nullable: true })
  title!: string | null;

  @Column({ name: 'referrer', type: 'text', nullable: true })
  referrer!: string | null;

  @Index('IDX_trh_tracking_pageviews_created')
  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt!: Date;
}
