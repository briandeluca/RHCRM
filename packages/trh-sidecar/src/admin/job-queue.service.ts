import { Injectable, Logger } from '@nestjs/common';
import { Queue, Job } from 'bullmq';
import { ConfigService } from '@nestjs/config';
import { Redis } from 'ioredis';

export type QueueSummary = {
  name: string;
  waiting: number;
  active: number;
  completed: number;
  failed: number;
  delayed: number;
};

export type JobSummary = {
  id: string;
  name: string;
  data: Record<string, unknown>;
  status: string;
  attempts: number;
  timestamp: number;
  processedOn?: number;
  finishedOn?: number;
  failedReason?: string;
};

// All BullMQ queues in the sidecar
const QUEUE_NAMES = [
  'trh-stripe-sync',
  'trh-rb2b-sync',
  'trh-calendly-sync',
  'trh-fireflies-sync',
  'trh-webflow-sync',
  'trh-customerio-sync',
  'trh-license-db-sync',
  'trh-ai-enrichment',
];

// Map integration names to queue names
// Map integration names (matching registry keys) to queue names
const INTEGRATION_QUEUE_MAP: Record<string, string> = {
  'stripe-enrichment': 'trh-stripe-sync',
  rb2b: 'trh-rb2b-sync',
  calendly: 'trh-calendly-sync',
  fireflies: 'trh-fireflies-sync',
  webflow: 'trh-webflow-sync',
  customerio: 'trh-customerio-sync',
  'license-db': 'trh-license-db-sync',
  'ai-enrichment': 'trh-ai-enrichment',
};

@Injectable()
export class JobQueueService {
  private readonly logger = new Logger(JobQueueService.name);
  private readonly queues = new Map<string, Queue>();

  constructor(private readonly config: ConfigService) {
    const redisUrl = this.config.get<string>('env.redisUrl')!;
    const url = new URL(redisUrl);
    const connection = {
      host: url.hostname,
      port: parseInt(url.port || '6379', 10),
      username: url.username || undefined,
      password: url.password || undefined,
    };

    // Create Queue instances for introspection (read-only — no processors here)
    for (const name of QUEUE_NAMES) {
      this.queues.set(name, new Queue(name, { connection }));
    }

    this.logger.log(`Monitoring ${QUEUE_NAMES.length} BullMQ queues`);
  }

  async getQueueSummary(): Promise<QueueSummary[]> {
    const summaries: QueueSummary[] = [];

    for (const [name, queue] of this.queues) {
      try {
        const counts = await queue.getJobCounts(
          'waiting',
          'active',
          'completed',
          'failed',
          'delayed',
        );

        summaries.push({
          name,
          waiting: counts.waiting || 0,
          active: counts.active || 0,
          completed: counts.completed || 0,
          failed: counts.failed || 0,
          delayed: counts.delayed || 0,
        });
      } catch (error) {
        this.logger.warn(`Failed to get counts for queue ${name}: ${(error as Error).message}`);
        summaries.push({
          name,
          waiting: 0,
          active: 0,
          completed: 0,
          failed: 0,
          delayed: 0,
        });
      }
    }

    return summaries;
  }

  async getJobs(
    queueName: string,
    status: string,
    page: number,
    limit: number,
  ): Promise<{ jobs: JobSummary[]; total: number }> {
    const queue = this.queues.get(queueName);

    if (!queue) {
      return { jobs: [], total: 0 };
    }

    const start = page * limit;
    const jobs = await queue.getJobs([status as any], start, start + limit - 1);
    const counts = await queue.getJobCounts(status as any);
    const total = (counts as Record<string, number>)[status] || 0;

    return {
      jobs: jobs.map((job) => this.formatJob(job)),
      total,
    };
  }

  async getJobDetail(queueName: string, jobId: string): Promise<JobSummary | null> {
    const queue = this.queues.get(queueName);

    if (!queue) return null;

    const job = await queue.getJob(jobId);

    if (!job) return null;

    const state = await job.getState();

    return {
      ...this.formatJob(job),
      status: state,
    };
  }

