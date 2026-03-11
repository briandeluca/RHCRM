import { registerAs } from '@nestjs/config';

export const envConfig = registerAs('env', () => ({
  // App secret for encryption (integration config credentials)
  appSecret: process.env.APP_SECRET || '',

  // Sidecar's own Postgres (same as Twenty's DB, different schema/tables)
  databaseUrl: process.env.DATABASE_URL || 'postgres://postgres:postgres@db:5432/default',

  // Redis for BullMQ
  redisUrl: process.env.REDIS_URL || 'redis://redis:6379',

  // License Manager SQL Server connection
  licenseDbServer: process.env.LICENSE_DB_SERVER || 'reportinghubdemo.database.windows.net',
  licenseDbPort: parseInt(process.env.LICENSE_DB_PORT || '1433', 10),
  licenseDbDatabase: process.env.LICENSE_DB_DATABASE || 'ReportingHubDemo',
  licenseDbUser: process.env.LICENSE_DB_USER || '',
  licenseDbPassword: process.env.LICENSE_DB_PASSWORD || '',

  // Twenty CRM API
  twentyApiUrl: process.env.TWENTY_API_URL || 'http://server:3000',
  twentyApiKey: process.env.TWENTY_API_KEY || '',

  // Sync interval in ms (default 15 minutes)
  licenseSyncIntervalMs: parseInt(process.env.LICENSE_SYNC_INTERVAL_MS || '900000', 10),

  // Stripe
  stripeSecretKey: process.env.STRIPE_SECRET_KEY || '',
  stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET || '',

  // Fireflies
  firefliesApiKey: process.env.FIREFLIES_API_KEY || '',

  // Customer.io
  customerioSiteId: process.env.CUSTOMERIO_SITE_ID || '',
  customerioApiKey: process.env.CUSTOMERIO_API_KEY || '',

  // Stape sGTM
  stapeSgtmDomain: process.env.STAPE_SGTM_DOMAIN || '',

  // Anthropic (AI Enrichment)
  anthropicApiKey: process.env.ANTHROPIC_API_KEY || '',

  // Google Tag Manager (client-side tracking)
  gtmContainerId: process.env.GTM_CONTAINER_ID || '',
}));
