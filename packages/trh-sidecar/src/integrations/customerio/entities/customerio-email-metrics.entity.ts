import {
  Entity, Column, PrimaryColumn, UpdateDateColumn,
} from 'typeorm';

@Entity('trh_customerio_email_metrics')
export class CustomerioEmailMetricsEntity {
  @PrimaryColumn({ name: 'person_id', type: 'varchar', length: 64 })
  personId!: string;

  @Column({ name: 'emails_sent', type: 'int', default: 0 })
  emailsSent!: number;

  @Column({ name: 'emails_opened', type: 'int', default: 0 })
  emailsOpened!: number;

  @Column({ name: 'emails_clicked', type: 'int', default: 0 })
  emailsClicked!: number;

  @Column({ name: 'emails_bounced', type: 'int', default: 0 })
  emailsBounced!: number;

  @Column({ name: 'emails_unsubscribed', type: 'int', default: 0 })
  emailsUnsubscribed!: number;

  @Column({ name: 'emails_complained', type: 'int', default: 0 })
  emailsComplained!: number;

  @Column({ name: 'last_email_sent_at', type: 'timestamptz', nullable: true })
  lastEmailSentAt!: Date | null;

  @Column({ name: 'last_email_opened_at', type: 'timestamptz', nullable: true })
  lastEmailOpenedAt!: Date | null;

  @Column({ name: 'last_email_clicked_at', type: 'timestamptz', nullable: true })
  lastEmailClickedAt!: Date | null;

  @UpdateDateColumn({ name: 'updated_at', type: 'timestamptz' })
  updatedAt!: Date;
}
