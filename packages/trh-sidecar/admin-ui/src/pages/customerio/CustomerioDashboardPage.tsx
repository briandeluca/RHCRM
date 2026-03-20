import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  fetchCustomerioStats,
  fetchCustomerioActivity,
  triggerCustomerioSync,
  triggerCustomerioTrackingSync,
  triggerCustomerioFullSync,
} from '@/lib/api-client';
import { MetricCard } from '@/components/shared/MetricCard';
import { DataTable } from '@/components/shared/DataTable';
import { TimeAgo } from '@/components/shared/TimeAgo';
import { RefreshCw, Play, Loader2 } from 'lucide-react';

interface ActivityRow {
  id: string;
  action: string;
  entityType: string | null;
  entityId: string | null;
  details: string | null;
  createdAt: string;
}

function SyncButton({
  label,
  onClick,
  isLoading,
}: {
  label: string;
  onClick: () => void;
  isLoading: boolean;
}) {
  return (
    <button
      onClick={onClick}
      disabled={isLoading}
      className="inline-flex items-center gap-2 rounded-lg border border-gray-200 bg-white px-4 py-2 text-sm font-medium text-gray-700 shadow-sm transition-colors hover:bg-gray-50 disabled:opacity-50"
    >
      {isLoading ? (
        <Loader2 className="h-4 w-4 animate-spin" />
      ) : (
        <Play className="h-4 w-4" />
      )}
      {label}
    </button>
  );
}

