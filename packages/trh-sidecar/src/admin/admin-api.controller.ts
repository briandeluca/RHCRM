import {
  Controller, Get, Post, Patch, Delete,
  Param, Query, Body, Req, UseGuards,
  HttpCode, HttpStatus, Logger,
} from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { Queue } from 'bullmq';
import { DataSource } from 'typeorm';
import { Request } from 'express';

import { AdminAuthGuard } from './admin-auth.guard';
import { JobQueueService } from './job-queue.service';
import { FormConfigService } from './form-config.service';
import { IntegrationConfigService } from './integration-config.service';
import { AuditLogService } from '../integrations/audit-log/audit-log.service';
import { SyncStatusService } from '../integrations/sync-status/sync-status.service';
import { TrackingStatsService } from '../tracking/tracking-stats.service';
import { WebSessionSyncService } from '../tracking/web-session-sync.service';
import {
  INTEGRATION_REGISTRY,
  getIntegrationMeta,
} from '../integrations/integration-registry';

@Controller('admin/api')
@UseGuards(AdminAuthGuard)
export class AdminApiController {
  private readonly logger = new Logger(AdminApiController.name);

  constructor(
    private readonly dataSource: DataSource,
    private readonly jobQueueService: JobQueueService,
    private readonly formConfigService: FormConfigService,
    private readonly integrationConfigService: IntegrationConfigService,
    private readonly auditLogService: AuditLogService,
    private readonly syncStatusService: SyncStatusService,
    private readonly trackingStats: TrackingStatsService,
    private readonly webSessionSync: WebSessionSyncService,
    @InjectQueue('trh-customerio-sync') private readonly cioSyncQueue: Queue,
    @InjectQueue('trh-customerio-tracking-sync') private readonly cioTrackingSyncQueue: Queue,
  ) {}

  // --- Dashboard ---

  @Get('dashboard')
  async getDashboard() {
    const [integrations, queues, recentAudit] = await Promise.all([
      this.syncStatusService.getAllWithDefaults(),
      this.jobQueueService.getQueueSummary(),
      this.auditLogService.findRecent(20),
    ]);

    const totalPending = queues.reduce(
      (sum, q) => sum + q.waiting + q.active + q.delayed,
      0,
    );
    const totalFailed24h = queues.reduce((sum, q) => sum + q.failed, 0);
    const healthyCount = integrations.filter((i: any) => i.isHealthy).length;

    return {
      metrics: {
        activeIntegrations: { healthy: healthyCount, total: integrations.length },
        pendingJobs: totalPending,
        errors24h: totalFailed24h,
      },
      integrations,
      queues,
      recentActivity: recentAudit,
    };
  }

  // --- Integrations ---

  @Get('integrations')
  async getIntegrations() {
    const [statuses, connections] = await Promise.all([
      this.syncStatusService.getAllWithDefaults(),
      this.integrationConfigService.getConnectionStatuses(),
    ]);

    return statuses.map((s: any) => ({
      ...s,
      isConnected: connections[s.integrationName]?.isConnected ?? false,
      configSource: connections[s.integrationName]?.source ?? null,
      type: INTEGRATION_REGISTRY[s.integrationName]?.type ?? 'unknown',
      displayName: INTEGRATION_REGISTRY[s.integrationName]?.displayName ?? s.integrationName,
    }));
  }

  @Get('integrations/:name')
  async getIntegrationDetail(@Param('name') name: string) {
    const [status, recentAudit, maskedConfig, entity] = await Promise.all([
      this.syncStatusService.getByName(name),
      this.auditLogService.findBySource(name, 50),
      this.integrationConfigService.getMaskedConfig(name),
      this.integrationConfigService.getEntity(name),
    ]);

    const meta = getIntegrationMeta(name);

    // Determine config source for display (independent of enabled flag)
    let configSource: 'db' | 'env' | null = null;
    if (maskedConfig) {
      configSource = 'db';
    } else {
      const { source } = await this.integrationConfigService.resolveConfig(name);
      configSource = source;
    }

    return {
      status,
      recentEvents: recentAudit,
      registry: meta || null,
      config: maskedConfig,
      configSource,
      isEnabled: entity?.isEnabled ?? false,
    };
  }

  @Get('integrations/:name/config')
  async getIntegrationConfig(@Param('name') name: string) {
    const meta = getIntegrationMeta(name);
    const maskedConfig = await this.integrationConfigService.getMaskedConfig(name);
    const entity = await this.integrationConfigService.getEntity(name);

    let configSource: 'db' | 'env' | null = null;
    if (maskedConfig) {
      configSource = 'db';
    } else {
      const { source } = await this.integrationConfigService.resolveConfig(name);
      configSource = source;
    }

    return {
      registry: meta || null,
      config: maskedConfig,
      configSource,
      isEnabled: entity?.isEnabled ?? false,
    };
  }

