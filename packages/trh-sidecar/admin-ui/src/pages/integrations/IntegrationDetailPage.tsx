import { useState, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronLeft, Copy, Check } from 'lucide-react';
import {
  fetchIntegrationDetail,
  triggerIntegration,
  retryFailedIntegration,
  saveIntegrationConfig,
  testIntegrationConnection,
  fetchQueueCounts,
} from '@/lib/api-client';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { TimeAgo } from '@/components/shared/TimeAgo';
import { DataTable } from '@/components/shared/DataTable';
import { Loader2 } from 'lucide-react';

// Maps integration name → BullMQ queue name for sync status polling
const QUEUE_MAP: Record<string, string> = {
  'stripe-enrichment': 'trh-stripe-sync',
  rb2b: 'trh-rb2b-sync',
  calendly: 'trh-calendly-sync',
  fireflies: 'trh-fireflies-sync',
  webflow: 'trh-webflow-sync',
  customerio: 'trh-customerio-sync',
  'license-db': 'trh-license-db-sync',
  'ai-enrichment': 'trh-ai-enrichment',
};

interface SyncStatusRecord {
  id: string;
  integrationName: string;
  isHealthy: boolean;
  lastSyncAt?: string;
  lastSuccessAt?: string;
  lastError?: string;
  updatedAt?: string;
}

interface RecentEvent {
  id: string;
  timestamp?: string;
  createdAt?: string;
  action: string;
  entityType: string;
  entityId: string;
  changes?: Record<string, unknown>;
  status?: string;
  source?: string;
}

interface FieldDef {
  key: string;
  label: string;
  type: 'text' | 'password' | 'url' | 'number' | 'select';
  required: boolean;
  placeholder?: string;
  helpText?: string;
  options?: Array<{ value: string; label: string }>;
}

interface RegistryMeta {
  name: string;
  displayName: string;
  description: string;
  type: 'api-key' | 'webhook-only' | 'database' | 'script-config';
  fields: FieldDef[];
  testable: boolean;
  syncable: boolean;
  webhookPath?: string;
}

interface IntegrationDetailData {
  status: SyncStatusRecord | null;
  recentEvents: RecentEvent[];
  registry: RegistryMeta | null;
  config: Record<string, string> | null;
  configSource: 'db' | 'env' | null;
  isEnabled: boolean;
}

