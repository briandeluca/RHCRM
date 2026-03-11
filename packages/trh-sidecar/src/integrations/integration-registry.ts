/**
 * Static registry of all TRH Sidecar integrations.
 * Defines metadata, field schemas, and connection types.
 */

export interface IntegrationField {
  key: string;
  label: string;
  type: 'text' | 'password' | 'url' | 'number' | 'select';
  required: boolean;
  placeholder?: string;
  helpText?: string;
  options?: Array<{ value: string; label: string }>;
}

export interface IntegrationMeta {
  name: string;
  displayName: string;
  description: string;
  type: 'api-key' | 'webhook-only' | 'database' | 'script-config';
  fields: IntegrationField[];
  testable: boolean;
  syncable: boolean; // Has a BullMQ job queue for scheduled/triggered syncs
  webhookPath?: string; // For webhook-only integrations
}

export const INTEGRATION_REGISTRY: Record<string, IntegrationMeta> = {
  'stripe-enrichment': {
    name: 'stripe-enrichment',
    displayName: 'Stripe',
    description: 'Payment data enrichment and subscription sync',
    type: 'api-key',
    testable: true,
    syncable: true,
    fields: [
      {
        key: 'secretKey',
        label: 'Secret Key',
        type: 'password',
        required: true,
        placeholder: 'sk_live_...',
        helpText: 'Stripe secret key from Dashboard → Developers → API keys',
      },
      {
        key: 'webhookSecret',
        label: 'Webhook Signing Secret',
        type: 'password',
        required: false,
        placeholder: 'whsec_...',
        helpText: 'Optional: signing secret for verifying Stripe webhook events',
      },
    ],
  },

  'fireflies': {
    name: 'fireflies',
    displayName: 'Fireflies.ai',
    description: 'Meeting transcription and call intelligence',
    type: 'api-key',
    testable: true,
    syncable: true,
    fields: [
      {
        key: 'apiKey',
        label: 'API Key',
        type: 'password',
        required: true,
        placeholder: 'ff-...',
        helpText: 'Fireflies API key from Settings → Integrations → API',
      },
      {
        key: 'titleFilter',
        label: 'Title Filter',
        type: 'text',
        required: false,
        placeholder: 'e.g. Reporting Hub, Onboarding, Support',
        helpText: 'Comma-separated list of keywords — syncs meetings whose title contains any of these (leave blank to sync all)',
      },
      {
        key: 'syncSchedule',
        label: 'Sync Schedule',
        type: 'select',
        required: false,
        helpText: 'How often to automatically sync new transcripts',
        options: [
          { value: 'manual', label: 'Manual only' },
          { value: 'every-30m', label: 'Every 30 minutes' },
          { value: 'hourly', label: 'Every hour' },
          { value: 'every-6h', label: 'Every 6 hours' },
          { value: 'daily', label: 'Once daily (2:00 AM)' },
        ],
      },
    ],
  },

  'customerio': {
    name: 'customerio',
    displayName: 'Customer.io',
    description: 'Marketing automation and customer messaging',
    type: 'api-key',
    testable: true,
    syncable: true,
    fields: [
      {
        key: 'siteId',
        label: 'Site ID',
        type: 'text',
        required: true,
        placeholder: 'e.g. abc123def456',
        helpText: 'Customer.io Site ID from Settings → API Credentials',
      },
      {
        key: 'apiKey',
        label: 'API Key',
        type: 'password',
        required: true,
        placeholder: '',
        helpText: 'Customer.io Tracking API Key',
      },
    ],
  },

  'stape-sgtm': {
    name: 'stape-sgtm',
    displayName: 'Stape (Server-side GTM)',
    description: 'Server-side Google Tag Manager for offline conversion tracking',
    type: 'api-key',
    testable: true,
    syncable: false,
    fields: [
      {
        key: 'sgtmDomain',
        label: 'sGTM Domain',
        type: 'url',
        required: true,
        placeholder: 'https://sgtm.example.com',
        helpText: 'Your Stape server-side GTM container domain',
      },
    ],
  },

  'ai-enrichment': {
    name: 'ai-enrichment',
    displayName: 'AI Enrichment (Claude)',
    description: 'AI-powered contact and company enrichment via Anthropic Claude',
    type: 'api-key',
    testable: true,
    syncable: true,
    fields: [
      {
        key: 'anthropicApiKey',
        label: 'Anthropic API Key',
        type: 'password',
        required: true,
        placeholder: 'sk-ant-...',
        helpText: 'Anthropic API key from console.anthropic.com',
      },
    ],
  },

  'license-db': {
    name: 'license-db',
    displayName: 'License Database',
    description: 'Azure SQL Server license data sync',
    type: 'database',
    testable: true,
    syncable: true,
    fields: [
      {
        key: 'server',
        label: 'Server',
        type: 'text',
        required: true,
        placeholder: 'yourserver.database.windows.net',
      },
      {
        key: 'port',
        label: 'Port',
        type: 'number',
        required: true,
        placeholder: '1433',
      },
      {
        key: 'database',
        label: 'Database',
        type: 'text',
        required: true,
        placeholder: 'ReportingHubDemo',
      },
      {
        key: 'user',
        label: 'Username',
        type: 'text',
        required: true,
        placeholder: '',
      },
      {
        key: 'password',
        label: 'Password',
        type: 'password',
        required: true,
        placeholder: '',
      },
    ],
  },

  'gtm-tracking': {
    name: 'gtm-tracking',
    displayName: 'Google Tag Manager',
    description: 'Client-side tracking and attribution via GTM',
    type: 'script-config',
    testable: false,
    syncable: false,
    fields: [
      {
        key: 'containerId',
        label: 'GTM Container ID',
        type: 'text',
        required: true,
        placeholder: 'GTM-XXXXXXX',
        helpText: 'Google Tag Manager container ID',
      },
    ],
  },

  'rb2b': {
    name: 'rb2b',
    displayName: 'RB2B',
    description: 'Website visitor identification via webhook',
    type: 'webhook-only',
    testable: false,
    syncable: true,
    webhookPath: '/webhooks/rb2b',
    fields: [],
  },

  'webflow': {
    name: 'webflow',
    displayName: 'Webflow',
    description: 'Form submissions via webhook',
    type: 'webhook-only',
    testable: false,
    syncable: true,
    webhookPath: '/webhooks/webflow',
    fields: [],
  },

  'calendly': {
    name: 'calendly',
    displayName: 'Calendly',
    description: 'Booking and scheduling via webhook',
    type: 'api-key',
    testable: true,
    syncable: true,
    webhookPath: '/webhooks/calendly',
    fields: [
      { key: 'apiKey', label: 'Personal Access Token', type: 'password', required: true },
      { key: 'signingKey', label: 'Webhook Signing Key', type: 'password', required: false },
    ],
  },
};

export function getIntegrationMeta(name: string): IntegrationMeta | undefined {
  return INTEGRATION_REGISTRY[name];
}

export function getAllIntegrations(): IntegrationMeta[] {
  return Object.values(INTEGRATION_REGISTRY);
}