  @Post('integrations/:name/config')
  async saveIntegrationConfig(
    @Param('name') name: string,
    @Body() body: { config: Record<string, string>; isEnabled: boolean },
    @Req() request: Request,
  ) {
    const meta = getIntegrationMeta(name);
    if (!meta) {
      return { error: `Unknown integration: ${name}` };
    }

    const configData = body?.config || {};
    const enabled = body?.isEnabled ?? true;

    // Merge masked password fields with existing stored values
    const existingConfig = await this.integrationConfigService.getConfig(name);
    if (existingConfig) {
      for (const field of meta.fields) {
        if (field.type === 'password' && configData[field.key]?.includes('••••')) {
          configData[field.key] = existingConfig[field.key] || '';
        }
      }
    }

    // Always validate required fields (even if disabled)
    const missing = meta.fields
      .filter((f) => {
        const val = configData[f.key];
        const isEmpty = !val || (typeof val === 'string' && val.trim().length === 0);
        return f.required && isEmpty;
      })
      .map((f) => f.label);
    if (missing.length > 0) {
      return { error: `Missing required fields: ${missing.join(', ')}` };
    }

    const user = (request as any).adminUser?.email || 'admin';
    await this.integrationConfigService.saveConfig(name, configData, enabled, user);
    this.logger.log(`Config saved for ${name} by ${user}`);

    // Apply sync schedule if integration supports it
    if (meta.syncable && configData.syncSchedule) {
      await this.jobQueueService.setRepeatableSchedule(name, configData.syncSchedule);
    } else if (meta.syncable && !configData.syncSchedule) {
      await this.jobQueueService.clearRepeatableSchedule(name);
    }

    return { message: `Configuration saved for ${meta.displayName}` };
  }

  @Post('integrations/:name/test')
  async testIntegrationConnection(@Param('name') name: string) {
    const meta = getIntegrationMeta(name);
    if (!meta || !meta.testable) {
      return { success: false, error: 'Integration does not support connection testing' };
    }

    const { config } = await this.integrationConfigService.resolveConfig(name);
    if (!config) {
      return { success: false, error: 'No configuration found' };
    }

    try {
      await this.testConnection(name, config);
      return { success: true, message: `Successfully connected to ${meta.displayName}` };
    } catch (err) {
      return { success: false, error: (err as Error).message };
    }
  }

