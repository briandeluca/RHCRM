import { Injectable, Logger, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as sql from 'mssql';
import { TwentyApiService } from '../../twenty-api/twenty-api.service';
import { AuditLogService } from '../audit-log/audit-log.service';
import { SyncStatusService } from '../sync-status/sync-status.service';
import { IntegrationConfigService } from '../../admin/integration-config.service';

const INTEGRATION_NAME = 'license-db';

// Matches the JOIN query across Organizations + LicensesList + Subscriptions
interface OrgLicenseRow {
  OrganizationsId: number;
  OrganizationDisplayName: string | null;
  OrganizationsName: string | null;
  OrganizationsActive: boolean;
  QueryId: string | null;
  DomainName: string | null;
  License: string | null;
  DateExpiers: Date | null;
  NumberOfSeats: number | null;
  AdminSeats: string | null;
  ContentAdminSeats: string | null;
  // LicensesList fields
  LicenseName: string | null;
  IsActive: boolean;
  FeaturesCount: number | null;
  Hosts: number | null;
  Sources: number | null;
  Bots: number | null;
  Tenants: number | null;
  ApplicationAdmins: number | null;
  LicenseContentAdmins: number | null;
  // Subscription fields
  SubscriptionName: string | null;
  SubscriptionType: string | null;
  PaymentMonthly: number | null;
  PaymentAnnual: number | null;
}

@Injectable()
export class LicenseDbService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(LicenseDbService.name);
  private pool: sql.ConnectionPool | null = null;

  constructor(
    private config: ConfigService,
    private twentyApi: TwentyApiService,
    private auditLog: AuditLogService,
    private syncStatus: SyncStatusService,
    private integrationConfig: IntegrationConfigService,
  ) {}

  async onModuleInit(): Promise<void> {
    await this.connect();
  }

  async onModuleDestroy(): Promise<void> {
    if (this.pool) {
      await this.pool.close();
      this.pool = null;
    }
  }

  private async connect(): Promise<sql.ConnectionPool> {
    if (this.pool?.connected) return this.pool;

    const { config: resolved, source } = await this.integrationConfig.resolveConfig('license-db');
    if (!resolved) {
      throw new Error('License DB not configured — missing credentials');
    }

    const poolConfig: sql.config = {
      server: resolved.server,
      port: parseInt(resolved.port, 10) || 1433,
      database: resolved.database,
      user: resolved.user,
      password: resolved.password,
      options: {
        encrypt: true,
        trustServerCertificate: false,
      },
      connectionTimeout: 30000,
      requestTimeout: 30000,
    };

    this.pool = new sql.ConnectionPool(poolConfig);
    await this.pool.connect();
    this.logger.log(`Connected to License DB (config from ${source})`);
    return this.pool;
  }

  async runSync(): Promise<{ created: number; updated: number; errors: number }> {
    const stats = { created: 0, updated: 0, errors: 0 };

    try {
      const pool = await this.connect();
      const result = await pool.request().query<OrgLicenseRow>(`
        SELECT
          o.OrganizationsId,
          o.OrganizationDisplayName,
          o.OrganizationsName,
          o.OrganizationsActive,
          CAST(o.QueryId AS NVARCHAR(36)) AS QueryId,
          o.DomainName,
          o.License,
          o.DateExpiers,
          o.NumberOfSeats,
          o.AdminSeats,
          o.ContentAdminSeats,
          l.Name            AS LicenseName,
          l.IsActive,
          l.FeaturesCount,
          l.Hosts,
          l.Sources,
          l.Bots,
          l.Tenants,
          l.ApplicationAdmins,
          l.ContentAdmins   AS LicenseContentAdmins,
          s.Name            AS SubscriptionName,
          s.SubscriptionType,
          s.PaymentMonthly,
          s.PaymentAnnual
        FROM dbo.Organizations o
        LEFT JOIN dbo.LicensesList l
          ON l.OrganisationsId = o.OrganizationsId AND l.IsActive = 1
        LEFT JOIN dbo.Subscriptions s
          ON s.SubsccriptionId = l.SubscriptionId
        WHERE o.OrganizationsActive = 1
      `);

      const rows = result.recordset;
      this.logger.log(`Fetched ${rows.length} active organizations from License DB`);

      for (const row of rows) {
        try {
          await this.upsertCompany(row, stats);
        } catch (err) {
          stats.errors++;
          const orgName = row.OrganizationDisplayName || row.OrganizationsId;
          this.logger.error(`Failed to sync org ${orgName}: ${err}`);
        }
      }

      await this.syncStatus.markSuccess(INTEGRATION_NAME);
      this.logger.log(
        `Sync complete: ${stats.created} created, ${stats.updated} updated, ${stats.errors} errors`,
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      await this.syncStatus.markError(INTEGRATION_NAME, message);
      this.logger.error(`License sync failed: ${message}`);
      throw err;
    }

    return stats;
  }

  private async upsertCompany(
    row: OrgLicenseRow,
    stats: { created: number; updated: number; errors: number },
  ): Promise<void> {
    // Populate the canonical 'domain' matching field from License DB DomainName
    const rawDomain = (row.DomainName || '').toLowerCase().trim();
    const cleanDomain = rawDomain.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '');

    const companyData: Record<string, unknown> = {
      // Core org fields → Twenty company custom fields
      trhOrgId: String(row.OrganizationsId),
      trhQueryId: row.QueryId || '',
      trhDomainName: row.DomainName || '',
      // Canonical domain for cross-system matching
      domain: cleanDomain || '',
      trhLicenseType: row.License || '',
      trhDateExpires: row.DateExpiers ? row.DateExpiers.toISOString() : '',
      trhNumberOfSeats: row.NumberOfSeats ?? 0,
      trhAdminSeats: row.AdminSeats || '0',
      trhContentAdminSeats: row.ContentAdminSeats || '0',
      // License details
      trhLicenseName: row.LicenseName || '',
      trhFeaturesCount: row.FeaturesCount ?? 0,
      trhHosts: row.Hosts ?? 0,
      trhSources: row.Sources ?? 0,
      trhBots: row.Bots ?? 0,
      trhTenants: row.Tenants ?? 0,
      trhApplicationAdmins: row.ApplicationAdmins ?? 0,
      // Subscription details
      trhSubscriptionTier: row.SubscriptionName || '',
      trhSubscriptionType: row.SubscriptionType || '',
      trhPaymentMonthly: row.PaymentMonthly ?? 0,
      trhPaymentAnnual: row.PaymentAnnual ?? 0,
    };

    // Use QueryId as the unique identifier to find/match companies
    const queryId = row.QueryId || '';
    const orgId = String(row.OrganizationsId);

    // Try to find existing company by trhOrgId first, then by trhQueryId
    let existing = await this.twentyApi.findCompanyByField('trhOrgId', orgId);
    if (!existing && queryId) {
      existing = await this.twentyApi.findCompanyByField('trhQueryId', queryId);
    }

    const displayName = row.OrganizationDisplayName || row.OrganizationsName || `Org ${orgId}`;

    if (existing) {
      await this.twentyApi.updateCompany(existing.id, companyData);
      await this.auditLog.log(
        'company',
        existing.id,
        'update',
        INTEGRATION_NAME,
        companyData,
      );
      stats.updated++;
    } else {
      const created = await this.twentyApi.createCompany({
        name: displayName,
        ...companyData,
      });
      await this.auditLog.log(
        'company',
        created.id,
        'create',
        INTEGRATION_NAME,
        companyData,
      );
      stats.created++;
    }
  }
}