export function IntegrationDetailPage() {
  const { name } = useParams<{ name: string }>();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [successMessage, setSuccessMessage] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [formValues, setFormValues] = useState<Record<string, string>>({});
  const [isEnabled, setIsEnabled] = useState(true);
  const [showPasswords, setShowPasswords] = useState<Record<string, boolean>>({});
  const [copied, setCopied] = useState(false);
  const [savedValues, setSavedValues] = useState<Record<string, string>>({});
  const [savedEnabled, setSavedEnabled] = useState(true);
  const [justSaved, setJustSaved] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);
  const [syncJobCount, setSyncJobCount] = useState(0);

  // Poll queue for active/waiting jobs while syncing
  useEffect(() => {
    if (!isSyncing || !name) return;
    const queueName = QUEUE_MAP[name];
    if (!queueName) return;

    const poll = async () => {
      try {
        const [activeRes, waitingRes] = await Promise.all([
          fetchQueueCounts(queueName, 'active'),
          fetchQueueCounts(queueName, 'waiting'),
        ]);
        const total = (activeRes.total || 0) + (waitingRes.total || 0);
        setSyncJobCount(total);
        if (total === 0) {
          setIsSyncing(false);
          queryClient.invalidateQueries({ queryKey: ['integration', name] });
        }
      } catch {
        // Polling failure is not critical
      }
    };

    poll(); // Check immediately
    const interval = setInterval(poll, 3000);
    return () => clearInterval(interval);
  }, [isSyncing, name, queryClient]);

  if (!name) {
    return <div className="text-red-600">Integration name not found</div>;
  }

  const { data, isLoading, error } = useQuery({
    queryKey: ['integration', name],
    queryFn: () => fetchIntegrationDetail(name) as Promise<IntegrationDetailData>,
  });

  // Initialize form values from fetched config (only once on first load)
  const [initialized, setInitialized] = useState(false);
  useEffect(() => {
    if (data && !initialized) {
      if (data.config) {
        setFormValues(data.config);
        setSavedValues(data.config);
      }
      setIsEnabled(true);
      setSavedEnabled(true);
      setInitialized(true);
    }
  }, [data, initialized]);

  const syncMutation = useMutation({
    mutationFn: () => triggerIntegration(name),
    onSuccess: (response) => {
      if (response.error) {
        showError(response.error);
      } else {
        showSuccess(response.message || 'Sync triggered');
        setIsSyncing(true);
        setSyncJobCount(1);
      }
    },
    onError: (err) => {
      showError(`Failed to trigger sync: ${err instanceof Error ? err.message : 'Unknown error'}`);
    },
  });

  const retryMutation = useMutation({
    mutationFn: () => retryFailedIntegration(name),
    onSuccess: (response) => {
      showSuccess(response.message || 'Retry initiated successfully');
      setTimeout(() => {
        queryClient.invalidateQueries({ queryKey: ['integration', name] });
      }, 3000);
    },
    onError: (err) => {
      showError(`Failed to retry: ${err instanceof Error ? err.message : 'Unknown error'}`);
    },
  });

  const saveMutation = useMutation({
    mutationFn: () => saveIntegrationConfig(name, formValues, isEnabled),
    onSuccess: (response) => {
      if (response.error) {
        showError(response.error);
      } else {
        setSavedValues({ ...formValues });
        setSavedEnabled(isEnabled);
        setJustSaved(true);
        setTimeout(() => setJustSaved(false), 3000);
        showSuccess(response.message || 'Configuration saved');
        queryClient.invalidateQueries({ queryKey: ['integration', name] });
        queryClient.invalidateQueries({ queryKey: ['integrations'] });
      }
    },
    onError: (err) => {
      showError(`Failed to save: ${err instanceof Error ? err.message : 'Unknown error'}`);
    },
  });

  const testMutation = useMutation({
    mutationFn: () => testIntegrationConnection(name),
    onSuccess: (response) => {
      if (response.success) {
        showSuccess(response.message || 'Connection test passed');
      } else {
        showError(response.error || 'Connection test failed');
      }
    },
    onError: (err) => {
      showError(`Test failed: ${err instanceof Error ? err.message : 'Unknown error'}`);
    },
  });

  function showSuccess(msg: string) {
    setSuccessMessage(msg);
    setErrorMessage('');
    setTimeout(() => setSuccessMessage(''), 4000);
  }

  function showError(msg: string) {
    setErrorMessage(msg);
    setSuccessMessage('');
    setTimeout(() => setErrorMessage(''), 5000);
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-8">
        <span className="text-gray-500">Loading integration details...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">
        Failed to load integration details. Please try again.
      </div>
    );
  }

  if (!data) {
    return <div className="text-gray-500">No integration data available</div>;
  }

  const { status, recentEvents, registry, configSource } = data;
  const healthStatus = status
    ? status.isHealthy ? 'healthy' : 'unhealthy'
    : 'unknown';

  const displayName = registry?.displayName || name;
  const isConnected = !!configSource;
  const isDirty = JSON.stringify(formValues) !== JSON.stringify(savedValues) || isEnabled !== savedEnabled;

  const webhookUrl = registry?.webhookPath
    ? `${window.location.origin}${registry.webhookPath}`
    : null;

  function copyWebhookUrl() {
    if (webhookUrl) {
      navigator.clipboard.writeText(webhookUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  }

  return (
    <div className="space-y-6">
      {/* Back Button and Header */}
      <div className="flex items-center gap-4">
        <button
          onClick={() => navigate('/integrations')}
          className="flex items-center gap-2 text-blue-600 hover:text-blue-700"
        >
          <ChevronLeft className="h-5 w-5" />
          Back to Integrations
        </button>
      </div>

      {/* Title and Status */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">{displayName}</h1>
          {registry?.description && (
            <p className="mt-1 text-sm text-gray-500">{registry.description}</p>
          )}
          {registry?.syncable && status && (
            <div className="mt-2 flex items-center gap-3">
              <StatusBadge status={healthStatus} />
              {status.lastSyncAt && (
                <span className="text-sm text-gray-600">
                  Last sync: <TimeAgo date={status.lastSyncAt} />
                </span>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Messages */}
      {successMessage && (
        <div className="rounded-lg border border-green-200 bg-green-50 p-4 text-green-800">
          {successMessage}
        </div>
      )}
      {errorMessage && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">
          {errorMessage}
        </div>
      )}

      {/* Connection Settings */}
      {registry && (
        <div className="rounded-lg border border-gray-200 bg-white p-6">
          <div className="mb-4 flex items-center justify-between">
            <h2 className="text-lg font-semibold text-gray-900">Connection Settings</h2>
            {configSource === 'env' && (
              <span className="rounded-full bg-blue-50 px-3 py-1 text-xs font-medium text-blue-700">
                Configured via environment variable
              </span>
            )}
            {configSource === 'db' && (
              <span className="rounded-full bg-green-50 px-3 py-1 text-xs font-medium text-green-700">
                Configured via admin panel
              </span>
            )}
          </div>

          {/* Webhook-only: just show the URL */}
          {registry.type === 'webhook-only' && webhookUrl && (
            <div className="space-y-3">
              <p className="text-sm text-gray-600">
                This integration receives data via webhook. Configure the following URL in{' '}
                <strong>{displayName}</strong> to send events to TRH:
              </p>
              <div className="flex items-center gap-2">
                <code className="flex-1 rounded-lg bg-gray-100 px-4 py-2.5 text-sm text-gray-800">
                  {webhookUrl}
                </code>
                <button
                  onClick={copyWebhookUrl}
                  className="rounded-lg border border-gray-300 p-2.5 text-gray-600 hover:bg-gray-50"
                  title="Copy webhook URL"
                >
                  {copied ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4" />}
                </button>
              </div>
            </div>
          )}

          {/* api-key / database / script-config: show form */}
          {registry.type !== 'webhook-only' && registry.fields.length > 0 && (
            <div className="space-y-4">
              {/* Enable toggle */}
              <label className="flex items-center gap-3">
                <input
                  type="checkbox"
                  checked={isEnabled}
                  onChange={(e) => setIsEnabled(e.target.checked)}
                  className="h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
                />
                <span className="text-sm font-medium text-gray-700">Enable this integration</span>
              </label>

              {/* Fields */}
              {registry.fields.map((field) => (
                <div key={field.key}>
                  <label className="mb-1 block text-sm font-medium text-gray-700">
                    {field.label}
                    {field.required && <span className="ml-1 text-red-500">*</span>}
                  </label>
                  {field.type === 'select' ? (
                    <select
                      value={formValues[field.key] || field.options?.[0]?.value || ''}
                      onChange={(e) =>
                        setFormValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                      }
                      className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                    >
                      {field.options?.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  ) : (
                    <div className="flex items-center gap-2">
                      <input
                        type={
                          field.type === 'password' && !showPasswords[field.key]
                            ? 'password'
                            : field.type === 'number'
                              ? 'number'
                              : 'text'
                        }
                        value={formValues[field.key] || ''}
                        onChange={(e) =>
                          setFormValues((prev) => ({ ...prev, [field.key]: e.target.value }))
                        }
                        placeholder={field.placeholder}
                        className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
                      />
                      {field.type === 'password' && (
                        <button
                          type="button"
                          onClick={() =>
                            setShowPasswords((prev) => ({
                              ...prev,
                              [field.key]: !prev[field.key],
                            }))
                          }
                          className="rounded border border-gray-300 px-3 py-2 text-xs text-gray-600 hover:bg-gray-50"
                        >
                          {showPasswords[field.key] ? 'Hide' : 'Show'}
                        </button>
                      )}
                    </div>
                  )}
                  {field.helpText && (
                    <p className="mt-1 text-xs text-gray-500">{field.helpText}</p>
                  )}
                </div>
              ))}

              {/* Save + Test buttons */}
              <div className="flex gap-3 pt-2">
                <button
                  onClick={() => saveMutation.mutate()}
                  disabled={saveMutation.isPending || !isDirty}
                  className={`rounded-lg px-4 py-2 text-sm font-medium text-white disabled:cursor-not-allowed ${
                    justSaved
                      ? 'bg-green-600'
                      : 'bg-blue-600 hover:bg-blue-700 disabled:opacity-50'
                  }`}
                >
                  {saveMutation.isPending ? 'Saving...' : justSaved ? '\u2713 Saved' : 'Save Configuration'}
                </button>
                {registry.testable && (
                  <button
                    onClick={() => testMutation.mutate()}
                    disabled={testMutation.isPending}
                    className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
                  >
                    {testMutation.isPending ? 'Testing...' : 'Test Connection'}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Action Buttons — only for connected syncable integrations */}
      {registry?.syncable && (
        isConnected ? (
          <div className="space-y-3">
            <div className="flex gap-3">
              <button
                onClick={() => syncMutation.mutate()}
                disabled={syncMutation.isPending || isSyncing}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {syncMutation.isPending ? 'Syncing...' : isSyncing ? 'Sync in progress...' : 'Sync Now'}
              </button>
              {status && !status.isHealthy && (
                <button
                  onClick={() => retryMutation.mutate()}
                  disabled={retryMutation.isPending}
                  className="rounded-lg bg-yellow-600 px-4 py-2 text-sm font-medium text-white hover:bg-yellow-700 disabled:opacity-50"
                >
                  {retryMutation.isPending ? 'Retrying...' : 'Retry Failed'}
                </button>
              )}
            </div>
            {isSyncing && (
              <div className="flex items-center gap-3 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3">
                <Loader2 className="h-4 w-4 animate-spin text-blue-600" />
                <span className="text-sm text-blue-800">
                  Sync in progress{syncJobCount > 0 ? ` — ${syncJobCount} job${syncJobCount !== 1 ? 's' : ''} active` : ''}...
                </span>
              </div>
            )}
          </div>
        ) : registry.type !== 'webhook-only' ? (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">
            Configure and save credentials above to enable syncing.
          </div>
        ) : null
      )}

      {/* Status Details — only for connected syncable integrations */}
      {registry?.syncable && isConnected && (
        <div className="rounded-lg border border-gray-200 bg-white p-6">
          <h2 className="mb-4 text-lg font-semibold text-gray-900">Sync Status</h2>
          <div className="space-y-3">
            <div className="flex justify-between">
              <span className="text-sm font-medium text-gray-600">State</span>
              <span className="text-sm text-gray-900">{healthStatus}</span>
            </div>
            {status?.lastSuccessAt && (
              <div className="flex justify-between">
                <span className="text-sm font-medium text-gray-600">Last Success</span>
                <span className="text-sm text-gray-900"><TimeAgo date={status.lastSuccessAt} /></span>
              </div>
            )}
            {status?.lastError && (
              <div className="flex justify-between">
                <span className="text-sm font-medium text-gray-600">Last Error</span>
                <span className="max-w-xs text-right text-xs text-gray-600">{status.lastError}</span>
              </div>
            )}
            {!status && (
              <div className="text-sm text-gray-500">No sync history yet.</div>
            )}
          </div>
        </div>
      )}

      {/* Recent Events Table */}
      <div className="rounded-lg border border-gray-200 bg-white">
        <div className="border-b px-6 py-4">
          <h2 className="text-lg font-semibold text-gray-900">Recent Events</h2>
        </div>
        <DataTable<RecentEvent>
          columns={[
            {
              key: 'timestamp',
              label: 'Timestamp',
              render: (item) => (<TimeAgo date={item.timestamp || item.createdAt || ''} />),
            },
            {
              key: 'action',
              label: 'Action',
              render: (item) => (<span className="text-sm font-medium">{item.action}</span>),
            },
            {
              key: 'entityType',
              label: 'Entity Type',
              render: (item) => (<span className="text-sm">{item.entityType}</span>),
            },
            {
              key: 'entityId',
              label: 'Entity ID',
              render: (item) => (<span className="text-xs text-gray-600">{item.entityId}</span>),
            },
            {
              key: 'changes',
              label: 'Changes',
              render: (item) => {
                if (!item.changes) {
                  return <span className="text-gray-400">&mdash;</span>;
                }
                const json = JSON.stringify(item.changes);
                const truncated =
                  json.length > 50 ? `${json.substring(0, 50)}...` : json;
                return (
                  <span
                    className="cursor-help text-xs text-gray-600"
                    title={json}
                  >
                    {truncated}
                  </span>
                );
              },
            },
          ]}
          data={recentEvents}
          emptyMessage="No recent events"
        />
      </div>
    </div>
  );
}
