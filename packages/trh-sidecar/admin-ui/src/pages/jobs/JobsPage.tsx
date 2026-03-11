import { useState } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { ChevronRight, ChevronLeft, RotateCcw, Trash2, Zap } from 'lucide-react';
import {
  fetchJobsSummary,
  fetchQueueJobs,
  fetchJobDetail,
  retryJob,
  removeJob,
  cleanQueue,
} from '@/lib/api-client';
import { StatusBadge } from '@/components/shared/StatusBadge';
import { MetricCard } from '@/components/shared/MetricCard';
import { DataTable } from '@/components/shared/DataTable';
import { TimeAgo } from '@/components/shared/TimeAgo';
import { JsonViewer } from '@/components/shared/JsonViewer';
import { ConfirmDialog } from '@/components/shared/ConfirmDialog';

interface QueueSummary {
  name: string;
  waiting: number;
  active: number;
  completed: number;
  failed: number;
  delayed: number;
}

interface JobItem {
  id: string;
  name: string;
  data?: unknown;
  status: string;
  attempts?: number;
  createdAt?: string;
  finishedOn?: string;
  failedReason?: string;
}

interface JobDetail extends JobItem {
  data: unknown;
  failedReason?: string;
}

type JobStatus = 'waiting' | 'active' | 'completed' | 'failed' | 'delayed';