  async retryJob(queueName: string, jobId: string): Promise<void> {
    const queue = this.queues.get(queueName);

    if (!queue) return;

    const job = await queue.getJob(jobId);

    if (job) {
      await job.retry();
      this.logger.log(`Retried job ${jobId} in queue ${queueName}`);
    }
  }

  async retryAllFailed(queueName: string): Promise<number> {
    const queue = this.queues.get(queueName);

    if (!queue) return 0;

    const failedJobs = await queue.getJobs(['failed'], 0, 100);
    let count = 0;

    for (const job of failedJobs) {
      try {
        await job.retry();
        count++;
      } catch {
        // Some jobs may not be retryable
      }
    }

    this.logger.log(`Retried ${count} failed jobs in queue ${queueName}`);

    return count;
  }

  async removeJob(queueName: string, jobId: string): Promise<void> {
    const queue = this.queues.get(queueName);

    if (!queue) return;

    const job = await queue.getJob(jobId);

    if (job) {
      await job.remove();
      this.logger.log(`Removed job ${jobId} from queue ${queueName}`);
    }
  }

  async cleanQueue(
    queueName: string,
    olderThanMs: number,
    status: 'completed' | 'failed',
  ): Promise<void> {
    const queue = this.queues.get(queueName);

    if (!queue) return;

    await queue.clean(olderThanMs, 1000, status);
    this.logger.log(`Cleaned ${status} jobs older than ${olderThanMs}ms in queue ${queueName}`);
  }

  async triggerSync(integrationName: string): Promise<void> {
    const queueName = INTEGRATION_QUEUE_MAP[integrationName];

    if (!queueName) {
      this.logger.warn(`No queue mapping for integration: ${integrationName}`);

      return;
    }

    const queue = this.queues.get(queueName);

    if (!queue) return;

    await queue.add('manual-trigger', { triggeredBy: 'admin', timestamp: Date.now() });
    this.logger.log(`Triggered manual sync for ${integrationName}`);
  }

  getQueueNameForIntegration(name: string): string {
    return INTEGRATION_QUEUE_MAP[name] || name;
  }

  // --- Repeatable Schedule Management ---

  private static readonly SCHEDULE_CRON_MAP: Record<string, string> = {
    'every-30m': '*/30 * * * *',
    'hourly': '0 * * * *',
    'every-6h': '0 */6 * * *',
    'daily': '0 2 * * *', // 2:00 AM
  };

  async setRepeatableSchedule(integrationName: string, schedule: string): Promise<void> {
    const queueName = INTEGRATION_QUEUE_MAP[integrationName];
    if (!queueName) return;

    const queue = this.queues.get(queueName);
    if (!queue) return;

    // Clear any existing scheduler first
    await this.clearRepeatableSchedule(integrationName);

    if (schedule === 'manual' || !schedule) return;

    const pattern = JobQueueService.SCHEDULE_CRON_MAP[schedule];
    if (!pattern) {
      this.logger.warn(`Unknown schedule "${schedule}" for ${integrationName}`);
      return;
    }

    const schedulerId = `${integrationName}-scheduled`;
    await queue.upsertJobScheduler(schedulerId, { pattern }, {
      name: 'scheduled-sync',
      data: { triggeredBy: 'scheduler', schedule },
    });

    this.logger.log(`Set ${schedule} schedule for ${integrationName} (cron: ${pattern})`);
  }

  async clearRepeatableSchedule(integrationName: string): Promise<void> {
    const queueName = INTEGRATION_QUEUE_MAP[integrationName];
    if (!queueName) return;

    const queue = this.queues.get(queueName);
    if (!queue) return;

    const schedulerId = `${integrationName}-scheduled`;
    try {
      await queue.removeJobScheduler(schedulerId);
      this.logger.log(`Cleared schedule for ${integrationName}`);
    } catch {
      // Scheduler may not exist — that's fine
    }
  }

  private formatJob(job: Job): JobSummary {
    return {
      id: job.id || '',
      name: job.name,
      data: job.data as Record<string, unknown>,
      status: 'unknown',
      attempts: job.attemptsMade,
      timestamp: job.timestamp,
      processedOn: job.processedOn,
      finishedOn: job.finishedOn,
      failedReason: job.failedReason,
    };
  }
}
