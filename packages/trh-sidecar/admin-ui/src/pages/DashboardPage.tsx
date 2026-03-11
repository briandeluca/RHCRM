import { useQuery } from '@tanstack/react-query';
import { useNavigate } from 'react-router-dom';
import { fetchDashboard } from '@/lib/api-client';
import { MetricCard } from '@/components/shared/MetricCard';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { TimeAgo } from '@/components/shared/TimeAgo';
import { DataTable } from '@/components/shared/DataTable';

interface DashboardMetrics {
  activeIntegrations: {
    healthy: number;
    total: number;
  };
  pendingJobs: number;
  errors24h: number;
}

interface Integration {
  integrationName: string;
  lastSyncAt?: string;
  lastSuccessAt?: string;
  lastError?: string;
  isHealthy: boolean;
  pendingCount?: number;
  errorCount?: number;
}

interface AuditEntry {
  id: string;
  timestamp: string;
  source: string;
  action: string;
  entityType: string;
  entityId: string;
  changes?: Record<string, unknown>;
}

interface DashboardData {
  metrics: DashboardMetrics;
  integrations: Integration[];
  recentActivity: AuditEntry[];
}

export function DashboardPage() {
  const navigate = useNavigate();
  const { data, isLoading, error } = useQuery({
    queryKey: ['dashboard'],
    queryFn: fetchDashboard as () => Promise<DashboardData>,
  });

  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-8">
        <span className="text-gray-500">Loading dashboard...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">
        Failed to load dashboard. Please try again.
      </div>
    );
  }

  if (!data) {
    return (
      <div className="text-gray-500">No data available</div>
    );
  }

  const { metrics, integrations, recentActivity } = data;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-gray-900">Dashboard</h1>
        <p className="mt-1 text-gray-600">System overview and recent activity</p>
      </div>

      {/* Metrics Row */}
      <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
        <MetricCard
          label="Active Integrations"
          value={`${metrics.activeIntegrations.healthy}/${metrics.activeIntegrations.total}`}
          subtitle={`${Math.round((metrics.activeIntegrations.healthy / metrics.activeIntegrations.total) * 100)}% healthy`}
          color="green"
        />
        <MetricCard
          label="AI Workflows"
          value="—"
          subtitle="Coming soon"
          color="blue"
        />
        <MetricCard
          label="Pending Jobs"
          value={metrics.pendingJobs}
          color="yellow"
        />
        <MetricCard
          label="Errors (24h)"
          value={metrics.errors24h}
          color="red"
        />
      </div>

      {/* Integration Status Table */}
      <div className="rounded-lg border border-gray-200 bg-white p-6">
        <h2 className="mb-4 text-lg font-semibold text-gray-900">Integration Status</h2>
        <DataTable<Integration>
          columns={[
            {
              key: 'integrationName',
              label: 'Integration Name',
              render: (item) => (
                <span className="font-medium text-gray-900">{item.integrationName}</span>
              ),
            },
            {
              key: 'lastSyncAt',
              label: 'Last Sync',
              render: (item) => <TimeAgo date={item.lastSyncAt} />,
            },
            {
              key: 'isHealthy',
              label: 'Status',
              render: (item) => (
                <StatusBadge status={item.isHealthy ? 'healthy' : 'unhealthy'} />
              ),
            },
            {
              key: 'pendingCount',
              label: 'Pending',
              render: (item) => (item.pendingCount ?? 0),
            },
            {
              key: 'errorCount',
              label: 'Errors',
              render: (item) => (item.errorCount ?? 0),
            },
          ]}
          data={integrations}
          onRowClick={(item) => navigate(`/integrations/${item.integrationName}`)}
          emptyMessage="No integrations found"
        />
      </div>

      {/* Recent Activity Feed */}
      <div className="rounded-lg border border-gray-200 bg-white p-6">
        <h2 className="mb-4 text-lg font-semibold text-gray-900">Recent Activity</h2>
        <div className="space-y-3">
          {recentActivity && recentActivity.length > 0 ? (
            recentActivity.slice(0, 20).map((entry) => (
              <div
                key={entry.id}
                className="flex items-start gap-4 border-b pb-3 last:border-b-0"
              >
                <div className="min-w-fit text-sm text-gray-500">
                  <TimeAgo date={entry.timestamp} />
                </div>
                <div className="flex-1">
                  <div className="flex items-center gap-2">
                    <span className="inline-block rounded-full bg-blue-100 px-2 py-1 text-xs font-medium text-blue-800">
                      {entry.source}
                    </span>
                    <span className="text-sm font-medium text-gray-900">{entry.action}</span>
                  </div>
                  <div className="mt-1 text-xs text-gray-600">
                    {entry.entityType} {entry.entityId}
                  </div>
                  {entry.changes && (
                    <div className="mt-1 text-xs text-gray-500">
                      {JSON.stringify(entry.changes).substring(0, 100)}
                      {JSON.stringify(entry.changes).length > 100 ? '...' : ''}
                    </div>
                  )}
                </div>
              </div>
            ))
          ) : (
            <div className="text-center py-8 text-gray-500">No recent activity</div>
          )}
        </div>
      </div>
    </div>
  );
}
