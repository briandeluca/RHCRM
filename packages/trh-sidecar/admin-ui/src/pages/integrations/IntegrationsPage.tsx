import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { fetchIntegrations } from '@/lib/api-client';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { TimeAgo } from '@/components/shared/TimeAgo';
import { DataTable } from '@/components/shared/DataTable';

interface IntegrationData {
  integrationName: string;
  displayName?: string;
  lastSyncAt?: string;
  lastSuccessAt?: string;
  lastError?: string;
  isHealthy: boolean;
  isConnected: boolean;
  configSource: 'db' | 'env' | null;
  type: string;
}

function ConnectionBadge({ connected, source }: { connected: boolean; source: string | null }) {
  if (connected) {
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-green-50 px-2 py-0.5 text-xs font-medium text-green-700">
        <span className="h-1.5 w-1.5 rounded-full bg-green-500" />
        Connected
        {source === 'env' && (
          <span className="text-green-500" title="Configured via environment variable">(env)</span>
        )}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-500">
      <span className="h-1.5 w-1.5 rounded-full bg-gray-400" />
      Not Connected
    </span>
  );
}

function TypeLabel({ type }: { type: string }) {
  const labels: Record<string, { text: string; color: string }> = {
    'api-key': { text: 'API', color: 'text-blue-600 bg-blue-50' },
    'webhook-only': { text: 'Webhook', color: 'text-purple-600 bg-purple-50' },
    'database': { text: 'Database', color: 'text-amber-600 bg-amber-50' },
    'script-config': { text: 'Script', color: 'text-teal-600 bg-teal-50' },
  };
  const l = labels[type] || { text: type, color: 'text-gray-600 bg-gray-50' };
  return (
    <span className={`inline-block rounded px-1.5 py-0.5 text-[10px] font-medium ${l.color}`}>
      {l.text}
    </span>
  );
}

export function IntegrationsPage() {
  const navigate = useNavigate();
  const { data, isLoading, error } = useQuery({
    queryKey: ['integrations'],
    queryFn: fetchIntegrations as () => Promise<IntegrationData[]>,
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-8">
        <span className="text-gray-500">Loading integrations...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">
        Failed to load integrations. Please try again.
      </div>
    );
  }

  const integrations = data || [];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-gray-900">Integrations</h1>
        <p className="mt-1 text-gray-600">Manage and monitor integrations</p>
      </div>

      <div className="rounded-lg border border-gray-200 bg-white">
        <DataTable<IntegrationData>
          columns={[
            {
              key: 'integrationName',
              label: 'Integration',
              render: (item) => (
                <div className="flex items-center gap-2">
                  <span className="font-medium text-gray-900">
                    {item.displayName || item.integrationName}
                  </span>
                  <TypeLabel type={item.type} />
                </div>
              ),
            },
            {
              key: 'isConnected',
              label: 'Connection',
              render: (item) => (
                <ConnectionBadge connected={item.isConnected} source={item.configSource} />
              ),
            },
            {
              key: 'isHealthy',
              label: 'Health',
              render: (item) => (
                <StatusBadge status={item.isHealthy ? 'healthy' : 'unhealthy'} />
              ),
            },
            {
              key: 'lastSyncAt',
              label: 'Last Sync',
              render: (item) => (<TimeAgo date={item.lastSyncAt} />),
            },
            {
              key: 'lastError',
              label: 'Last Error',
              render: (item) => {
                if (!item.lastError) {
                  return <span className="text-gray-400">&mdash;</span>;
                }
                const truncated =
                  item.lastError.length > 50
                    ? `${item.lastError.substring(0, 50)}...`
                    : item.lastError;
                return (
                  <span className="text-xs text-gray-600" title={item.lastError}>
                    {truncated}
                  </span>
                );
              },
            },
          ]}
          data={integrations}
          onRowClick={(item) => navigate(`/integrations/${item.integrationName}`)}
          emptyMessage="No integrations found"
        />
      </div>
    </div>
  );
}