export function CustomerioDashboardPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(0);
  const limit = 50;

  const { data: statsData, isLoading: statsLoading } = useQuery({
    queryKey: ['customerio-stats'],
    queryFn: fetchCustomerioStats,
  });

  const { data: activityData, isLoading: activityLoading } = useQuery({
    queryKey: ['customerio-activity', page],
    queryFn: () => fetchCustomerioActivity(page, limit),
  });

  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey: ['customerio-stats'] });
    queryClient.invalidateQueries({ queryKey: ['customerio-activity'] });
  };

  const syncMutation = useMutation({
    mutationFn: triggerCustomerioSync,
    onSuccess: invalidateAll,
  });

  const trackingSyncMutation = useMutation({
    mutationFn: triggerCustomerioTrackingSync,
    onSuccess: invalidateAll,
  });

  const fullSyncMutation = useMutation({
    mutationFn: triggerCustomerioFullSync,
    onSuccess: invalidateAll,
  });

  const stats = statsData;
  const emailMetrics = statsData?.emailMetrics;
  const activity: ActivityRow[] = activityData?.data || activityData?.entries || [];
  const totalEntries = activityData?.total || 0;
  const totalPages = Math.ceil(totalEntries / limit);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Customer.io</h1>
          <p className="mt-1 text-gray-600">
            Sync health, activity log, and manual triggers
          </p>
        </div>
        <button
          onClick={invalidateAll}
          className="rounded-lg border border-gray-200 bg-white p-2 text-gray-500 hover:bg-gray-50"
          title="Refresh"
        >
          <RefreshCw className="h-5 w-5" />
        </button>
      </div>

      {/* Sync Health */}
      {stats?.lastSyncStatus && (
        <div className="flex items-center gap-3 rounded-lg border border-gray-200 bg-white px-6 py-3">
          <span
            className={`inline-block h-2.5 w-2.5 rounded-full ${
              stats.lastSyncStatus === 'healthy'
                ? 'bg-green-500'
                : stats.lastSyncStatus === 'never'
                  ? 'bg-gray-400'
                  : 'bg-red-500'
            }`}
          />
          <span className="text-sm font-medium text-gray-700">
            {stats.lastSyncStatus === 'healthy'
              ? 'All syncs healthy'
              : stats.lastSyncStatus === 'never'
                ? 'No syncs yet'
                : 'Sync error'}
          </span>
          {stats.lastSyncTime && (
            <span className="text-sm text-gray-500">
              Last sync: <TimeAgo date={stats.lastSyncTime} />
            </span>
          )}
        </div>
      )}

      {/* Metrics */}
      {statsLoading ? (
        <div className="text-gray-500">Loading stats...</div>
      ) : stats ? (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          <MetricCard
            label="Persons Synced"
            value={stats.personsSynced ?? 0}
            color="blue"
          />
          <MetricCard
            label="Events Tracked"
            value={stats.eventsTracked ?? 0}
            color="green"
          />
          <MetricCard
            label="Webhooks Received"
            value={stats.webhooksReceived ?? 0}
            color="yellow"
          />
          <MetricCard
            label="Sessions Synced"
            value={stats.trackingSessionsSynced ?? 0}
            subtitle="to Customer.io"
            color="blue"
          />
        </div>
      ) : null}

      {/* Email Engagement Metrics */}
      {emailMetrics && emailMetrics.totalSent > 0 && (
        <div>
          <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-gray-500">
            Email Engagement
          </h2>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
            <MetricCard
              label="Emails Sent"
              value={emailMetrics.totalSent.toLocaleString()}
              color="blue"
            />
            <MetricCard
              label="Emails Opened"
              value={emailMetrics.totalOpened.toLocaleString()}
              color="green"
            />
            <MetricCard
              label="Open Rate"
              value={`${emailMetrics.openRate}%`}
              color="green"
            />
            <MetricCard
              label="Click Rate"
              value={`${emailMetrics.clickRate}%`}
              subtitle={`${emailMetrics.totalClicked.toLocaleString()} clicks`}
              color="green"
            />
          </div>
        </div>
      )}

      {/* Action Buttons */}
      <div className="flex flex-wrap gap-3">
        <SyncButton
          label="Sync Now"
          onClick={() => syncMutation.mutate()}
          isLoading={syncMutation.isPending}
        />
        <SyncButton
          label="Sync Tracking"
          onClick={() => trackingSyncMutation.mutate()}
          isLoading={trackingSyncMutation.isPending}
        />
        <SyncButton
          label="Full Sync"
          onClick={() => fullSyncMutation.mutate()}
          isLoading={fullSyncMutation.isPending}
        />
      </div>

      {/* Recent Activity */}
      <div className="rounded-lg border border-gray-200 bg-white p-6">
        <h2 className="mb-4 text-lg font-semibold text-gray-900">
          Recent Activity
          {totalEntries > 0 && (
            <span className="ml-2 text-sm font-normal text-gray-500">
              ({totalEntries} total)
            </span>
          )}
        </h2>

        {activityLoading ? (
          <div className="py-8 text-center text-gray-500">
            Loading activity...
          </div>
        ) : (
          <>
            <DataTable<ActivityRow>
              columns={[
                {
                  key: 'createdAt',
                  label: 'Time',
                  render: (row) => <TimeAgo date={row.createdAt} />,
                },
                {
                  key: 'action',
                  label: 'Action',
                  render: (row) => (
                    <span className="inline-block rounded bg-gray-100 px-2 py-0.5 text-xs font-medium text-gray-700">
                      {row.action}
                    </span>
                  ),
                },
                {
                  key: 'entityType',
                  label: 'Entity Type',
                  render: (row) => row.entityType || '—',
                },
                {
                  key: 'entityId',
                  label: 'Entity ID',
                  render: (row) =>
                    row.entityId ? (
                      <span className="font-mono text-xs">
                        {row.entityId.length > 16
                          ? row.entityId.slice(0, 16) + '...'
                          : row.entityId}
                      </span>
                    ) : (
                      '—'
                    ),
                },
                {
                  key: 'details',
                  label: 'Details',
                  render: (row) =>
                    row.details ? (
                      <span
                        className="text-xs text-gray-600"
                        title={row.details}
                      >
                        {row.details.length > 60
                          ? row.details.slice(0, 60) + '...'
                          : row.details}
                      </span>
                    ) : (
                      '—'
                    ),
                },
              ]}
              data={activity}
              emptyMessage="No Customer.io activity yet"
            />

            {/* Pagination */}
            {totalPages > 1 && (
              <div className="mt-4 flex items-center justify-between">
                <button
                  onClick={() => setPage((p) => Math.max(0, p - 1))}
                  disabled={page === 0}
                  className="rounded-md border px-3 py-1.5 text-sm disabled:opacity-50"
                >
                  Previous
                </button>
                <span className="text-sm text-gray-600">
                  Page {page + 1} of {totalPages}
                </span>
                <button
                  onClick={() =>
                    setPage((p) => Math.min(totalPages - 1, p + 1))
                  }
                  disabled={page >= totalPages - 1}
                  className="rounded-md border px-3 py-1.5 text-sm disabled:opacity-50"
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
