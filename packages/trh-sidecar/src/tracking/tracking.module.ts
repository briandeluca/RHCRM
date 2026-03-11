import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { BullModule } from '@nestjs/bullmq';
import { TrackingController } from './tracking.controller';
import { TrackingService } from './tracking.service';
import { TrackingStatsService } from './tracking-stats.service';
import { IdentityResolutionService } from './identity-resolution.service';
import { WebSessionSyncService } from './web-session-sync.service';
import { TwentyApiModule } from '../twenty-api/twenty-api.module';
import { TrackingVisitorEntity } from './entities/tracking-visitor.entity';
import { TrackingSessionEntity } from './entities/tracking-session.entity';
import { TrackingPageviewEntity } from './entities/tracking-pageview.entity';
import { TrackingEventEntity } from './entities/tracking-event.entity';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      TrackingVisitorEntity,
      TrackingSessionEntity,
      TrackingPageviewEntity,
      TrackingEventEntity,
    ]),
    BullModule.registerQueue({ name: 'trh-customerio-tracking-sync' }),
    TwentyApiModule,
  ],
  controllers: [TrackingController],
  providers: [
    TrackingService,
    TrackingStatsService,
    IdentityResolutionService,
    WebSessionSyncService,
  ],
  exports: [
    TrackingService,
    TrackingStatsService,
    IdentityResolutionService,
    WebSessionSyncService,
  ],
})
export class TrackingModule {}
