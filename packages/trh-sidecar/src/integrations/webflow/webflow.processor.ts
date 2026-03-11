import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Logger } from '@nestjs/common';
import { Job } from 'bullmq';
import { WebflowService, WebflowFormPayload } from './webflow.service';

@Processor('trh-webflow-sync')
export class WebflowProcessor extends WorkerHost {
  private readonly logger = new Logger(WebflowProcessor.name);

  constructor(private readonly webflowService: WebflowService) {
    super();
  }

  async process(job: Job): Promise<void> {
    const payload = job.data as WebflowFormPayload;
    this.logger.log(`Processing Webflow form "${payload._form_name}" for ${payload.email} (job ${job.id})`);

    try {
      await this.webflowService.processFormSubmission(payload);
    } catch (err) {
      this.logger.error(`Webflow form processing failed for ${payload.email}: ${err}`);
      throw err; // BullMQ will retry
    }
  }
}
