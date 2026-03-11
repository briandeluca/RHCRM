import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { Rb2bService, Rb2bPersonPayload } from './rb2b.service';

@Processor('trh-rb2b-sync')
export class Rb2bProcessor extends WorkerHost {
  private readonly logger = new Logger(Rb2bProcessor.name);

  constructor(private readonly rb2bService: Rb2bService) {
    super();
  }

  async process(job: Job): Promise<void> {
    const payload = job.data as Rb2bPersonPayload;
    this.logger.log(`Processing RB2B visitor ${payload.email} (job ${job.id})`);

    try {
      await this.rb2bService.processVisitor(payload);
    } catch (err) {
      this.logger.error(`RB2B processing failed for ${payload.email}: ${err}`);
      throw err; // BullMQ will retry
    }
  }
}