function JobDetailRow({ job }: { job: JobDetail }) {
  return (
    <div className="bg-gray-50 px-6 py-4 border-t">
      <div className="space-y-4">
        <div>
          <h4 className="text-sm font-semibold text-gray-900 mb-2">Job Data</h4>
          <JsonViewer data={job.data} />
        </div>
        {job.failedReason && (
          <div>
            <h4 className="text-sm font-semibold text-gray-900 mb-2">Failed Reason</h4>
            <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-sm text-red-800">
              {job.failedReason}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function JobListView({
  queue,
  onBack,
}: {
  queue: QueueSummary;
  onBack: () => void;
}) {
  const [currentStatus, setCurrentStatus] = useState<JobStatus>('waiting');
  const [page, setPage] = useState(0);
  const [expandedJobId, setExpandedJobId] = useState<string | null>(null);
  const [cleanHours, setCleanHours] = useState(24);
  const [cleanStatus, setCleanStatus] = useState<'completed' | 'failed'>('completed');
  const [confirmCleanOpen, setConfirmCleanOpen] = useState(false);

  const queryClient = useQueryClient();

  const { data: jobsData, isLoading: jobsLoading } = useQuery({
    queryKey: ['jobs', queue.name, currentStatus, page],
    queryFn: () => fetchQueueJobs(queue.name, currentStatus, page, 50),
  });

  const { data: expandedJob } = useQuery({
    queryKey: ['job', queue.name, expandedJobId],
    queryFn: () =>
      expandedJobId ? fetchJobDetail(queue.name, expandedJobId) : Promise.resolve(null),
    enabled: !!expandedJobId,
  });

  const retryMutation = useMutation({
    mutationFn: (jobId: string) => retryJob(queue.name, jobId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['jobs', queue.name] });
    },
  });

  const removeMutation = useMutation({
    mutationFn: (jobId: string) => removeJob(queue.name, jobId),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['jobs', queue.name] });
    },
  });

  const cleanMutation = useMutation({
    mutationFn: () => cleanQueue(queue.name, cleanHours, cleanStatus),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['jobs', queue.name] });
      setConfirmCleanOpen(false);
    },
  });

  const jobs = jobsData?.jobs || [];
  const total = jobsData?.total || 0;
  const totalPages = Math.ceil(total / 50);

  const statuses: JobStatus[] = ['waiting', 'active', 'completed', 'failed', 'delayed'];

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3 mb-4">
        <button
          onClick={onBack}
          className="text-blue-600 hover:text-blue-700 transition-colors flex items-center gap-1"
        >
          <ChevronLeft className="h-5 w-5" />
          Back to Overview
        </button>
      </div>

      <div>
        <h1 className="text-3xl font-bold text-gray-900">{queue.name}</h1>
        <p className="mt-1 text-gray-600">Queue job management</p>
      </div>

      <div className="grid grid-cols-2 gap-4 md:grid-cols-6">
        <MetricCard label="Waiting" value={queue.waiting} />
        <MetricCard label="Active" value={queue.active} />
        <MetricCard label="Completed" value={queue.completed} />
        <MetricCard
          label="Failed"
          value={queue.failed}
          color={queue.failed > 0 ? 'red' : 'gray'}
        />
        <MetricCard label="Delayed" value={queue.delayed} color="yellow" />
      </div>

      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            {statuses.map((status) => (
              <button
                key={status}
                onClick={() => {
                  setCurrentStatus(status);
                  setPage(0);
                }}
                className={`px-3 py-1.5 text-sm font-medium rounded-lg transition-colors ${
                  currentStatus === status
                    ? 'bg-blue-600 text-white'
                    : 'bg-gray-200 text-gray-700 hover:bg-gray-300'
                }`}
              >
                {status}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-lg border border-gray-200 bg-white p-6">
          {jobsLoading ? (
            <div className="text-center py-8 text-gray-500">Loading jobs...</div>
          ) : jobs.length === 0 ? (
            <div className="text-center py-8 text-gray-500">
              No {currentStatus} jobs found
            </div>
          ) : (
            <div>
              <DataTable<JobItem>
                columns={[
                  {
                    key: 'id',
                    label: 'Job ID',
                    render: (item) => (
                      <span className="font-mono text-xs text-gray-600">
                        {item.id.substring(0, 8)}...
                      </span>
                    ),
                  },
                  {
                    key: 'name',
                    label: 'Name',
                    render: (item) => (
                      <span className="font-medium text-gray-900">{item.name}</span>
                    ),
                  },
                  {
                    key: 'data',
                    label: 'Data',
                    render: (item) => {
                      const dataStr = JSON.stringify(item.data || {}).substring(0, 50);
                      return (
                        <span className="text-xs text-gray-600">
                          {dataStr}
                          {dataStr.length === 50 ? '...' : ''}
                        </span>
                      );
                    },
                  },
                  {
                    key: 'status',
                    label: 'Status',
                    render: (item) => (<StatusBadge status={item.status} />),
                  },
                  {
                    key: 'attempts',
                    label: 'Attempts',
                    render: (item) => (item.attempts ?? 0),
                  },
                  {
                    key: 'createdAt',
                    label: 'Created',
                    render: (item) => (
                      <TimeAgo date={item.createdAt} />
                    ),
                  },
                  {
                    key: 'finishedOn',
                    label: 'Finished',
                    render: (item) => (
                      <TimeAgo date={item.finishedOn} />
                    ),
                  },
                  {
                    key: 'actions',
                    label: 'Actions',
                    render: (item) => (
                      <div className="flex items-center gap-2">
                        {item.status === 'failed' && (
                          <button
                            onClick={() => retryMutation.mutate(item.id)}
                            disabled={retryMutation.isPending}
                            className="text-green-600 hover:text-green-700 disabled:text-gray-400 transition-colors"
                            title="Retry"
                          >
                            <RotateCcw className="h-4 w-4" />
                          </button>
                        )}
                        <button
                          onClick={() => removeMutation.mutate(item.id)}
                          disabled={removeMutation.isPending}
                          className="text-red-600 hover:text-red-700 disabled:text-gray-400 transition-colors"
                          title="Remove"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    ),
                  },
                ]}
                data={jobs}
                onRowClick={(item) => setExpandedJobId(expandedJobId === item.id ? null : item.id)}
                emptyMessage={`No ${currentStatus} jobs`}
              />

              {expandedJob && expandedJobId && (
                <JobDetailRow job={expandedJob as JobDetail} />
              )}
            </div>
          )}
        </div>

        {totalPages > 1 && (
          <div className="flex items-center justify-between">
            <div className="text-sm text-gray-600">
              Page {page + 1} of {totalPages} ({total} total)
            </div>
            <div className="flex items-center gap-2">
              <button
                onClick={() => setPage(Math.max(0, page - 1))}
                disabled={page === 0}
                className="p-2 text-gray-700 hover:bg-gray-100 disabled:text-gray-400 rounded-lg transition-colors"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                onClick={() => setPage(Math.min(totalPages - 1, page + 1))}
                disabled={page >= totalPages - 1}
                className="p-2 text-gray-700 hover:bg-gray-100 disabled:text-gray-400 rounded-lg transition-colors"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </div>
          </div>
        )}

        {currentStatus === 'failed' && queue.failed > 0 && (
          <div className="flex gap-2">
            <button
              onClick={() => setConfirmCleanOpen(true)}
              className="inline-flex items-center gap-2 rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 transition-colors"
            >
              <Zap className="h-4 w-4" />
              Clean Queue
            </button>
            <div className="flex items-center gap-2">
              <label className="text-sm text-gray-600">Older than (hours):</label>
              <input
                type="number"
                min="1"
                value={cleanHours}
                onChange={(e) => setCleanHours(parseInt(e.target.value) || 24)}
                className="w-16 rounded-lg border border-gray-300 px-2 py-1 text-sm text-gray-900"
              />
              <select
                value={cleanStatus}
                onChange={(e) => setCleanStatus(e.target.value as 'completed' | 'failed')}
                className="rounded-lg border border-gray-300 px-2 py-1 text-sm text-gray-900"
              >
                <option value="completed">Completed</option>
                <option value="failed">Failed</option>
              </select>
            </div>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirmCleanOpen}
        title="Clean Queue"
        message={`Remove all ${cleanStatus} jobs older than ${cleanHours} hour(s)? This action cannot be undone.`}
        confirmLabel="Clean"
        destructive
        onConfirm={() => cleanMutation.mutate()}
        onCancel={() => setConfirmCleanOpen(false)}
      />
    </div>
  );
}

export function JobsPage() {
  const [selectedQueue, setSelectedQueue] = useState<QueueSummary | null>(null);
  const { data: queues, isLoading, error } = useQuery({
    queryKey: ['jobsSummary'],
    queryFn: fetchJobsSummary as () => Promise<QueueSummary[]>,
  });

  if (selectedQueue) {
    return (
      <JobListView
        queue={selectedQueue}
        onBack={() => setSelectedQueue(null)}
      />
    );
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center p-8">
        <span className="text-gray-500">Loading job queues...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-lg border border-red-200 bg-red-50 p-4 text-red-800">
        Failed to load job queues. Please try again.
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold text-gray-900">Jobs</h1>
        <p className="mt-1 text-gray-600">Queue and job management</p>
      </div>

      <div className="rounded-lg border border-gray-200 bg-white p-6">
        <DataTable<QueueSummary>
          columns={[
            {
              key: 'name',
              label: 'Queue Name',
              render: (item) => (
                <span className="font-medium text-gray-900">{item.name}</span>
              ),
            },
            {
              key: 'waiting',
              label: 'Waiting',
              render: (item) => (
                <span className="text-sm text-gray-600">{item.waiting}</span>
              ),
            },
            {
              key: 'active',
              label: 'Active',
              render: (item) => (
                <span className="text-sm text-gray-600">{item.active}</span>
              ),
            },
            {
              key: 'completed',
              label: 'Completed',
              render: (item) => (
                <span className="text-sm text-gray-600">{item.completed}</span>
              ),
            },
            {
              key: 'failed',
              label: 'Failed',
              render: (item) => (
                <span
                  className={`text-sm font-medium ${
                    item.failed > 0 ? 'text-red-600' : 'text-gray-600'
                  }`}
                >
                  {item.failed}
                </span>
              ),
            },
            {
              key: 'delayed',
              label: 'Delayed',
              render: (item) => (
                <span className="text-sm text-yellow-600">{item.delayed}</span>
              ),
            },
          ]}
          data={queues || []}
          onRowClick={(item) => setSelectedQueue(item)}
          emptyMessage="No queues found"
        />
      </div>
    </div>
  );
}