  private async testConnection(name: string, config: Record<string, string>): Promise<void> {
    switch (name) {
      case 'stripe-enrichment': {
        // Minimal Stripe API call to verify key
        const res = await fetch('https://api.stripe.com/v1/balance', {
          headers: { Authorization: `Bearer ${config.secretKey}` },
        });
        if (!res.ok) throw new Error(`Stripe API returned ${res.status}`);
        break;
      }
      case 'fireflies': {
        const res = await fetch('https://api.fireflies.ai/graphql', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${config.apiKey}`,
          },
          body: JSON.stringify({ query: '{ user { email } }' }),
        });
        if (!res.ok) throw new Error(`Fireflies API returned ${res.status}`);
        break;
      }
      case 'customerio': {
        const auth = Buffer.from(`${config.siteId}:${config.apiKey}`).toString('base64');
        const res = await fetch('https://track.customer.io/auth', {
          headers: { Authorization: `Basic ${auth}` },
        });
        if (!res.ok) throw new Error(`Customer.io returned ${res.status}`);
        break;
      }
      case 'stape-sgtm': {
        const domain = config.sgtmDomain.replace(/\/$/, '');
        const res = await fetch(`${domain}/healthy`);
        if (!res.ok) throw new Error(`Stape sGTM returned ${res.status}`);
        break;
      }
      case 'ai-enrichment': {
        const res = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': config.anthropicApiKey,
            'anthropic-version': '2023-06-01',
          },
          body: JSON.stringify({
            model: 'claude-haiku-4-5-20251001',
            max_tokens: 1,
            messages: [{ role: 'user', content: 'ping' }],
          }),
        });
        if (!res.ok) throw new Error(`Anthropic API returned ${res.status}`);
        break;
      }
      case 'license-db': {
        // We can't easily test SQL Server from here without mssql,
        // but verify required fields are present
        if (!config.server || !config.user || !config.password) {
          throw new Error('Missing required database credentials');
        }
        break;
      }
      default:
        throw new Error('Connection test not supported for this integration');
    }
  }

  @Post('integrations/:name/trigger')
  async triggerIntegration(@Param('name') name: string) {
    const meta = getIntegrationMeta(name);
    if (!meta) {
      return { error: `Unknown integration: ${name}` };
    }
    if (!meta.syncable) {
      return { error: `${meta.displayName} does not support syncing` };
    }

    // Webhook-only integrations don't need stored config to sync
    if (meta.type !== 'webhook-only') {
      const { config } = await this.integrationConfigService.resolveConfig(name);
      if (!config) {
        return { error: `${meta.displayName} is not configured. Add credentials first.` };
      }
    }

    await this.jobQueueService.triggerSync(name);
    return { message: `Sync triggered for ${meta.displayName}` };
  }

  @Post('integrations/:name/retry-failed')
  async retryFailedJobs(@Param('name') name: string) {
    const queueName = this.jobQueueService.getQueueNameForIntegration(name);
    const count = await this.jobQueueService.retryAllFailed(queueName);

    return { message: `Retried ${count} failed jobs for ${name}` };
  }

  // --- Jobs ---

  @Get('jobs')
  async getJobsSummary() {
    return this.jobQueueService.getQueueSummary();
  }

  @Get('jobs/:queue')
  async getQueueJobs(
    @Param('queue') queue: string,
    @Query('status') status = 'waiting',
    @Query('page') page = '0',
    @Query('limit') limit = '50',
  ) {
    return this.jobQueueService.getJobs(
      queue,
      status,
      parseInt(page, 10),
      parseInt(limit, 10),
    );
  }

  @Get('jobs/:queue/:jobId')
  async getJobDetail(
    @Param('queue') queue: string,
    @Param('jobId') jobId: string,
  ) {
    return this.jobQueueService.getJobDetail(queue, jobId);
  }

  @Post('jobs/:queue/:jobId/retry')
  async retryJob(
    @Param('queue') queue: string,
    @Param('jobId') jobId: string,
  ) {
    await this.jobQueueService.retryJob(queue, jobId);

    return { message: 'Job retried' };
  }

  @Delete('jobs/:queue/:jobId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeJob(
    @Param('queue') queue: string,
    @Param('jobId') jobId: string,
  ) {
    await this.jobQueueService.removeJob(queue, jobId);
  }

  @Post('jobs/:queue/clean')
  async cleanQueue(
    @Param('queue') queue: string,
    @Body() body: { olderThanHours?: number; status?: 'completed' | 'failed' },
  ) {
    const olderThanMs = (body.olderThanHours || 24) * 60 * 60 * 1000;
    const status = body.status || 'completed';

    await this.jobQueueService.cleanQueue(queue, olderThanMs, status);

    return { message: `Cleaned ${status} jobs older than ${body.olderThanHours || 24}h` };
  }

  // --- Audit Log ---

  @Get('audit-log')
  async getAuditLog(
    @Query('source') source?: string,
    @Query('entityType') entityType?: string,
    @Query('entityId') entityId?: string,
    @Query('action') action?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('page') page = '0',
    @Query('limit') limit = '50',
  ) {
    return this.auditLogService.findFiltered({
      source,
      entityType,
      entityId,
      action,
      fromDate: from ? new Date(from) : undefined,
      toDate: to ? new Date(to) : undefined,
      page: parseInt(page, 10),
      limit: parseInt(limit, 10),
    });
  }

  // --- Forms ---

  @Get('forms')
  async getForms() {
    return this.formConfigService.findAll();
  }

  @Post('forms')
  async createForm(
    @Body() body: {
      formName: string;
      displayName?: string;
      lifecycleStage?: string;
      customerIoEvent?: string;
      createOpportunity?: boolean;
      opportunityPipeline?: string;
      notifyOwner?: boolean;
    },
  ) {
    return this.formConfigService.create(body);
  }

  @Patch('forms/:id')
  async updateForm(
    @Param('id') id: string,
    @Body() body: Partial<{
      formName: string;
      displayName: string;
      lifecycleStage: string;
      customerIoEvent: string;
      createOpportunity: boolean;
      opportunityPipeline: string;
      notifyOwner: boolean;
      isActive: boolean;
    }>,
  ) {
    return this.formConfigService.update(id, body);
  }

  @Delete('forms/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteForm(@Param('id') id: string) {
    await this.formConfigService.remove(id);
  }

  // --- Tracking ---

  @Get('tracking/stats')
  async getTrackingStats(@Query('range') range = '30d') {
    const fromDate = this.parseRange(range);
    const [stats, topSources] = await Promise.all([
      this.trackingStats.getSummaryStats(fromDate),
      this.trackingStats.getTopSources(fromDate),
    ]);
    return { stats, topSources };
  }

  @Get('tracking/sessions')
  async getTrackingSessions(
    @Query('range') range = '30d',
    @Query('page') page = '0',
    @Query('limit') limit = '50',
  ) {
    const fromDate = this.parseRange(range);
    return this.trackingStats.getRecentSessions(
      fromDate,
      parseInt(page, 10),
      parseInt(limit, 10),
    );
  }

  @Get('tracking/visitors/:visitorId')
  async getVisitorDetail(@Param('visitorId') visitorId: string) {
    const detail = await this.trackingStats.getVisitorDetail(visitorId);
    if (!detail) {
      return { error: 'Visitor not found' };
    }
    return detail;
  }

  @Get('tracking/sessions/:sessionId')
  async getSessionDetail(@Param('sessionId') sessionId: string) {
    const detail = await this.trackingStats.getSessionDetail(sessionId);
    if (!detail) {
      return { error: 'Session not found' };
    }
    return detail;
  }

  @Post('tracking/sync-to-twenty')
  async syncSessionsToTwenty() {
    const synced = await this.webSessionSync.syncPendingSessions();
    return { message: `Synced ${synced} sessions to Twenty CRM` };
  }

  private parseRange(range: string): Date {
    const now = new Date();
    switch (range) {
      case '7d': return new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
      case '90d': return new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
      case '30d':
      default: return new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    }
  }

  // --- Customer.io ---

  @Get('customerio/stats')
  async getCustomerioStats() {
    const [syncStatus, trackingSyncStatus, auditCounts, sessionsSynced, emailMetricsAgg] = await Promise.all([
      this.syncStatusService.getByName('customerio-daily-sync'),
      this.syncStatusService.getByName('customerio-tracking-sync'),
      this.auditLogService.findFiltered({ source: 'customerio', page: 0, limit: 1000 }),
      this.dataSource.query(
        `SELECT COUNT(*)::int as count FROM "trh_tracking_sessions" WHERE synced_to_customerio = true`,
      ),
      this.dataSource.query(
        `SELECT
           COALESCE(SUM(emails_sent), 0)::int as total_sent,
           COALESCE(SUM(emails_opened), 0)::int as total_opened,
           COALESCE(SUM(emails_clicked), 0)::int as total_clicked,
           COUNT(*)::int as persons_with_activity
         FROM "trh_customerio_email_metrics"`,
      ).catch(() => [{ total_sent: 0, total_opened: 0, total_clicked: 0, persons_with_activity: 0 }]),
    ]);

    const events = auditCounts?.data || [];
    const personsSynced = events.filter((e: any) =>
      e.action === 'daily-sync' || e.action === 'full-sync',
    ).reduce((sum: number, e: any) => sum + ((e.changes as any)?.synced || 0), 0);
    const lifecycleChanges = events.filter((e: any) =>
      e.action === 'customerio-lifecycle-change',
    ).length;
    const webhooksReceived = events.filter((e: any) =>
      e.action === 'customerio-email-activity',
    ).length;

    const emailAgg = emailMetricsAgg?.[0] || {};
    const totalSent = emailAgg.total_sent || 0;
    const totalOpened = emailAgg.total_opened || 0;
    const totalClicked = emailAgg.total_clicked || 0;

    return {
      personsSynced,
      eventsTracked: lifecycleChanges,
      webhooksReceived,
      trackingSessionsSynced: sessionsSynced?.[0]?.count || 0,
      lastSyncTime: syncStatus?.lastSyncAt || null,
      lastSyncStatus: syncStatus?.isHealthy ? 'healthy' : (syncStatus?.lastError ? 'error' : 'never'),
      lastTrackingSyncTime: trackingSyncStatus?.lastSyncAt || null,
      emailMetrics: {
        totalSent,
        totalOpened,
        totalClicked,
        openRate: totalSent > 0 ? Math.round((totalOpened / totalSent) * 1000) / 10 : 0,
        clickRate: totalOpened > 0 ? Math.round((totalClicked / totalOpened) * 1000) / 10 : 0,
        personsWithActivity: emailAgg.persons_with_activity || 0,
      },
    };
  }

  @Get('customerio/activity')
  async getCustomerioActivity(
    @Query('page') page = '0',
    @Query('limit') limit = '20',
  ) {
    return this.auditLogService.findFiltered({
      source: 'customerio',
      page: parseInt(page, 10),
      limit: parseInt(limit, 10),
    });
  }

  @Post('customerio/sync')
  async triggerCustomerioSync() {
    await this.cioSyncQueue.add('manual-sync', {});
    return { message: 'Customer.io daily sync triggered' };
  }

  @Post('customerio/sync-tracking')
  async triggerCustomerioTrackingSync() {
    await this.cioTrackingSyncQueue.add('sync-pending', {});
    return { message: 'Customer.io tracking session sync triggered' };
  }

  @Post('customerio/full-sync')
  async triggerCustomerioFullSync() {
    await this.cioSyncQueue.add('full-sync', { fullSync: true });
    return { message: 'Customer.io full sync triggered — syncing all persons' };
  }

  // --- Auth info ---

  @Get('me')
  getMe(@Req() request: Request) {
    return request.adminUser;
  }
}
